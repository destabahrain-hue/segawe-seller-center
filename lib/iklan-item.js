import { q, log } from './db';
import { call, tidur } from './shopee';
import { EP } from './endpoints';
import { tokenHidup, tokoAktif } from './tokens';

/**
 * ── Penarik biaya iklan PER PRODUK ──
 *
 * Melengkapi lib/iklan.js, tidak menggantikannya. ad_spend (per toko per
 * hari) tetap jadi angka resmi; tabel ad_spend_item yang diisi di sini
 * adalah rinciannya, dan selalu lebih kecil karena ada iklan yang memang
 * tidak melekat ke produk mana pun.
 *
 * ── DUA JENIS IKLAN, DAN JEBAKAN PENAMAANNYA ──
 *
 * Shopee menyebut jenis pertama "manual" di API. Itu MENYESATKAN: isinya
 * bukan bidding kata kunci, melainkan "Iklan Individual & Grup Iklan" di
 * Seller Centre, yang sekarang berjalan sebagai GMV Max ROAS per produk.
 * Karena itu di seluruh kode dan tampilan dipakai istilah Seller Centre:
 *
 *   individu   Iklan Individual & Grup Iklan. Satu campaign = SATU produk
 *              (terbukti: 405 campaign diperiksa di dua toko, semuanya
 *              item_id_list berisi tepat satu item). Alurnya tiga langkah:
 *              daftar campaign → setting_info (untuk dapat item_id) →
 *              daily_performance (untuk dapat biaya per tanggal).
 *
 *   otomatis   Iklan Produk Otomatis. SATU campaign berisi puluhan produk,
 *              dibaca dari get_gms_item_performance.
 *
 * Beberapa hal yang mahal ditemukan dan mudah terlupa:
 *
 *   - ad_type=auto pada get_product_level_campaign_id_list SELALU nol dan
 *     BUKAN iklan otomatis. Iklan otomatis tidak pernah muncul di daftar itu.
 *   - get_gms_item_performance tidak punya kolom tanggal. Angkanya total
 *     sepanjang rentang, jadi untuk data harian WAJIB dipanggil sehari
 *     sekali. Sudah diuji: jumlah tujuh panggilan harian sama persis dengan
 *     satu panggilan rentang tujuh hari, jadi memecahnya aman.
 *   - Toko yang tidak memakai iklan otomatis membalas
 *     ads_error_product_gms_campaign_not_found. Itu BUKAN kegagalan —
 *     artinya memang tidak ada iklan otomatis di toko itu.
 *   - Batas laju endpoint Ads jauh lebih ketat daripada Order/Product.
 *     Panggilan keenam dengan jeda 350ms sudah ditolak. Karena itu jeda di
 *     sini 1,5 detik, bukan JEDA_MS, plus mundur bertahap.
 *   - Daftar campaign diurutkan dari yang TERLAMA. Kalau dipotong 100
 *     pertama, yang terbaca campaign mati semua dan biayanya nol.
 */

const JEDA_ADS = 1500;
const MUNDUR = [3000, 8000, 20000];

/** Shopee Ads memakai DD-MM-YYYY. */
const tglShopee = (d) => {
  const p = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Jakarta', day: '2-digit', month: '2-digit', year: 'numeric',
  }).formatToParts(d).reduce((a, x) => ({ ...a, [x.type]: x.value }), {});
  return `${p.day}-${p.month}-${p.year}`;
};
const kunciHari = (d) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(d);

const angka = (...c) => {
  for (const x of c) {
    const n = Number(x);
    if (Number.isFinite(n) && x !== null && x !== undefined && x !== '') return n;
  }
  return 0;
};

/** "30-07-2026" atau "2026-07-30" → kunci yyyy-mm-dd. */
function bacaTanggal(x) {
  const t = String(x || '').trim();
  let m = t.match(/^(\d{2})-(\d{2})-(\d{4})$/);
  if (m) return `${m[3]}-${m[2]}-${m[1]}`;
  m = t.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  return null;
}

/** Panggil Shopee dengan mundur bertahap KHUSUS batas laju. */
async function panggil(fn) {
  let terakhir = null;
  for (let i = 0; i <= MUNDUR.length; i++) {
    try {
      const hasil = await fn();
      await tidur(JEDA_ADS);
      return hasil;
    } catch (e) {
      terakhir = e;
      const batas = e.kind === 'rate_limit'
        || String(e.shopeeCode || '').includes('rate_limit');
      // Penolakan bisnis tidak diulang — jawabannya tidak akan berubah.
      if (!batas || i === MUNDUR.length) break;
      await tidur(MUNDUR[i]);
    }
  }
  await tidur(JEDA_ADS);
  throw terakhir;
}

function cariArray(obj, kunci, dalam = 0) {
  if (!obj || dalam > 5) return null;
  if (Array.isArray(obj)) {
    return obj.some((x) => x && typeof x === 'object' && kunci in x) ? obj : null;
  }
  if (typeof obj !== 'object') return null;
  for (const v of Object.values(obj)) {
    const hasil = cariArray(v, kunci, dalam + 1);
    if (hasil) return hasil;
  }
  return null;
}

const potong = (arr, n) => {
  const out = [];
  for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n));
  return out;
};

/** Simpan sekumpulan baris. Hari yang ditulis dibersihkan dulu supaya
 *  campaign yang berhenti tidak meninggalkan angka basi. */
async function simpan(shopId, sumber, hariTerpakai, baris) {
  if (!hariTerpakai.length) return 0;
  await q(
    `DELETE FROM ad_spend_item
      WHERE shop_id = $1 AND sumber = $2 AND day = ANY($3::date[])`,
    [shopId, sumber, hariTerpakai]);
  let n = 0;
  for (const b of baris) {
    if (!b.hari || !b.itemId) continue;
    await q(
      `INSERT INTO ad_spend_item (shop_id, day, item_id, sumber, expense, gmv, impression, clicks, pesanan)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
       ON CONFLICT (shop_id, day, item_id, sumber)
       DO UPDATE SET expense    = ad_spend_item.expense    + EXCLUDED.expense,
                     gmv        = ad_spend_item.gmv        + EXCLUDED.gmv,
                     impression = ad_spend_item.impression + EXCLUDED.impression,
                     clicks     = ad_spend_item.clicks     + EXCLUDED.clicks,
                     pesanan    = ad_spend_item.pesanan    + EXCLUDED.pesanan`,
      [shopId, b.hari, b.itemId, sumber, b.expense, b.gmv,
       Math.round(b.impression || 0), Math.round(b.clicks || 0), Math.round(b.pesanan || 0)]);
    n++;
  }
  return n;
}

/**
 * ── Catatan campaign untuk halaman Iklan ──
 *
 * Dua fungsi di bawah MENUMPANG pada panggilan Shopee yang sudah ada —
 * tidak ada satu pun panggilan tambahan. Pengaturan campaign dan performa
 * hariannya memang sudah ditarik untuk menghitung biaya per produk;
 * sebelumnya hanya dibuang setelah dipakai.
 *
 * Keduanya dibungkus try/catch oleh pemanggilnya: daftar campaign adalah
 * tampilan tambahan, dan kegagalannya tidak boleh ikut menggagalkan
 * penyimpanan biaya per produk yang dipakai laporan laba.
 */
const wktUnix = (detik) => (Number(detik) > 0 ? new Date(Number(detik) * 1000).toISOString() : null);

async function simpanCampaign(shopId, jenis, c) {
  await q(
    `INSERT INTO ad_campaign (shop_id, campaign_id, jenis, nama, status, budget, penempatan,
                              bidding, item_id, mulai, selesai, mentah, diperbarui)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb, now())
     ON CONFLICT (shop_id, campaign_id) DO UPDATE SET
       jenis = EXCLUDED.jenis,
       nama = COALESCE(EXCLUDED.nama, ad_campaign.nama),
       status = COALESCE(EXCLUDED.status, ad_campaign.status),
       budget = COALESCE(EXCLUDED.budget, ad_campaign.budget),
       penempatan = COALESCE(EXCLUDED.penempatan, ad_campaign.penempatan),
       bidding = COALESCE(EXCLUDED.bidding, ad_campaign.bidding),
       item_id = COALESCE(EXCLUDED.item_id, ad_campaign.item_id),
       mulai = COALESCE(EXCLUDED.mulai, ad_campaign.mulai),
       selesai = EXCLUDED.selesai,
       mentah = COALESCE(EXCLUDED.mentah, ad_campaign.mentah),
       diperbarui = now()`,
    [shopId, c.id, jenis, c.nama || null, c.status || null,
     c.budget === null || c.budget === undefined ? null : Number(c.budget) || 0,
     c.penempatan || null, c.bidding || null, c.itemId || null,
     c.mulai || null, c.selesai || null, c.mentah ? JSON.stringify(c.mentah) : null]);
}

/** Performa harian per campaign. Hari yang ditulis dibersihkan dulu untuk
 *  campaign sejenis, sama seperti simpan() di atas dan dengan alasan yang
 *  sama: campaign yang berhenti tidak boleh meninggalkan angka basi. */
async function simpanHarianCampaign(shopId, jenis, hariTerpakai, baris) {
  if (!hariTerpakai.length) return 0;
  await q(
    `DELETE FROM ad_spend_campaign s
      WHERE s.shop_id = $1 AND s.day = ANY($2::date[])
        AND s.campaign_id IN (SELECT campaign_id FROM ad_campaign
                               WHERE shop_id = $1 AND jenis = $3)`,
    [shopId, hariTerpakai, jenis]);
  let n = 0;
  for (const b of baris) {
    if (!b.hari || !b.campaignId) continue;
    await q(
      `INSERT INTO ad_spend_campaign (shop_id, day, campaign_id, expense, gmv, impression, clicks, pesanan)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
       ON CONFLICT (shop_id, day, campaign_id) DO UPDATE SET
         expense = EXCLUDED.expense, gmv = EXCLUDED.gmv, impression = EXCLUDED.impression,
         clicks = EXCLUDED.clicks, pesanan = EXCLUDED.pesanan`,
      [shopId, b.hari, b.campaignId, b.expense, b.gmv,
       Math.round(b.impression || 0), Math.round(b.clicks || 0), Math.round(b.pesanan || 0)]);
    n++;
  }
  return n;
}

/** ── Jenis 1: Iklan Individual & Grup Iklan ── */
async function tarikIndividu(shopId, token, mulai, akhir) {
  const daftar = await panggil(() => call(EP.adsCampaignList, {
    accessToken: token, shopId,
    params: { ad_type: 'all', offset: 0, limit: 5000 },
  }));
  const ids = (cariArray(daftar.response, 'campaign_id') || []).map((b) => b.campaign_id);
  if (!ids.length) return { baris: 0, campaign: 0 };

  // item_id ada di common_info.item_id_list — sebuah ARRAY, bukan item_id
  // tunggal. Salah baca di sini akan diam-diam menghasilkan nol.
  const petaItem = new Map();
  const hidup = [];
  for (const grup of potong(ids, 100)) {
    const r = await panggil(() => call(EP.adsCampaignSetting, {
      accessToken: token, shopId,
      params: { campaign_id_list: grup.join(','), info_type_list: '1,2,3,4' },
    }));
    for (const b of (cariArray(r.response, 'campaign_id') || [])) {
      const ci = b.common_info || {};
      const items = Array.isArray(ci.item_id_list) ? ci.item_id_list : [];
      petaItem.set(String(b.campaign_id), items);
      // Semua campaign dicatat, termasuk yang sudah ditutup — halaman
      // Iklan yang memutuskan mana yang ditampilkan.
      await simpanCampaign(shopId, 'individu', {
        id: b.campaign_id, nama: ci.ad_name, status: String(ci.campaign_status || '').toLowerCase() || null,
        budget: ci.campaign_budget ?? null, penempatan: ci.campaign_placement, bidding: ci.bidding_method,
        itemId: items[0] || null,
        mulai: wktUnix(ci.campaign_duration?.start_time), selesai: wktUnix(ci.campaign_duration?.end_time),
        mentah: b,
      }).catch(() => {});
      // "closed" dilewati; "paused" dan "ended" TETAP ditanyakan, karena
      // campaign yang dijeda kemarin tetap berbelanja tiga hari lalu.
      if (String(ci.campaign_status || '').toLowerCase() !== 'closed') {
        hidup.push(b.campaign_id);
      }
    }
  }
  if (!hidup.length) return { baris: 0, campaign: 0 };

  const baris = [];
  const barisCampaign = [];
  const hariSet = new Set();
  for (const grup of potong(hidup, 100)) {
    const r = await panggil(() => call(EP.adsCampaignDaily, {
      accessToken: token, shopId,
      params: {
        start_date: tglShopee(mulai), end_date: tglShopee(akhir),
        campaign_id_list: grup.join(','),
      },
    }));
    for (const c of (cariArray(r.response, 'metrics_list') || [])) {
      const items = petaItem.get(String(c.campaign_id)) || [];
      for (const m of (c.metrics_list || [])) {
        const hari = bacaTanggal(m.date);
        if (!hari) continue;
        const e = angka(m.expense);
        const g = angka(m.broad_gmv);
        // Tayangan & klik iklan — field `impression` dan `clicks` ada di
        // metrics_list yang sama (terbukti, lihat catatan endpoint Ads).
        const imp = angka(m.impression);
        const klik = angka(m.clicks);
        const psn = angka(m.broad_order, m.direct_order);
        // Baris campaign dicatat lebih dulu, lepas dari punya item atau
        // tidak — daftar campaign tidak bergantung pada pemetaan produk.
        if (e || g || imp || klik) {
          barisCampaign.push({ hari, campaignId: c.campaign_id, expense: e, gmv: g,
                               impression: imp, clicks: klik, pesanan: psn });
        }
        if (!items.length) continue;
        hariSet.add(hari);
        if (!e && !g && !imp && !klik) continue;
        // Satu campaign satu produk sudah terbukti, tapi kalau suatu saat
        // Shopee mengubahnya, biayanya dibagi rata daripada digandakan ke
        // setiap item — menggandakan akan membuat totalnya melebihi
        // belanja toko dan itu jauh lebih berbahaya.
        for (const it of items) {
          baris.push({ hari, itemId: it, expense: e / items.length, gmv: g / items.length,
                       impression: imp / items.length, clicks: klik / items.length,
                       pesanan: psn / items.length });
        }
      }
    }
  }
  const n = await simpan(shopId, 'individu', [...hariSet], baris);
  // Seluruh hari di rentang ikut dibersihkan, bukan hanya hari yang ada
  // angkanya: campaign yang kemarin berbelanja lalu hari ini berhenti
  // tidak mengirim baris untuk hari ini, dan angka lamanya harus hilang.
  const semuaHari = [];
  for (let t = mulai.getTime(); t <= akhir.getTime(); t += 86400000) semuaHari.push(kunciHari(new Date(t)));
  await simpanHarianCampaign(shopId, 'individu', semuaHari, barisCampaign).catch(() => {});
  return { baris: n, campaign: hidup.length };
}

/** ── Jenis 2: Iklan Produk Otomatis ── */
async function tarikOtomatis(shopId, token, hariList) {
  const baris = [];
  const barisCampaign = [];
  const hariTerisi = [];
  let adaCampaign = false;
  let idCampaign = null;

  for (const hari of hariList) {
    const tgl = tglShopee(new Date(`${hari}T12:00:00+07:00`));
    let offset = 0;
    let aman = true;
    const kumpul = [];
    for (let putar = 0; putar < 10; putar++) {
      let r;
      try {
        r = await panggil(() => call(EP.adsGmsItem, {
          accessToken: token, shopId,
          body: { start_date: tgl, end_date: tgl, offset, limit: 100 },
        }));
      } catch (e) {
        // Toko tanpa iklan otomatis membalas ini. Bukan kegagalan.
        if (String(e.shopeeCode || '').includes('gms_campaign_not_found')) {
          return { baris: 0, ada: false };
        }
        aman = false;
        break;
      }
      adaCampaign = true;
      const resp = r.response || {};
      // Tanpa campaign_id di permintaan, Shopee memulangkan tepat satu
      // campaign otomatis per toko beserta ID-nya (terbukti).
      if (resp.campaign_id) idCampaign = resp.campaign_id;
      const list = cariArray(resp, 'item_id') || [];
      for (const b of list) {
        const e = angka(b?.report?.expense);
        const g = angka(b?.report?.broad_gmv);
        const imp = angka(b?.report?.impression);
        const klik = angka(b?.report?.clicks);
        const psn = angka(b?.report?.broad_order, b?.report?.direct_order);
        if (!e && !g && !imp && !klik) continue;
        kumpul.push({ hari, itemId: b.item_id, expense: e, gmv: g, impression: imp, clicks: klik,
                      pesanan: psn });
      }
      if (!resp.has_next_page || !list.length) break;
      offset += 100;
    }
    if (!aman) continue;
    hariTerisi.push(hari);
    baris.push(...kumpul);
    // Total campaign otomatis hari itu = jumlah seluruh produknya. Sudah
    // dicocokkan dengan get_gms_campaign_performance sampai rupiah.
    const jumlah = (k) => kumpul.reduce((a, x) => a + (x[k] || 0), 0);
    barisCampaign.push({ hari, expense: jumlah('expense'), gmv: jumlah('gmv'),
                         impression: jumlah('impression'), clicks: jumlah('clicks'),
                         pesanan: jumlah('pesanan') });
  }

  const n = await simpan(shopId, 'otomatis', hariTerisi, baris);
  if (idCampaign) {
    try {
      await simpanCampaign(shopId, 'otomatis', { id: idCampaign, nama: 'Iklan Produk Otomatis' });
      await simpanHarianCampaign(shopId, 'otomatis', hariTerisi,
        barisCampaign.map((b) => ({ ...b, campaignId: idCampaign })));
    } catch { /* tampilan tambahan — jangan menggagalkan biaya per produk */ }
  }
  return { baris: n, ada: adaCampaign };
}

export async function tarikIklanItem(shopId, { hariKeBelakang = 3 } = {}) {
  const token = await tokenHidup(shopId);
  const kini = new Date();
  const mulai = new Date(kini.getTime() - hariKeBelakang * 86400000);

  const hariList = [];
  for (let t = mulai.getTime(); t <= kini.getTime(); t += 86400000) {
    hariList.push(kunciHari(new Date(t)));
  }

  const galat = [];
  let individu = { baris: 0, campaign: 0 };
  let otomatis = { baris: 0, ada: false };

  try {
    individu = await tarikIndividu(shopId, token, mulai, kini);
  } catch (e) {
    if (e.kind === 'rate_limit') throw e;
    galat.push(`individu: ${e.message}`);
  }
  try {
    otomatis = await tarikOtomatis(shopId, token, hariList);
  } catch (e) {
    if (e.kind === 'rate_limit') throw e;
    galat.push(`otomatis: ${e.message}`);
  }

  const total = individu.baris + otomatis.baris;
  await log('iklan-item',
    `Toko ${shopId}: ${individu.baris} baris individu (${individu.campaign} campaign), `
    + `${otomatis.baris} baris otomatis${otomatis.ada ? '' : ' (tidak pakai iklan otomatis)'}`
    + (galat.length ? ` — ${galat[0]}` : ''),
    { shopId, ok: !galat.length });

  if (!total && galat.length) throw new Error(galat[0]);
  return { baris: total, individu: individu.baris, otomatis: otomatis.baris, galat };
}

export async function tarikIklanItemSemua({ hariKeBelakang = 3 } = {}) {
  const toko = await tokoAktif();
  const hasil = [];
  for (const t of toko) {
    try {
      const r = await tarikIklanItem(t.shop_id, { hariKeBelakang });
      hasil.push({ shopId: String(t.shop_id), nama: t.shop_name || null, ...r, ok: true });
    } catch (e) {
      await log('iklan-item', `Toko ${t.shop_name || t.shop_id} gagal: ${e.message}`,
        { shopId: t.shop_id, ok: false });
      hasil.push({ shopId: String(t.shop_id), nama: t.shop_name || null, ok: false, error: e.message });
    }
  }
  return hasil;
}
