import { q } from './db';
import { barisAnalitik } from './analitik';

/**
 * Halaman Transaksi: satu baris per pesanan dengan aliran uangnya.
 *
 * Penjualan, potongan, dan HPP diambil dari barisAnalitik supaya angkanya
 * sama dengan halaman Analitik. Rincian potongan Shopee dibaca dari
 * order_escrow; yang tersimpan hanya komisi, biaya layanan, voucher penjual,
 * dan subsidi Shopee, sisanya ditampilkan sebagai "lainnya" apa adanya.
 */
export async function transaksiRentang({ dari, sampai, mp = null, toko = null }) {
  const baris = await barisAnalitik({ dari, sampai, mp, toko });
  const idSp = [...new Set(baris.filter((r) => r.mp === 'shopee').map((r) => r.oid))];
  const idTt = [...new Set(baris.filter((r) => r.mp === 'tiktok').map((r) => r.oid))];

  const [detSp, detTt, iklan] = await Promise.all([
    idSp.length ? q(`SELECT o.id::text AS oid, o.status, o.created_time, o.ship_time, o.shop_id::text AS shop_id,
                            e.commission_fee::float AS komisi, e.service_fee::float AS layanan,
                            e.seller_discount::float AS voucher, e.shopee_subsidy::float AS subsidi,
                            e.release_at, COALESCE(e.escrow_amount, 0) > 0 AS cair
                       FROM orders o LEFT JOIN order_escrow e ON e.order_id = o.id
                      WHERE o.id = ANY($1::bigint[])`, [idSp]) : [],
    idTt.length ? q(`SELECT order_id AS oid, status, create_time AS created_time, NULL::timestamptz AS ship_time
                       FROM tiktok_orders WHERE order_id = ANY($1::text[])`, [idTt]) : [],
    q(`SELECT
         (SELECT COALESCE(SUM(expense), 0) FROM ad_spend
           WHERE ($3::text IS NULL OR $3 = 'shopee')
             AND day >= ($1::timestamptz AT TIME ZONE 'Asia/Jakarta')::date
             AND day <  ($2::timestamptz AT TIME ZONE 'Asia/Jakarta')::date)::float AS shopee,
         (SELECT COALESCE(SUM(biaya), 0) FROM tiktok_ad_spend
           WHERE ($3::text IS NULL OR $3 = 'tiktok')
             AND day >= ($1::timestamptz AT TIME ZONE 'Asia/Jakarta')::date
             AND day <  ($2::timestamptz AT TIME ZONE 'Asia/Jakarta')::date)::float AS tiktok`,
      [dari, sampai, mp]),
  ]);
  const det = new Map();
  for (const d of detSp) det.set('shopee' + d.oid, d);
  for (const d of detTt) det.set('tiktok' + d.oid, d);

  const peta = new Map();
  for (const r of baris) {
    const k = r.mp + r.oid;
    let t = peta.get(k);
    if (!t) {
      const d = det.get(k) || {};
      t = {
        kunci: k, mp: r.mp, oid: r.oid, order_sn: r.order_sn, toko: r.toko, tgl: r.tgl, bayar: r.bayar,
        cod: /cod/i.test(r.bayar || ''), batal: r.batal, retur: r.retur, status: d.status || null,
        dibuat: d.created_time || null, dikirim: d.ship_time || null, cairAt: d.release_at || null,
        sudahCair: r.mp === 'shopee' ? Boolean(d.cair) : null,
        komisi: d.komisi ?? null, layanan: d.layanan ?? null, voucher: d.voucher ?? null, subsidi: d.subsidi ?? null,
        penjualan: 0, potongan: 0, hpp: 0, hppKosong: false, taksir: false, barang: [],
      };
      peta.set(k, t);
    }
    t.penjualan += r.nilai;
    t.potongan += r.potongan;
    if (r.hpp === null) t.hppKosong = true; else t.hpp += r.hpp;
    if (r.taksir) t.taksir = true;
    t.barang.push({ nama: r.nama, varian: r.varian, sku: r.kode || r.sku, qty: r.qty, nilai: r.nilai, msid: r.msid ?? null,
                    potongan: r.potongan, taksir: r.taksir });
  }
  const daftar = [...peta.values()];
  for (const t of daftar) {
    t.laba = t.hppKosong ? null : t.penjualan - t.potongan - t.hpp;
    t.persenPotongan = t.penjualan ? (t.potongan / t.penjualan) * 100 : 0;
    t.persenLaba = t.laba === null || !t.penjualan ? null : (t.laba / t.penjualan) * 100;
  }
  daftar.sort((a, b) => String(b.dibuat || b.tgl).localeCompare(String(a.dibuat || a.tgl)));
  return { daftar, iklan: (iklan[0]?.shopee || 0) + (iklan[0]?.tiktok || 0) };
}

/** Pesanan Shopee satu barang, harga satuan sama, potongan beda > 2 poin persen. */
export function potonganTakKonsisten(daftar) {
  const grup = new Map();
  for (const t of daftar) {
    if (t.mp !== 'shopee' || t.batal || t.taksir || t.barang.length !== 1) continue;
    const b = t.barang[0];
    const harga = Math.round(b.nilai / b.qty);
    const k = `${b.sku}|${harga}`;
    if (!grup.has(k)) grup.set(k, { sku: b.sku, nama: b.nama, harga, isi: [] });
    grup.get(k).isi.push(t);
  }
  const hasil = [];
  for (const g of grup.values()) {
    if (g.isi.length < 2) continue;
    const urut = [...g.isi].sort((a, b) => a.persenPotongan - b.persenPotongan);
    const rendah = urut[0], tinggi = urut[urut.length - 1];
    const selisih = tinggi.persenPotongan - rendah.persenPotongan;
    if (selisih <= 2) continue;
    const pakaiVoucher = g.isi.some((t) => (t.voucher || 0) > 0);
    hasil.push({ ...g, n: g.isi.length, rendah, tinggi, selisih,
                 sebab: pakaiVoucher ? 'Sebagian pesanan memakai voucher penjual'
                   : 'Tidak ada voucher penjual; kemungkinan komisi affiliate atau biaya kampanye (tidak dirinci di data tersimpan)' });
  }
  return hasil.sort((a, b) => b.selisih - a.selisih);
}

/** SKU yang terjual di lebih dari satu harga satuan. */
export function hargaBervariasi(daftar) {
  const per = new Map();
  for (const t of daftar) {
    if (t.batal) continue;
    for (const b of t.barang) {
      if (!per.has(b.sku)) per.set(b.sku, { sku: b.sku, nama: b.nama, harga: new Map() });
      const h = Math.round(b.nilai / b.qty);
      per.get(b.sku).harga.set(h, (per.get(b.sku).harga.get(h) || 0) + b.qty);
    }
  }
  return [...per.values()].filter((s) => s.harga.size > 1)
    .map((s) => ({ ...s, harga: [...s.harga.entries()].sort((a, b) => b[1] - a[1]) }))
    .sort((a, b) => b.harga.length - a.harga.length);
}

export const SEBARAN_MARGIN = [
  ['Rugi', (m) => m < 0], ['0–10%', (m) => m >= 0 && m < 10], ['10–20%', (m) => m >= 10 && m < 20],
  ['20–30%', (m) => m >= 20 && m < 30], ['30% ke atas', (m) => m >= 30],
];

export const LIHAT = {
  semua: ['Semua', () => true],
  rugi: ['Rugi', (t) => !t.batal && t.laba !== null && t.laba < 0],
  cod: ['COD', (t) => t.cod],
  'tanpa-rincian': ['Belum ada rincian potongan', (t) => !t.batal && t.taksir],
  'hpp-kosong': ['HPP kosong', (t) => !t.batal && t.hppKosong],
  'belum-cair': ['Belum cair', (t) => t.mp === 'shopee' && !t.batal && t.status === 'COMPLETED' && !t.sudahCair],
  'cod-batal': ['COD batal', (t) => t.cod && t.batal],
  retur: ['Retur', (t) => t.retur],
  batal: ['Batal', (t) => t.batal],
};
