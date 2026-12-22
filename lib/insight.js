import { q } from './db';

/**
 * Angka halaman Insight. Semua per rentang waktu pesanan DIBUAT, Shopee +
 * TikTok, dengan definisi GMV yang sama dengan Dashboard (lib/dashboard.js):
 * nilai barang setelah diskon penjual, sebelum voucher, tanpa ongkir.
 *
 * "Valid" = tidak batal dan tidak menggantung belum dibayar. GMV bersih =
 * GMV pesanan valid dikurangi nilai retur yang diajukan di rentang ini.
 */

const BATAL_SP = `o.status IN ('CANCELLED','IN_CANCEL')`;
const BATAL_TT = `t.status = 'CANCELLED'`;

const CTE = `
  pes AS (
    SELECT 'shopee'::text AS platform, o.shop_id::text AS shop_id, o.order_sn, o.created_time AS waktu,
           o.pembeli_id, COALESCE(NULLIF(TRIM(o.payment_method), ''), 'Tidak tercatat') AS bayar,
           (${BATAL_SP}) AS batal, (o.status = 'UNPAID') AS belum_bayar,
           o.cancel_reason, o.cancel_by,
           COALESCE((SELECT SUM(oi.price * oi.qty) FROM order_items oi WHERE oi.order_id = o.id), 0) AS gmv
      FROM orders o
     WHERE o.created_time >= $1 AND o.created_time < $2
    UNION ALL
    SELECT 'tiktok', t.shop_id, t.order_id, t.create_time, t.pembeli_id,
           CASE WHEN t.is_cod THEN 'COD' ELSE 'TikTok non-COD' END,
           (${BATAL_TT}), (t.status IN ('UNPAID','ON_HOLD')), NULL, NULL,
           COALESCE((SELECT SUM(i.sale_price) FROM tiktok_order_items i WHERE i.order_id = t.order_id), 0)
      FROM tiktok_orders t
     WHERE t.create_time >= $1 AND t.create_time < $2
  )`;

export async function ringkasInsight({ dari, sampai }) {
  const [inti, retur, ulang, sku, harian] = await Promise.all([
    q(`WITH ${CTE}
       SELECT COUNT(*)::int AS masuk,
              COUNT(*) FILTER (WHERE NOT batal AND NOT belum_bayar)::int AS valid,
              COUNT(*) FILTER (WHERE batal)::int AS batal,
              COALESCE(SUM(gmv), 0)::float AS gmv_kotor,
              COALESCE(SUM(gmv) FILTER (WHERE batal), 0)::float AS gmv_batal,
              COALESCE(SUM(gmv) FILTER (WHERE NOT batal AND NOT belum_bayar), 0)::float AS gmv_valid,
              COALESCE(SUM(gmv) FILTER (WHERE platform = 'shopee' AND NOT batal), 0)::float AS gmv_shopee,
              COALESCE(SUM(gmv) FILTER (WHERE NOT batal), 0)::float AS gmv_tanpa_batal,
              COUNT(DISTINCT platform || shop_id || pembeli_id) FILTER (WHERE NOT batal AND NOT belum_bayar)::int AS pembeli,
              COUNT(*) FILTER (WHERE NOT batal AND NOT belum_bayar AND pembeli_id IS NOT NULL)::int AS valid_berid
         FROM pes`, [dari, sampai]),
    q(`SELECT COALESCE(SUM(refund_amount), 0)::float AS nilai, COUNT(*)::int AS jumlah FROM (
         SELECT refund_amount FROM returns WHERE create_time >= $1 AND create_time < $2
         UNION ALL
         SELECT refund_amount FROM tiktok_returns WHERE create_time >= $1 AND create_time < $2) r`,
       [dari, sampai]).catch(() => [{ nilai: 0, jumlah: 0 }]),
    // Pembeli ulang = pembeli di rentang ini yang sudah pernah memesan sebelumnya
    // di toko yang sama. Sidik pembeli memang per toko (lib/pembeli.js), dan
    // syarat shop_id + pembeli_id memakai indeks idx_orders_pembeli.
    q(`WITH ${CTE}, kini AS (
         SELECT DISTINCT platform, shop_id, pembeli_id FROM pes
          WHERE pembeli_id IS NOT NULL AND NOT batal AND NOT belum_bayar)
       SELECT COUNT(*)::int AS ulang FROM kini k
        WHERE (k.platform = 'shopee' AND EXISTS (
                 SELECT 1 FROM orders o WHERE o.shop_id = k.shop_id::bigint
                    AND o.pembeli_id = k.pembeli_id AND o.created_time < $1))
           OR (k.platform = 'tiktok' AND EXISTS (
                 SELECT 1 FROM tiktok_orders t WHERE t.shop_id = k.shop_id
                    AND t.pembeli_id = k.pembeli_id AND t.create_time < $1))`,
       [dari, sampai]),
    q(`WITH terjual AS (
         SELECT DISTINCT COALESCE(NULLIF(oi.model_sku, ''), oi.item_sku) AS sku
           FROM orders o JOIN order_items oi ON oi.order_id = o.id
          WHERE o.created_time >= $1 AND o.created_time < $2 AND NOT (${BATAL_SP})),
       katalog AS (
         SELECT DISTINCT COALESCE(NULLIF(m.model_sku, ''), p.item_sku) AS sku,
                COALESCE(m.stock, 0) AS stok
           FROM products p LEFT JOIN product_models m ON m.product_id = p.id
          WHERE p.status = 'NORMAL' AND COALESCE(NULLIF(m.model_sku, ''), p.item_sku) IS NOT NULL)
       SELECT (SELECT COUNT(DISTINCT sku) FROM katalog)::int AS katalog,
              (SELECT COUNT(DISTINCT k.sku) FROM katalog k JOIN terjual t ON t.sku = k.sku)::int AS bergerak,
              (SELECT COUNT(DISTINCT k.sku) FROM katalog k
                WHERE k.stok > 0 AND NOT EXISTS (SELECT 1 FROM terjual t WHERE t.sku = k.sku))::int AS diam`,
       [dari, sampai]).catch(() => [{ katalog: 0, bergerak: 0, diam: 0 }]),
    q(`WITH ${CTE}
       SELECT to_char(waktu AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD') AS hari,
              SUM(gmv) FILTER (WHERE NOT batal AND NOT belum_bayar)::float AS gmv,
              COUNT(*) FILTER (WHERE NOT batal AND NOT belum_bayar)::int AS valid
         FROM pes GROUP BY 1`, [dari, sampai]),
  ]);
  const x = inti[0];
  const r = retur[0] || { nilai: 0, jumlah: 0 };
  const puncak = harian.filter((h) => h.valid > 0)
    .map((h) => ({ ...h, rata: h.gmv / h.valid }))
    .sort((a, b) => b.rata - a.rata)[0] || null;
  return {
    ...x,
    retur: r.nilai, returJumlah: r.jumlah,
    gmvBersih: Math.max(x.gmv_valid - r.nilai, 0),
    ulang: ulang[0]?.ulang || 0,
    sku: sku[0],
    puncakRata: puncak,
  };
}

/** Produk menurut GMV pesanan valid, dikelompokkan per SKU. */
export async function paretoProduk({ dari, sampai, batas = 5 }) {
  const rows = await q(`
    WITH baris AS (
      SELECT COALESCE(NULLIF(oi.model_sku, ''), oi.item_sku, oi.item_name) AS kunci, oi.item_name AS nama,
             oi.price * oi.qty AS gmv, oi.qty AS unit, ${BATAL_SP} AS batal, o.order_sn
        FROM orders o JOIN order_items oi ON oi.order_id = o.id
       WHERE o.created_time >= $1 AND o.created_time < $2 AND o.status <> 'UNPAID'
      UNION ALL
      SELECT COALESCE(NULLIF(i.seller_sku, ''), i.product_name), i.product_name,
             i.sale_price, 1, ${BATAL_TT}, t.order_id
        FROM tiktok_orders t JOIN tiktok_order_items i ON i.order_id = t.order_id
       WHERE t.create_time >= $1 AND t.create_time < $2 AND t.status NOT IN ('UNPAID','ON_HOLD'))
    SELECT kunci, MODE() WITHIN GROUP (ORDER BY nama) AS nama,
           COALESCE(SUM(gmv) FILTER (WHERE NOT batal), 0)::float AS gmv,
           COALESCE(SUM(unit) FILTER (WHERE NOT batal), 0)::int AS unit,
           COUNT(DISTINCT order_sn)::int AS pesanan,
           COUNT(DISTINCT order_sn) FILTER (WHERE batal)::int AS batal
      FROM baris GROUP BY kunci
     ORDER BY gmv DESC`, [dari, sampai]);
  const total = rows.reduce((a, x) => a + x.gmv, 0);
  return { atas: rows.slice(0, batas), semua: rows, total };
}

export async function metodeBayar({ dari, sampai }) {
  return q(`WITH ${CTE}
    SELECT bayar, COUNT(*)::int AS jumlah FROM pes
     WHERE NOT batal AND NOT belum_bayar GROUP BY 1 ORDER BY 2 DESC`, [dari, sampai]);
}

/**
 * Alasan batal. Shopee memberi alasan dan pembatalnya; TikTok belum
 * menyimpan alasan, jadi dikelompokkan sebagai "TikTok (alasan belum tersedia)".
 */
export async function alasanBatal({ dari, sampai }) {
  return q(`WITH ${CTE}
    SELECT COALESCE(NULLIF(TRIM(cancel_reason), ''),
                    CASE WHEN platform = 'tiktok' THEN 'TikTok (alasan belum tersedia)' ELSE 'Tanpa alasan' END) AS alasan,
           MODE() WITHIN GROUP (ORDER BY cancel_by) AS oleh,
           COUNT(*)::int AS jumlah, COALESCE(SUM(gmv), 0)::float AS nilai
      FROM pes WHERE batal GROUP BY 1 ORDER BY 3 DESC`, [dari, sampai]);
}

/** Tingkat batal per toko, untuk temuan. */
export async function batalPerToko({ dari, sampai }) {
  return q(`WITH ${CTE}, toko AS (
      SELECT shop_id::text AS shop_id, shop_name, 'shopee'::text AS platform FROM shops
      UNION ALL SELECT shop_id, shop_name, 'tiktok' FROM tiktok_shops)
    SELECT p.platform, p.shop_id, MAX(t.shop_name) AS nama, COUNT(*)::int AS masuk,
           COUNT(*) FILTER (WHERE p.batal)::int AS batal
      FROM pes p LEFT JOIN toko t ON t.shop_id = p.shop_id AND t.platform = p.platform
     GROUP BY 1, 2`, [dari, sampai]);
}

/**
 * Alasan batal Shopee datang dalam bahasa Inggris dan ejaannya berubah-ubah
 * ("Need to change delivery address" vs "Need to Change Delivery Address").
 * Dikelompokkan menurut siapa yang bisa mencegahnya.
 */
const KELOMPOK_BATAL = [
  [/unpaid|payment procedure/i, 'Pembeli tidak membayar', 'Sistem membatalkan otomatis'],
  [/modify|change delivery address|voucher/i, 'Ubah pesanan / alamat / voucher', 'Pembeli, biasanya memesan ulang'],
  [/failed delivery|lost in transit|rejected/i, 'Pengiriman gagal', 'Bisa dicegah toko'],
  [/seller did not ship|out of stock|not responsive/i, 'Penjual tidak mengirim / lambat', 'Bisa dicegah toko'],
  [/cheaper|change of mind|don.t want|others/i, 'Berubah pikiran / lainnya', 'Pembeli'],
];
export function kelompokBatal(rows) {
  const peta = new Map();
  for (const r of rows) {
    const k = KELOMPOK_BATAL.find(([re]) => re.test(r.alasan || ''));
    const label = k ? k[1] : r.alasan;
    const ada = peta.get(label) || { alasan: label, ket: k ? k[2] : 'Lainnya', jumlah: 0, nilai: 0,
                                     cegah: k?.[2] === 'Bisa dicegah toko' };
    ada.jumlah += r.jumlah; ada.nilai += r.nilai;
    peta.set(label, ada);
  }
  return [...peta.values()].sort((a, b) => b.jumlah - a.jumlah);
}

const KELOMPOK_BAYAR = [
  [/cash on delivery|^cod$/i, 'COD'],
  [/spaylater/i, 'SPayLater'],
  [/shopeepay/i, 'ShopeePay'],
  [/qris/i, 'QRIS'],
  [/online payment|bank|card|seabank|transfer|virtual/i, 'Transfer / VA / kartu'],
  [/alfamart|indomaret|gerai/i, 'Gerai ritel'],
];
export function kelompokBayar(rows) {
  const peta = new Map();
  for (const r of rows) {
    const k = KELOMPOK_BAYAR.find(([re]) => re.test(r.bayar || ''));
    const label = k ? k[1] : r.bayar;
    peta.set(label, (peta.get(label) || 0) + r.jumlah);
  }
  return [...peta.entries()].map(([bayar, jumlah]) => ({ bayar, jumlah })).sort((a, b) => b.jumlah - a.jumlah);
}
