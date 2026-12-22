import { q } from './db';

/**
 * Data Analisa Retur. Retur Shopee dari tabel returns (sapuan get_return_list:
 * saringan waktunya tidak berfungsi dan page_size harus 50, lihat lib/retur.js),
 * TikTok dari tiktok_returns. Basis tanggal bisa tanggal retur diajukan atau
 * tanggal pesanannya dibuat.
 */
export async function dataRetur({ dari, sampai, basis = 'retur' }) {
  const kolom = basis === 'pesanan' ? 'o.created_time' : 'r.create_time';
  const kolomTt = basis === 'pesanan' ? 't.create_time' : 'r.create_time';
  const [retur, pesanan, gagal, masukStok] = await Promise.all([
    q(`SELECT 'shopee'::text AS mp, r.return_sn AS id, r.shop_id::text AS shop_id, s.shop_name, r.order_sn, r.status,
              r.reason, r.text_reason, r.refund_amount::float AS nilai, r.solution, r.needs_logistics,
              r.arrived_at_wh, r.create_time, r.update_time, o.created_time AS pesanan_dibuat, o.payment_method,
              (SELECT string_agg(DISTINCT x->>'item_name', ' · ') FROM jsonb_array_elements(COALESCE(r.items, '[]'::jsonb)) x) AS produk
         FROM returns r
         LEFT JOIN shops s ON s.shop_id = r.shop_id
         LEFT JOIN orders o ON o.shop_id = r.shop_id AND o.order_sn = r.order_sn
        WHERE ${kolom} >= $1 AND ${kolom} < $2
       UNION ALL
       SELECT 'tiktok', r.return_id, r.shop_id, ts.shop_name, r.order_id, r.return_status,
              r.return_reason, r.return_reason_text, r.refund_amount::float, CASE WHEN r.return_type = 'REFUND' THEN 1 ELSE 0 END,
              r.return_type <> 'REFUND', NULL, r.create_time, r.update_time, t.create_time,
              CASE WHEN t.is_cod THEN 'COD' END,
              (SELECT string_agg(DISTINCT x->>'product_name', ' · ') FROM jsonb_array_elements(COALESCE(r.items, '[]'::jsonb)) x)
         FROM tiktok_returns r
         LEFT JOIN tiktok_shops ts ON ts.shop_id = r.shop_id
         LEFT JOIN tiktok_orders t ON t.order_id = r.order_id
        WHERE ${kolomTt} >= $1 AND ${kolomTt} < $2`, [dari, sampai]),
    q(`SELECT (SELECT COUNT(*) FROM orders WHERE created_time >= $1 AND created_time < $2
                 AND status NOT IN ('CANCELLED','UNPAID'))::int
            + (SELECT COUNT(*) FROM tiktok_orders WHERE create_time >= $1 AND create_time < $2
                 AND status NOT IN ('CANCELLED','UNPAID','ON_HOLD'))::int AS n`, [dari, sampai]),
    // Gagal kirim: paket kembali tanpa pengajuan retur pembeli.
    q(`SELECT COUNT(*)::int AS n,
              COUNT(*) FILTER (WHERE payment_method ILIKE 'cash on delivery%')::int AS cod,
              COALESCE(SUM((SELECT SUM(oi.price * oi.qty) FROM order_items oi WHERE oi.order_id = o.id)), 0)::float AS nilai
         FROM orders o
        WHERE o.created_time >= $1 AND o.created_time < $2
          AND (o.status = 'TO_RETURN' OR o.cancel_reason ILIKE '%failed delivery%')`, [dari, sampai]),
    q(`SELECT COALESCE(SUM(qty), 0)::int AS pcs FROM stock_moves
        WHERE jenis = 'retur' AND moved_at >= $1 AND moved_at < $2`, [dari, sampai]).catch(() => [{ pcs: 0 }]),
  ]);
  return { retur, pesanan: pesanan[0]?.n || 0, gagal: gagal[0], masukStok: masukStok[0]?.pcs || 0 };
}

/** Status yang berarti retur benar-benar terjadi (bukan dibatalkan). */
export const returJadi = (r) => !/cancel/i.test(r.status || '');
