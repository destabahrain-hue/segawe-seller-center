// app/api/tiktok/otorisasi/route.js
//
// Tombol "Otorisasi ulang toko TikTok" (halaman Toko Terhubung › TikTok Shop).
// Wajib login NSC, hanya akun master/pengelola. Mengalihkan (303) ke tautan
// otorisasi resmi TikTok Shop; setelah penjual menyetujui, TikTok kembali ke
// /api/tiktok/callback yang menukar code dan memperbarui token toko.
// Tujuan pengalihan adalah alamat TikTok (absolut); tidak ada URL NSC yang
// dibangun dari req.url.

import { sesi } from '@/lib/auth';
import { tautanOtorisasi } from '@/lib/tiktok-otorisasi';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

function teks(isi, status) {
  return new Response(isi, { status, headers: { 'content-type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
}

export async function GET() {
  const s = sesi();
  if (!s || !(s.master || s.kelola)) {
    return teks('Otorisasi toko TikTok hanya untuk akun master atau pengelola.', 403);
  }
  try {
    return new Response(null, { status: 303, headers: { Location: tautanOtorisasi(), 'Cache-Control': 'no-store' } });
  } catch (e) {
    return teks(e.message, 500);
  }
}
