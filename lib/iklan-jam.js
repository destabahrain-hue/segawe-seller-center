import { q, one, log } from './db';
import { call, tidur } from './shopee';
import { EP } from './endpoints';
import { tokenHidup, tokoAktif } from './tokens';

/**
 * ── Performa iklan PER JAM ──
 *
 * Sumber: get_all_cpc_ads_hourly_performance. Satu panggilan = satu
 * tanggal, satu toko. Balasannya array datar, satu baris per jam, dengan
 * nama field yang sama dengan versi harian (expense, broad_gmv, impression,
 * clicks, broad_order, broad_item_sold) ditambah `hour`.
 *
 * Batas laju endpoint Ads ketat — panggilan keenam dengan jeda 350 md sudah
 * ditolak. Jadi jedanya 1,5 detik dengan mundur bertahap, sama seperti
 * lib/iklan-item.js, dan begitu Shopee menolak karena terlalu sering,
 * putaran dihentikan daripada dipaksa.
 *
 * Hari ini ditarik berulang (angkanya masih bertambah); hari yang sudah
 * lewat cukup ditarik sekali lagi SETELAH harinya habis, lalu tidak
 * disentuh lagi.
 */

const JEDA_ADS = 1500;
const MUNDUR = [3000, 8000];
const TZ = 'Asia/Jakarta';

const ymd = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(d);
/** yyyy-mm-dd → DD-MM-YYYY, format tanggal Shopee Ads. */
const tglShopee = (hari) => { const [y, m, d] = hari.split('-'); return `${d}-${m}-${y}`; };
const angka = (...c) => {
  for (const x of c) {
    const n = Number(x);
    if (Number.isFinite(n) && x !== null && x !== undefined && x !== '') return n;
  }
  return 0;
};

async function panggil(fn) {
  let terakhir = null;
  for (let i = 0; i <= MUNDUR.length; i++) {
    try { const h = await fn(); await tidur(JEDA_ADS); return h; }
    catch (e) {
      terakhir = e;
      const batas = e.kind === 'rate_limit' || String(e.shopeeCode || '').includes('rate_limit');
      if (!batas || i === MUNDUR.length) break;
      await tidur(MUNDUR[i]);
    }
  }
  await tidur(JEDA_ADS);
  throw terakhir;
}

/** Satu toko, satu tanggal (yyyy-mm-dd, jam dinding WIB). */
export async function tarikJam(shopId, hari, token = null) {
  const json = await panggil(async () => call(EP.adsHourly, {
    accessToken: token || await tokenHidup(shopId), shopId,
    params: { performance_date: tglShopee(hari) },
  }));
  // Dokumentasi menulis `response` sebagai array langsung. Dijaga juga
  // kemungkinan array itu dibungkus satu lapis objek.
  const r = json.response;
  const baris = Array.isArray(r) ? r
    : (r && typeof r === 'object' ? Object.values(r).find((v) => Array.isArray(v)) || [] : []);

  // Hari itu ditulis ulang utuh: jam yang tidak dikirim Shopee berarti
  // memang tidak ada aktivitas, dan angka lamanya tidak boleh tertinggal.
  await q(`DELETE FROM ad_spend_jam WHERE shop_id = $1 AND day = $2`, [shopId, hari]);
  let n = 0;
  for (const b of baris) {
    const jam = Number(b.hour);
    if (!Number.isInteger(jam) || jam < 0 || jam > 23) continue;
    await q(
      `INSERT INTO ad_spend_jam (shop_id, day, jam, expense, gmv, impression, clicks, pesanan, terjual, fetched_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9, now())
       ON CONFLICT (shop_id, day, jam) DO UPDATE SET
         expense = EXCLUDED.expense, gmv = EXCLUDED.gmv, impression = EXCLUDED.impression,
         clicks = EXCLUDED.clicks, pesanan = EXCLUDED.pesanan, terjual = EXCLUDED.terjual,
         fetched_at = now()`,
      [shopId, hari, jam, angka(b.expense), angka(b.broad_gmv, b.direct_gmv),
       Math.round(angka(b.impression)), Math.round(angka(b.clicks)),
       Math.round(angka(b.broad_order, b.direct_order)),
       Math.round(angka(b.broad_item_sold, b.direct_item_sold))]);
    n++;
  }
  // Penanda "hari ini sudah ditarik" walau Shopee memulangkan nol baris —
  // tanpa ini hari yang memang sepi akan ditarik ulang selamanya.
  await q(
    `INSERT INTO ad_jam_tarik (shop_id, day, last_run, jam) VALUES ($1,$2, now(), $3)
     ON CONFLICT (shop_id, day) DO UPDATE SET last_run = now(), jam = EXCLUDED.jam`,
    [shopId, hari, n]).catch(() => {});
  return n;
}

/**
 * Apakah (toko, hari) masih perlu ditarik?
 *   - hari ini            : selalu (angkanya masih berjalan)
 *   - hari yang sudah lewat: hanya kalau tarikan terakhirnya terjadi
 *     SEBELUM hari itu habis, atau belum pernah sama sekali
 */
async function perluTarik(shopId, hari, hariIni) {
  if (hari === hariIni) return true;
  const r = await one(`SELECT last_run FROM ad_jam_tarik WHERE shop_id = $1 AND day = $2`, [shopId, hari]);
  if (!r?.last_run) return true;
  const akhirHari = new Date(`${hari}T23:59:59+07:00`).getTime() + 30 * 60 * 1000;
  return new Date(r.last_run).getTime() < akhirHari;
}

/**
 * Tarik beberapa hari ke belakang untuk semua toko Shopee aktif, dibatasi
 * waktu. Hari terbaru didahulukan — kalau waktu habis, yang tertinggal
 * adalah hari yang paling lama, dan itu diambil putaran berikutnya.
 */
export async function tarikJamSemua({ hariKeBelakang = 1, budgetMs = 20000, paksa = false } = {}) {
  const mulai = Date.now();
  const toko = (await tokoAktif()).filter((t) => (t.platform || 'shopee') === 'shopee');
  const hariIni = ymd(new Date());
  const daftarHari = [];
  for (let i = 0; i <= hariKeBelakang; i++) daftarHari.push(ymd(new Date(Date.now() - i * 86400000)));

  const hasil = { tarikan: 0, jam: 0, gagal: [], kenaBatasLaju: false, kehabisanWaktu: false };
  const token = new Map();

  luar:
  for (const hari of daftarHari) {
    for (const t of toko) {
      if (Date.now() - mulai > budgetMs) { hasil.kehabisanWaktu = true; break luar; }
      const shopId = Number(t.shop_id);
      try {
        if (!paksa && !(await perluTarik(shopId, hari, hariIni))) continue;
        if (!token.has(shopId)) token.set(shopId, await tokenHidup(shopId));
        hasil.jam += await tarikJam(shopId, hari, token.get(shopId));
        hasil.tarikan++;
      } catch (e) {
        hasil.gagal.push(`${t.shop_name || shopId} ${hari}: ${e.message}`);
        if (e.kind === 'rate_limit') { hasil.kenaBatasLaju = true; break luar; }
      }
    }
  }
  if (hasil.gagal.length) {
    await log('iklan-jam', `${hasil.gagal.length} tarikan per jam gagal — ${hasil.gagal[0]}`, { ok: false });
  }
  return hasil;
}

export function kalimatJam(h) {
  return `${h.tarikan} tarikan, ${h.jam} baris per jam`
    + (h.kenaBatasLaju ? '; berhenti karena batas laju Shopee' : '')
    + (h.kehabisanWaktu ? '; waktu habis, sisanya dilanjutkan putaran berikutnya' : '')
    + (h.gagal.length ? `; ${h.gagal.length} gagal: ${h.gagal.slice(0, 2).join(' | ')}` : '');
}
