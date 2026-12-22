import { q } from './db';
import { tarifPlatform } from './report';
import { tarifTiktok } from './gabung';
import { tarifCairTiktok } from './tiktok-keuangan';
import { rentang, sebelumnya } from './rentang';

/**
 * Sumber data bersama halaman Analitik (docs/gaya-gurita/ANALITIK.md).
 *
 * Satu baris per baris barang pesanan yang DIBUAT di rentang ini, Shopee +
 * TikTok, tanpa pesanan belum dibayar. Omzet bersih = baris tidak batal,
 * sama dengan definisi omzet Laporan Toko dan Dashboard; omzet kotor ikut
 * menghitung yang batal. Semua hitungan lanjutan ada di lib/analitik-hitung.js
 * supaya bisa diuji tanpa database.
 *
 * Potongan marketplace per baris:
 *  - Shopee yang sudah cair: (nilai barang pesanan − dana cair) dibagi ke
 *    baris menurut porsi nilainya. Ini angka asli.
 *  - Shopee belum cair dan semua TikTok: nilai × tarif terukur toko itu.
 *    TikTok tidak memberi potongan per pesanan; baris ini ditandai `taksir`.
 */
export async function barisAnalitik({ dari, sampai, mp = null, toko = null }) {
  const tokoTt = String(toko || '').startsWith('tt-') ? String(toko).slice(3) : null;
  const tokoSp = toko && !tokoTt ? String(toko) : null;
  const pakaiSp = !tokoTt && mp !== 'tiktok';
  const pakaiTt = !tokoSp && mp !== 'shopee';

  const bagian = [];
  if (pakaiSp) {
    bagian.push(`
      SELECT 'shopee'::text AS mp, o.shop_id::text AS shop_id, s.shop_name, o.id::text AS oid, o.order_sn,
             o.created_time AS waktu, o.status = 'CANCELLED' AS batal,
             o.cancel_reason AS alasan, o.cancel_by AS pembatal,
             COALESCE(NULLIF(TRIM(o.payment_method), ''), 'Tidak tercatat') AS bayar,
             COALESCE(NULLIF(TRIM(o.carrier), ''), 'Belum ditentukan') AS kurir,
             o.pembeli_id, o.buyer_username AS pembeli, NULL::text AS kota, NULL::text AS provinsi,
             oi.item_id::text AS produk_id, oi.item_name AS nama,
             pm.model_name AS varian,
             COALESCE(NULLIF(TRIM(oi.model_sku), ''), NULLIF(TRIM(oi.item_sku), ''), '(tanpa SKU)') AS sku,
             oi.qty::numeric AS qty, (oi.qty * oi.price)::numeric AS nilai,
             COALESCE(mm.master_sku_id, mi.master_sku_id) AS msid,
             CASE WHEN COALESCE(e.escrow_amount, 0) > 0 THEN e.escrow_bersih END AS cair,
             EXISTS (SELECT 1 FROM returns r WHERE r.shop_id = o.shop_id AND r.order_sn = o.order_sn) AS retur
        FROM orders o
        JOIN order_items oi ON oi.order_id = o.id
        LEFT JOIN shops s ON s.shop_id = o.shop_id
        LEFT JOIN order_escrow e ON e.order_id = o.id
        LEFT JOIN products p ON p.shop_id = o.shop_id AND p.item_id = oi.item_id
        LEFT JOIN product_models pm ON pm.product_id = p.id AND pm.model_id = oi.model_id
        LEFT JOIN sku_mapping mm ON mm.shop_id = o.shop_id AND mm.shop_sku = oi.model_sku
        LEFT JOIN sku_mapping mi ON mi.shop_id = o.shop_id AND mi.shop_sku = oi.item_sku
       WHERE o.created_time >= $1 AND o.created_time < $2
         AND COALESCE(o.status, '') <> 'UNPAID'
         AND ($3::text IS NULL OR o.shop_id::text = $3)`);
  }
  if (pakaiTt) {
    bagian.push(`
      -- Nama kolom ditulis lagi: kalau hanya cabang ini yang ikut, nama dari sinilah yang dipakai.
      SELECT 'tiktok'::text AS mp, t.shop_id AS shop_id, ts.shop_name AS shop_name, t.order_id AS oid, t.order_id AS order_sn,
             t.create_time AS waktu, t.status = 'CANCELLED' AS batal, NULL::text AS alasan, NULL::text AS pembatal,
             CASE WHEN t.is_cod THEN 'COD' ELSE 'TikTok non-COD' END AS bayar,
             COALESCE(NULLIF(TRIM(t.shipping_provider), ''), 'Belum ditentukan') AS kurir,
             t.pembeli_id AS pembeli_id, NULL::text AS pembeli, t.kota AS kota, t.provinsi AS provinsi,
             i.product_id AS produk_id, i.product_name AS nama, i.sku_name AS varian,
             COALESCE(NULLIF(TRIM(i.seller_sku), ''), '(tanpa SKU)') AS sku,
             1::numeric AS qty, i.sale_price::numeric AS nilai,
             m.master_sku_id AS msid, NULL::numeric AS cair,
             EXISTS (SELECT 1 FROM tiktok_returns r WHERE r.order_id = t.order_id) AS retur
        FROM tiktok_orders t
        JOIN tiktok_order_items i ON i.order_id = t.order_id
        LEFT JOIN tiktok_shops ts ON ts.shop_id = t.shop_id
        LEFT JOIN tiktok_sku_mapping m ON m.shop_id = i.shop_id AND m.seller_sku = i.seller_sku
       WHERE t.create_time >= $1 AND t.create_time < $2
         AND t.status NOT IN ('UNPAID','ON_HOLD')
         AND ($4::text IS NULL OR t.shop_id = $4)`);
  }
  if (!bagian.length) return [];

  const [rows, tarifSp, tarifTt, tarifCair] = await Promise.all([
    q(`WITH _p AS (SELECT $1::timestamptz, $2::timestamptz, $3::text, $4::text),
          semua AS (${bagian.join(' UNION ALL ')})
       SELECT s.mp, s.shop_id, s.shop_name, s.oid, s.order_sn, s.batal, s.alasan, s.pembatal, s.bayar, s.kurir,
              s.pembeli_id, s.pembeli, s.kota, s.provinsi, s.produk_id, s.nama, s.varian, s.sku, s.retur,
              s.qty::float AS qty, s.nilai::float AS nilai, s.cair::float AS cair,
              to_char(s.waktu AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD') AS tgl,
              EXTRACT(HOUR FROM s.waktu AT TIME ZONE 'Asia/Jakarta')::int AS jam,
              EXTRACT(ISODOW FROM s.waktu AT TIME ZONE 'Asia/Jakarta')::int AS dow,
              ms.code AS kode, ms.name AS nama_master, ms.id::text AS msid,
              CASE WHEN ms.id IS NULL THEN NULL
                   WHEN ms.kind = 'paket' THEN (
                     SELECT SUM(c.qty * hpp_pada(c.child_id, (s.waktu AT TIME ZONE 'Asia/Jakarta')::date))
                       FROM master_sku_component c WHERE c.parent_id = ms.id)
                   ELSE hpp_pada(ms.id, (s.waktu AT TIME ZONE 'Asia/Jakarta')::date) END::float AS hpp_unit
         FROM semua s LEFT JOIN master_sku ms ON ms.id = s.msid`, [dari, sampai, tokoSp, tokoTt]),
    pakaiSp ? tarifPlatform().catch(() => null) : null,
    pakaiTt ? tarifTiktok().catch(() => null) : null,
    pakaiTt ? tarifCairTiktok().catch(() => new Map()) : new Map(),
  ]);

  // Potongan asli Shopee dibagi menurut porsi nilai baris dalam pesanannya.
  const nilaiPesanan = new Map();
  for (const r of rows) nilaiPesanan.set(r.mp + r.oid, (nilaiPesanan.get(r.mp + r.oid) || 0) + r.nilai);
  for (const r of rows) {
    const total = nilaiPesanan.get(r.mp + r.oid) || 0;
    if (r.mp === 'shopee' && r.cair !== null && total > 0) {
      r.potongan = Math.max(total - r.cair, 0) * (r.nilai / total);
      r.taksir = false;
    } else {
      const t = r.mp === 'shopee'
        ? (tarifSp ? tarifSp.tarif(r.shop_id) : 0.14)
        : (tarifCair.get(String(r.shop_id)) ?? (tarifTt ? tarifTt.tarif(r.shop_id) : 0.14));
      r.potongan = r.nilai * t;
      r.taksir = true;
    }
    r.hpp = r.hpp_unit === null ? null : r.hpp_unit * r.qty;
    r.toko = r.mp === 'tiktok' ? `${r.shop_name || r.shop_id} (TikTok)` : (r.shop_name || `Toko ${r.shop_id}`);
    r.kunciToko = r.mp === 'tiktok' ? `tt-${r.shop_id}` : r.shop_id;
    r.produk = r.mp + ':' + (r.produk_id || r.nama);
  }
  return rows;
}

/** Daftar toko untuk saringan, dengan kunci yang sama dengan barisAnalitik. */
export async function daftarToko() {
  return q(`SELECT shop_id::text AS kunci, shop_name AS nama, 'shopee' AS mp FROM shops
            UNION ALL SELECT 'tt-' || shop_id, shop_name, 'tiktok' FROM tiktok_shops
            ORDER BY mp, nama NULLS LAST`).catch(() => []);
}

/**
 * Baris kendali standar: Hari ini · Bulan ini · Bulan lalu · 30 hari · Kustom,
 * marketplace, dan toko. Bawaannya satu bulan supaya kueri tetap ringan.
 */
export const RENTANG_ANALITIK = [
  ['hari-ini', 'Hari ini'], ['bulan-ini', 'Bulan ini'], ['bulan-lalu', 'Bulan lalu'],
  ['30h', '30 hari'], ['custom', 'Kustom'],
];

// Kode lain yang dikenal lib/rentang.js tetap diterima supaya halaman lama
// (mis. Laporan Toko dengan bawaan "kemarin") bisa memakai kendali yang sama.
const KODE_SAH = ['hari-ini', 'kemarin', '7h', '14h', '30h', '90h', 'bulan-ini', 'bulan-lalu', 'custom'];

export function bacaKendali(sp = {}, bawaan = '30h') {
  const kode = KODE_SAH.includes(sp?.r) ? sp.r : bawaan;
  const r = rentang(kode, sp?.dari || null, sp?.sampai || null);
  const kini = new Date();
  const ujung = new Date(Math.min(kini, r.sampai));
  const cmpPenuh = sebelumnya(r);
  // Rentang berjalan dibandingkan sampai titik yang sama di periode sebelumnya.
  const cmp = { dari: cmpPenuh.dari, sampai: new Date(cmpPenuh.dari.getTime() + (ujung - r.dari)) };
  const mp = ['shopee', 'tiktok'].includes(sp?.mp) ? sp.mp : null;
  const toko = sp?.toko ? String(sp.toko) : null;
  return { kode, r, cmp, mp, toko, ujung, hari: Math.max(Math.round((ujung - r.dari) / 86400e3), 1) };
}

/** Tautan dengan parameter kendali yang sama, ditambah atau diganti. */
export function tautKendali(path, sp = {}, ubah = {}) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...sp, ...ubah })) if (v !== null && v !== undefined && v !== '') p.set(k, v);
  const s = p.toString();
  return s ? `${path}?${s}` : path;
}
