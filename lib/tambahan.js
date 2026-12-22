import { q } from './db';

/**
 * Data halaman tambahan: Analisa Pembatalan, Produk Gerbang, Kompas Bisnis.
 * Basis waktunya pesanan DIBUAT, Shopee + TikTok, nilai barang setelah
 * diskon penjual (sama dengan Dashboard dan Insight).
 */

const PES = `
  pes AS (
    SELECT 'shopee'::text AS platform, o.shop_id::text AS shop_id, o.id::text AS kunci, o.created_time AS waktu,
           o.status IN ('CANCELLED','IN_CANCEL') AS batal, o.status = 'UNPAID' AS belum_bayar,
           o.cancel_reason AS alasan, COALESCE(NULLIF(TRIM(o.carrier), ''), 'Belum ditentukan') AS kurir,
           (o.payment_method ILIKE 'cash on delivery%') AS cod,
           COALESCE((SELECT SUM(oi.price * oi.qty) FROM order_items oi WHERE oi.order_id = o.id), 0) AS gmv
      FROM orders o WHERE o.created_time >= $1 AND o.created_time < $2
    UNION ALL
    SELECT 'tiktok', t.shop_id, t.order_id, t.create_time,
           t.status = 'CANCELLED', t.status IN ('UNPAID','ON_HOLD'), NULL,
           COALESCE(NULLIF(TRIM(t.shipping_provider), ''), 'Belum ditentukan'), COALESCE(t.is_cod, false),
           COALESCE((SELECT SUM(i.sale_price) FROM tiktok_order_items i WHERE i.order_id = t.order_id), 0)
      FROM tiktok_orders t WHERE t.create_time >= $1 AND t.create_time < $2
  )`;

const TOKO = `
  toko AS (
    SELECT shop_id::text AS shop_id, shop_name, 'shopee'::text AS platform FROM shops
    UNION ALL SELECT shop_id, shop_name, 'tiktok' FROM tiktok_shops)`;

/**
 * Produk Gerbang: barang di pesanan PERTAMA pembeli baru, dan berapa dari
 * pembeli itu yang kembali membeli dalam `jendela` hari. Sidik pembeli per
 * toko, jadi "pembeli baru" berarti baru di toko itu. Hanya pembeli yang
 * sudah "matang" (pesanan pertamanya sudah lewat `jendela` hari) yang
 * dihitung, supaya pembeli kemarin tidak terbaca "tidak kembali".
 */
export async function produkGerbang({ dari, sampai, jendela = 60, batas = 30 }) {
  return q(`
    WITH pertama AS (
      -- Pesanan pertama = tidak ada pesanan sah sebelumnya dari pembeli yang
      -- sama di toko yang sama. Memakai indeks (shop_id, pembeli_id).
      SELECT 'shopee'::text AS platform, o.shop_id::text AS shop_id, o.pembeli_id, o.id::text AS kunci,
             EXTRACT(EPOCH FROM ((SELECT MIN(o3.created_time) FROM orders o3
                                   WHERE o3.shop_id = o.shop_id AND o3.pembeli_id = o.pembeli_id
                                     AND o3.created_time > o.created_time
                                     AND o3.status NOT IN ('CANCELLED','UNPAID','IN_CANCEL')) - o.created_time)) / 86400 AS jeda
        FROM orders o
       WHERE o.created_time >= $1 AND o.created_time < LEAST($2, now() - make_interval(days => $3))
         AND o.pembeli_id IS NOT NULL
         AND o.status NOT IN ('CANCELLED','UNPAID','IN_CANCEL')
         AND NOT EXISTS (SELECT 1 FROM orders o2 WHERE o2.shop_id = o.shop_id AND o2.pembeli_id = o.pembeli_id
                            AND o2.created_time < o.created_time
                            AND o2.status NOT IN ('CANCELLED','UNPAID','IN_CANCEL'))
      UNION ALL
      SELECT 'tiktok', t.shop_id, t.pembeli_id, t.order_id,
             EXTRACT(EPOCH FROM ((SELECT MIN(t3.create_time) FROM tiktok_orders t3
                                   WHERE t3.shop_id = t.shop_id AND t3.pembeli_id = t.pembeli_id
                                     AND t3.create_time > t.create_time
                                     AND t3.status NOT IN ('CANCELLED','UNPAID','ON_HOLD')) - t.create_time)) / 86400
        FROM tiktok_orders t
       WHERE t.create_time >= $1 AND t.create_time < LEAST($2, now() - make_interval(days => $3))
         AND t.pembeli_id IS NOT NULL
         AND t.status NOT IN ('CANCELLED','UNPAID','ON_HOLD')
         AND NOT EXISTS (SELECT 1 FROM tiktok_orders t2 WHERE t2.shop_id = t.shop_id AND t2.pembeli_id = t.pembeli_id
                            AND t2.create_time < t.create_time AND t2.status NOT IN ('CANCELLED','UNPAID','ON_HOLD'))
    ),
    barang AS (
      SELECT p.platform, p.pembeli_id, p.shop_id, p.jeda,
             COALESCE(NULLIF(oi.model_sku, ''), oi.item_sku, oi.item_name) AS sku, oi.item_name AS nama
        FROM pertama p JOIN order_items oi ON oi.order_id = CASE WHEN p.platform = 'shopee' THEN p.kunci::bigint END
      UNION ALL
      SELECT p.platform, p.pembeli_id, p.shop_id, p.jeda,
             COALESCE(NULLIF(i.seller_sku, ''), i.product_name), i.product_name
        FROM pertama p JOIN tiktok_order_items i ON p.platform = 'tiktok' AND i.order_id = p.kunci
    )
    SELECT sku, MODE() WITHIN GROUP (ORDER BY nama) AS nama,
           COUNT(DISTINCT platform || shop_id || pembeli_id)::int AS pembeli_baru,
           COUNT(DISTINCT platform || shop_id || pembeli_id) FILTER (WHERE jeda <= $3)::int AS kembali,
           (PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY jeda) FILTER (WHERE jeda <= $3))::float AS jeda_median
      FROM barang GROUP BY sku
     HAVING COUNT(DISTINCT platform || shop_id || pembeli_id) >= 5
     ORDER BY pembeli_baru DESC
     LIMIT ${Number(batas) || 30}`, [dari, sampai, Number(jendela) || 60]);
}

/** Empat peran produk gerbang: menarik (banyak pembeli baru) × menahan (banyak yang kembali). */
export function peranGerbang(pembeliBaru, tingkatKembali, ambangBaru, ambangKembali) {
  const menarik = pembeliBaru >= ambangBaru;
  const menahan = tingkatKembali >= ambangKembali;
  if (menarik && menahan) return { kunci: 'bintang', label: 'Bintang', saran: 'Jadikan iklan akuisisi utama dan jaga stoknya.' };
  if (menarik) return { kunci: 'magnet', label: 'Magnet', saran: 'Menarik tapi pembeli tidak kembali: sisipkan brosur atau voucher beli lagi.' };
  if (menahan) return { kunci: 'penjaga', label: 'Penjaga', saran: 'Pembelinya setia: perluas jangkauan lewat iklan dan bundling.' };
  return { kunci: 'tinjau', label: 'Perlu ditinjau', saran: 'Cek harga, ulasan, dan deskripsi sebelum mengiklankannya.' };
}

/**
 * Kompas Bisnis: posisi tiap toko dan produk menurut pertumbuhan GMV
 * (rentang ini vs rentang sebelumnya dengan panjang sama) dan porsinya.
 */
export async function kompas({ dari, sampai, dariLalu, sampaiLalu }) {
  const [toko, produk] = await Promise.all([
    q(`WITH kini AS (WITH ${PES} SELECT platform, shop_id, SUM(gmv) FILTER (WHERE NOT batal) AS gmv,
                                         COUNT(*) AS masuk, COUNT(*) FILTER (WHERE batal) AS batal FROM pes GROUP BY 1, 2),
            lalu AS (WITH pes AS (
                       SELECT 'shopee'::text AS platform, o.shop_id::text AS shop_id,
                              COALESCE((SELECT SUM(oi.price * oi.qty) FROM order_items oi WHERE oi.order_id = o.id), 0) AS gmv
                         FROM orders o WHERE o.created_time >= $3 AND o.created_time < $4
                          AND o.status NOT IN ('CANCELLED','IN_CANCEL')
                       UNION ALL
                       SELECT 'tiktok', t.shop_id,
                              COALESCE((SELECT SUM(i.sale_price) FROM tiktok_order_items i WHERE i.order_id = t.order_id), 0)
                         FROM tiktok_orders t WHERE t.create_time >= $3 AND t.create_time < $4 AND t.status <> 'CANCELLED')
                     SELECT platform, shop_id, SUM(gmv) AS gmv FROM pes GROUP BY 1, 2),
            ${TOKO}
       SELECT t.platform, t.shop_id, COALESCE(t.shop_name, t.shop_id) AS nama,
              COALESCE(k.gmv, 0)::float AS gmv, COALESCE(l.gmv, 0)::float AS gmv_lalu,
              COALESCE(k.masuk, 0)::int AS masuk, COALESCE(k.batal, 0)::int AS batal
         FROM toko t LEFT JOIN kini k ON k.platform = t.platform AND k.shop_id = t.shop_id
                     LEFT JOIN lalu l ON l.platform = t.platform AND l.shop_id = t.shop_id
        WHERE COALESCE(k.gmv, 0) > 0 OR COALESCE(l.gmv, 0) > 0
        ORDER BY gmv DESC`, [dari, sampai, dariLalu, sampaiLalu]),
    q(`WITH baris AS (
         SELECT COALESCE(NULLIF(oi.model_sku, ''), oi.item_sku, oi.item_name) AS sku, oi.item_name AS nama,
                (o.created_time >= $1) AS kini, oi.price * oi.qty AS gmv
           FROM orders o JOIN order_items oi ON oi.order_id = o.id
          WHERE o.created_time >= $3 AND o.created_time < $2 AND o.status NOT IN ('CANCELLED','IN_CANCEL','UNPAID')
         UNION ALL
         SELECT COALESCE(NULLIF(i.seller_sku, ''), i.product_name), i.product_name,
                (t.create_time >= $1), i.sale_price
           FROM tiktok_orders t JOIN tiktok_order_items i ON i.order_id = t.order_id
          WHERE t.create_time >= $3 AND t.create_time < $2 AND t.status NOT IN ('CANCELLED','UNPAID','ON_HOLD'))
       SELECT sku, MODE() WITHIN GROUP (ORDER BY nama) AS nama,
              COALESCE(SUM(gmv) FILTER (WHERE kini), 0)::float AS gmv,
              COALESCE(SUM(gmv) FILTER (WHERE NOT kini), 0)::float AS gmv_lalu
         FROM baris GROUP BY sku
        HAVING SUM(gmv) > 0
        ORDER BY gmv DESC LIMIT 40`, [dari, sampai, dariLalu]),
  ]);
  return { toko, produk };
}

/** Kuadran kompas dari pertumbuhan (%) dan porsi (%). */
export function kuadran(tumbuh, porsi, ambangPorsi) {
  const naik = tumbuh >= 0;
  const besar = porsi >= ambangPorsi;
  if (naik && besar) return { kunci: 'andalan', label: 'Andalan', saran: 'Jaga stok dan iklan; ini mesin penjualan.' };
  if (naik && !besar) return { kunci: 'tumbuh', label: 'Sedang tumbuh', saran: 'Tambah dorongan: iklan, bundling, voucher.' };
  if (!naik && besar) return { kunci: 'waspada', label: 'Andalan melemah', saran: 'Cek harga pesaing, ulasan, dan stok.' };
  return { kunci: 'tinjau', label: 'Perlu ditinjau', saran: 'Pertimbangkan promosi habis stok atau hentikan.' };
}
