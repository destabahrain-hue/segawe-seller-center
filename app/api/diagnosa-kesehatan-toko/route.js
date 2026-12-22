import { EP } from '@/lib/endpoints';
import { jalankanDiagnosa } from '@/lib/diagnosa-baca';

export const dynamic = 'force-dynamic';

/**
 * Kesehatan Toko (AccountHealth), baca saja. Dibuka Prima di production untuk
 * melihat parameter dan bentuk balasan sebelum halaman Kesehatan Toko dibangun.
 * Contoh: /api/diagnosa-kesehatan-toko?ep=get_shop_performance&shop_id=123
 */
const DAFTAR = {
  get_shop_performance: EP.ahShopPerformance,
  get_metric_source_detail: EP.ahMetricSource,
  get_penalty_point_history: EP.ahPenaltyHistory,
  get_punishment_history: EP.ahPunishment,
  get_listings_with_issues: EP.ahListingIssues,
  get_late_orders: EP.ahLateOrders,
};

export async function GET(req) {
  return jalankanDiagnosa(req, { judul: 'Diagnosa Kesehatan Toko (AccountHealth)', daftar: DAFTAR });
}
