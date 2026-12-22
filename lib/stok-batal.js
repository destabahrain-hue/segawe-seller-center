import { q, log } from './db';

/**
 * ── Kembalikan stok pesanan yang BATAL setelah stoknya dipotong ──
 *
 * Stok gudang dipotong saat pesanan tercatat DIKIRIM (Shopee: ship_time
 * terisi — status SHIPPED/selesai atau jejak kurir "dijemput"; TikTok:
 * status IN_TRANSIT/DELIVERED/COMPLETED). Sampai 13 Okt 2026 tidak ada jalan
 * balik: pesanan yang sesudah itu berubah jadi CANCELLED (gagal kirim,
 * dibatalkan di perjalanan, dibatalkan setelah sempat tercatat dikirim)
 * tetap terhitung keluar. Contoh yang dilaporkan Prima: 30 pesanan tensi,
 * 28 terkirim, 2 batal — Gudang mencatat keluar 30.
 *
 * Sekarang potongannya DIHAPUS begitu pesanannya batal, dan pesanan batal
 * tidak akan pernah dipotong lagi. Dihapus, bukan dicatat sebagai "masuk",
 * karena penjualannya memang tidak pernah terjadi — kalau dicatat masuk,
 * Days of Supply tetap membaca 30 terjual.
 *
 * JENDELA 14 HARI: hanya pesanan yang batalnya baru (14 hari terakhir) yang
 * diproses otomatis. Pesanan batal yang lebih tua kemungkinan besar sudah
 * "terkoreksi" lewat stock opname — mengembalikan stoknya sekarang akan
 * membuat saldo kelebihan. Yang tua hanya dilaporkan (lihat diagnosaStokBatal).
 */
const HARI = 14;

/**
 * Selain pesanan batal, ada kelompok kedua: pesanan yang stoknya TERPOTONG
 * TERLALU DINI — masih belum dikirim menurut Shopee (READY_TO_SHIP /
 * PROCESSED, tab Sedang dikemas) tapi ship_time-nya sudah terisi dari jejak
 * kurir. Potongannya juga dihapus; begitu Shopee menyatakan SHIPPED, pesanan
 * itu dipotong lagi dengan benar oleh potongStokTerkirim.
 */
const BELUM_KIRIM_SP = `('UNPAID','READY_TO_SHIP','PROCESSED','RETRY_SHIP')`;
const BELUM_KIRIM_TT = `('UNPAID','ON_HOLD','AWAITING_SHIPMENT','PROCESSING','AWAITING_COLLECTION')`;

export async function kembalikanStokBatal() {
  const sp = await q(`
    WITH batal AS (
      SELECT id, order_sn FROM orders
       WHERE stock_applied = true
         AND ((status = 'CANCELLED'
               AND COALESCE(cancelled_at, updated_at, created_time) >= now() - make_interval(days => $1))
              OR (status IN ${BELUM_KIRIM_SP}
                  AND created_time >= now() - make_interval(days => $1)))
    ), hapus AS (
      DELETE FROM stock_moves sm USING batal b
       WHERE sm.ref_type = 'order' AND sm.ref_id = b.id::text
      RETURNING sm.ref_id, sm.qty
    ), tandai AS (
      UPDATE orders o SET stock_applied = false FROM batal b WHERE o.id = b.id RETURNING o.id
    )
    SELECT b.order_sn, COALESCE((SELECT SUM(h.qty) FROM hapus h WHERE h.ref_id = b.id::text), 0) AS qty
      FROM batal b`, [HARI]);

  const tt = await q(`
    WITH batal AS (
      SELECT order_id FROM tiktok_orders
       WHERE stok_applied = true
         AND ((status = 'CANCELLED'
               AND COALESCE(update_time, create_time) >= now() - make_interval(days => $1))
              OR (status IN ${BELUM_KIRIM_TT}
                  AND create_time >= now() - make_interval(days => $1)))
    ), hapus AS (
      DELETE FROM stock_moves sm USING batal b
       WHERE sm.ref_type = 'tiktok_order' AND sm.ref_id = b.order_id
      RETURNING sm.ref_id, sm.qty
    ), tandai AS (
      UPDATE tiktok_orders t SET stok_applied = false FROM batal b
       WHERE t.order_id = b.order_id RETURNING t.order_id
    )
    SELECT b.order_id AS order_sn, COALESCE((SELECT SUM(h.qty) FROM hapus h WHERE h.ref_id = b.order_id), 0) AS qty
      FROM batal b`, [HARI]).catch(() => []);

  const semua = [...sp, ...tt];
  if (semua.length) {
    const pcs = semua.reduce((a, r) => a + Number(r.qty || 0), 0);
    await log('stok', `Stok dikembalikan untuk ${semua.length} pesanan batal / belum dikirim (${pcs} pcs): `
      + semua.map((r) => r.order_sn).join(', '));
  }
  return { pesanan: semua.length, pcs: semua.reduce((a, r) => a + Number(r.qty || 0), 0) };
}

/**
 * Daftar pesanan batal yang stoknya MASIH terpotong — untuk diperiksa.
 * `lama` = di luar jendela otomatis, tidak disentuh.
 */
export async function diagnosaStokBatal() {
  return q(`
    SELECT 'Shopee' AS marketplace, o.order_sn, s.shop_name AS toko, o.status,
           CASE WHEN o.status = 'CANCELLED' THEN 'batal' ELSE 'terlalu dini' END AS jenis,
           o.ship_time, o.ship_arranged_at, o.packed_at, o.cancelled_at, o.cancel_reason, o.tracking_status,
           (SELECT jsonb_agg(x) FROM (SELECT j->>'waktu' AS waktu, j->>'status' AS status, j->>'catatan' AS catatan
                                       FROM jsonb_array_elements(COALESCE(o.tracking_info,'[]'::jsonb)) j
                                      ORDER BY j->>'waktu' LIMIT 4) x) AS jejak_awal,
           (SELECT SUM(qty) FROM stock_moves sm WHERE sm.ref_type = 'order' AND sm.ref_id = o.id::text) AS pcs,
           COALESCE(o.cancelled_at, o.updated_at, o.created_time) < now() - make_interval(days => $1) AS lama
      FROM orders o LEFT JOIN shops s ON s.shop_id = o.shop_id
     WHERE o.stock_applied = true AND (o.status = 'CANCELLED' OR o.status IN ${BELUM_KIRIM_SP})
    UNION ALL
    SELECT 'TikTok', t.order_id, ts.shop_name, t.status,
           CASE WHEN t.status = 'CANCELLED' THEN 'batal' ELSE 'terlalu dini' END,
           t.collection_time, t.atur_kirim_at, t.packed_at, t.update_time, NULL, NULL, NULL,
           (SELECT SUM(qty) FROM stock_moves sm WHERE sm.ref_type = 'tiktok_order' AND sm.ref_id = t.order_id),
           COALESCE(t.update_time, t.create_time) < now() - make_interval(days => $1)
      FROM tiktok_orders t LEFT JOIN tiktok_shops ts ON ts.shop_id = t.shop_id
     WHERE t.stok_applied = true AND (t.status = 'CANCELLED' OR t.status IN ${BELUM_KIRIM_TT})
     ORDER BY 6 DESC NULLS LAST
     LIMIT 300`, [HARI]);
}
