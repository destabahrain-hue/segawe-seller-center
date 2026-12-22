import { NextResponse } from 'next/server';
import { ensureSchema } from '@/lib/db';
import { diagnosaStokBatal, kembalikanStokBatal } from '@/lib/stok-batal';

export const dynamic = 'force-dynamic';

/**
 * Pesanan BATAL yang stok gudangnya masih terpotong.
 *   GET            → daftar (status, kapan tercatat dikirim, kapan batal, pcs)
 *   GET ?jalan=1   → jalankan pengembalian sekarang (jendela 14 hari), lalu daftar ulang
 * Baris `lama: true` di luar jendela otomatis dan TIDAK disentuh — kemungkinan
 * sudah terkoreksi lewat stock opname.
 */
export async function GET(req) {
  try {
    await ensureSchema();
    const u = new URL(req.url);
    const hasil = u.searchParams.get('jalan') === '1' ? await kembalikanStokBatal() : null;
    const daftar = await diagnosaStokBatal();
    return NextResponse.json({
      ok: true, dijalankan: hasil,
      ringkas: {
        baru: daftar.filter((x) => !x.lama).length,
        lama: daftar.filter((x) => x.lama).length,
        pcs_lama: daftar.filter((x) => x.lama).reduce((a, x) => a + Number(x.pcs || 0), 0),
      },
      daftar,
    });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e.message }, { status: 500 });
  }
}
