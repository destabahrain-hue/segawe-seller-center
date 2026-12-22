// app/api/tiktok-ads/otorisasi/route.js
//
// Tombol "Hubungkan TikTok Ads" (halaman TikTok Shop). Wajib login NSC,
// hanya akun master/pengelola. Mengalihkan (303) ke halaman izin TikTok API
// for Business dengan state bertanda tangan HMAC (TIKTOK_ADS_SECRET).
// Tujuan pengalihan adalah alamat TikTok (absolut); tidak ada URL NSC yang
// dibangun dari req.url.

import { sesi } from '@/lib/auth';
import { urlOtorisasi } from '@/lib/tiktok-ads';
import { halaman, aman } from '@/lib/tiktok-ads-html';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET() {
  const s = sesi();
  if (!s || !(s.master || s.kelola)) {
    return halaman('Tidak diizinkan', `<div class="kotak"><h1 class="gagal">Tidak diizinkan</h1>
      <p>Menghubungkan TikTok Ads hanya untuk akun master atau pengelola.</p>
      <p><a href="/tiktok">Kembali ke halaman TikTok Shop</a></p></div>`, 403);
  }
  try {
    const url = urlOtorisasi({ pengguna: s.nama || String(s.id ?? '') || null });
    return new Response(null, { status: 303, headers: { Location: url, 'Cache-Control': 'no-store' } });
  } catch (e) {
    return halaman('TikTok Ads belum siap', `<div class="kotak"><h1 class="gagal">TikTok Ads belum siap</h1>
      <p>${aman(e.message)}</p>
      <p>Isi <code>TIKTOK_ADS_APP_ID</code> dan <code>TIKTOK_ADS_SECRET</code> di Variables service Railway, tunggu deploy ulang, lalu coba lagi.</p>
      <p><a href="/tiktok">Kembali ke halaman TikTok Shop</a></p></div>`, 503);
  }
}
