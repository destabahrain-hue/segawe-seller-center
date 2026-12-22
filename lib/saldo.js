import { q, one, log } from './db';
import { call, tidur } from './shopee';
import { EP, JEDA_MS } from './endpoints';
import { tokenHidup } from './tokens';

/**
 * ── Saldo Penjual Shopee per toko ──
 *
 * Shopee tidak punya endpoint "berapa saldo saya sekarang". Yang ada daftar
 * transaksi dompet, dan tiap barisnya membawa SALDO BERJALAN sesudah
 * transaksi itu. Jadi saldo terkini = saldo berjalan pada transaksi dengan
 * waktu paling baru.
 *
 * Dua perangkap yang sudah terbukti mahal di app Numedix:
 *
 *  1. `transaction_time_from/to` diterima Shopee tanpa protes TAPI DIABAIKAN.
 *     Yang benar-benar dipakai `create_time_from/to`.
 *  2. Rentang waktunya dibatasi — 30 hari ditolak "time period too large".
 *     Karena itu jendelanya 14 hari, dan kalau kosong dicoba mundur lagi
 *     (toko yang sepi bisa saja tidak punya transaksi dua minggu terakhir).
 *
 * Nama kolom saldo berjalan tidak dijamin sama selamanya, jadi dicari dari
 * beberapa kemungkinan dan nama yang akhirnya dipakai ikut disimpan. Kalau
 * tidak satu pun ketemu, daftar nama kolom yang DIKIRIM Shopee disimpan apa
 * adanya — supaya kalau suatu saat berubah, penyebabnya langsung kelihatan
 * di layar tanpa perlu membongkar kode lagi.
 */

const KANDIDAT = ['current_balance', 'wallet_balance', 'balance', 'current_balance_amount', 'amount_after'];
const JENDELA_HARI = 14;
const MUNDUR_MAKS = 6;          // 6 × 14 hari ≈ 12 minggu ke belakang

function bacaSaldo(trx) {
  for (const k of KANDIDAT) {
    if (trx[k] != null && trx[k] !== '' && Number.isFinite(Number(trx[k]))) {
      return { nilai: Number(trx[k]), kolom: k };
    }
  }
  return null;
}

async function saldoSatuToko(shopId) {
  const token = await tokenHidup(shopId);
  const sekarang = Math.floor(Date.now() / 1000);
  const lebar = JENDELA_HARI * 86400;

  for (let i = 0; i < MUNDUR_MAKS; i++) {
    const sampai = sekarang - i * lebar;
    const json = await call(EP.dompetTransaksi, {
      accessToken: token, shopId,
      params: { page_no: 1, page_size: 50, create_time_from: sampai - lebar, create_time_to: sampai },
    });
    const daftar = json.response?.transaction_list || json.response?.wallet_transaction_list || [];
    if (!daftar.length) continue;

    // Urutan balasan tidak dijamin, jadi baris terbaru dicari sendiri.
    const terbaru = daftar.reduce((a, t) => (Number(t.create_time || 0) > Number(a.create_time || 0) ? t : a), daftar[0]);
    const saldo = bacaSaldo(terbaru);
    if (!saldo) {
      return { galat: 'Kolom saldo berjalan tidak ditemukan di balasan Shopee',
               contohKolom: Object.keys(terbaru).join(', ').slice(0, 400) };
    }
    return {
      saldo: saldo.nilai, kolom: saldo.kolom,
      mataUang: terbaru.currency || json.response?.currency || 'IDR',
      transaksiAt: terbaru.create_time ? new Date(Number(terbaru.create_time) * 1000) : null,
    };
  }
  return { galat: `Tidak ada transaksi dompet dalam ${JENDELA_HARI * MUNDUR_MAKS} hari terakhir` };
}

/** Tarik saldo semua toko aktif. Satu panggilan per toko, murah. */
export async function tarikSaldo({ shopId = null } = {}) {
  const toko = await q(
    `SELECT shop_id, shop_name FROM shops WHERE status = 'active' ${shopId ? 'AND shop_id = $1' : ''}
     ORDER BY shop_name`, shopId ? [shopId] : []);

  let ok = 0, gagal = 0;
  for (const t of toko) {
    let hasil;
    try {
      hasil = await saldoSatuToko(t.shop_id);
    } catch (e) {
      hasil = { galat: `${e.shopeeCode || ''} ${e.message}`.trim().slice(0, 300) };
    }
    if (hasil.galat) gagal++; else ok++;
    await q(
      `INSERT INTO saldo_toko (shop_id, saldo, mata_uang, transaksi_at, diambil_at, kolom, contoh_kolom, galat)
       VALUES ($1,$2,$3,$4, now(), $5,$6,$7)
       ON CONFLICT (shop_id) DO UPDATE SET
         saldo = COALESCE(EXCLUDED.saldo, saldo_toko.saldo),
         mata_uang = COALESCE(EXCLUDED.mata_uang, saldo_toko.mata_uang),
         transaksi_at = COALESCE(EXCLUDED.transaksi_at, saldo_toko.transaksi_at),
         diambil_at = now(), kolom = COALESCE(EXCLUDED.kolom, saldo_toko.kolom),
         contoh_kolom = EXCLUDED.contoh_kolom, galat = EXCLUDED.galat`,
      [t.shop_id, hasil.saldo ?? null, hasil.mataUang || null, hasil.transaksiAt || null,
       hasil.kolom || null, hasil.contohKolom || null, hasil.galat || null]);
    await tidur(JEDA_MS);
  }
  if (ok || gagal) await log('saldo', `Saldo penjual: ${ok} toko terbaca, ${gagal} gagal`, { ok: gagal === 0 });
  return { ok, gagal };
}

/** Saldo tersimpan untuk ditampilkan, tanpa memanggil Shopee. */
export async function saldoTersimpan() {
  const baris = await q(
    `SELECT s.shop_id, s.shop_name, st.saldo, st.mata_uang, st.transaksi_at, st.diambil_at, st.kolom,
            st.contoh_kolom, st.galat
     FROM shops s LEFT JOIN saldo_toko st ON st.shop_id = s.shop_id
     WHERE s.status = 'active' ORDER BY st.saldo DESC NULLS LAST, s.shop_name`);
  const total = baris.reduce((a, b) => a + Number(b.saldo || 0), 0);
  const terakhir = baris.reduce((a, b) => (b.diambil_at && (!a || b.diambil_at > a) ? b.diambil_at : a), null);
  return { baris, total, terakhir, adaGalat: baris.some((b) => b.galat) };
}

/** Dipakai panel diagnosa sekali pakai kalau kolom saldonya tidak ketemu. */
export async function contohTransaksi(shopId) {
  const token = await tokenHidup(shopId);
  const sekarang = Math.floor(Date.now() / 1000);
  const json = await call(EP.dompetTransaksi, {
    accessToken: token, shopId,
    params: { page_no: 1, page_size: 5, create_time_from: sekarang - JENDELA_HARI * 86400, create_time_to: sekarang },
  });
  return json.response || json;
}

export async function saldoSatu(shopId) {
  return one(`SELECT * FROM saldo_toko WHERE shop_id = $1`, [shopId]);
}
