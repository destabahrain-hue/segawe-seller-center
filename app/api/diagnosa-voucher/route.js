import { EP } from '@/lib/endpoints';
import { jalankanDiagnosa } from '@/lib/diagnosa-baca';

export const dynamic = 'force-dynamic';

/**
 * Voucher Shopee, baca saja: hanya get_voucher_list dan get_voucher.
 * add/update/end/delete_voucher tidak bisa dipanggil dari sini.
 * Contoh: /api/diagnosa-voucher?ep=get_voucher_list&shop_id=123
 */
const DAFTAR = {
  get_voucher_list: EP.voucherList,
  get_voucher: EP.voucherGet,
};

export async function GET(req) {
  return jalankanDiagnosa(req, { judul: 'Diagnosa Voucher Shopee (baca saja)', daftar: DAFTAR });
}
