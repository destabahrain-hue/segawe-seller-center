// app/api/tiktok-ads/callback/route.js
//
// Penampung kembalian otorisasi TikTok. BEBAS sesi (middleware.js), karena
// datang dari TikTok tanpa cookie kita. Jangan menaruh rute lain di bawah
// /api/tiktok-ads/callback/... — semua cabang di bawahnya ikut bebas sesi.
//
// TikTok API for Business (Marketing API) — biaya GMV Max otomatis.
// TikTok mengirim ?auth_code=...&code=...&state=... ; state bertanda tangan
// HMAC (awalan "nscads1.") dan diperiksa di lib/tiktok-ads-murni.
// Redirect URL di aplikasi TikTok: APP_URL + /api/tiktok-ads/callback.
//
// Pengalihan selalu RELATIF (303 + Location /...). Jangan membangun URL dari
// req.url: di belakang proxy Railway nilainya terbaca localhost:8080.

import { ensureSchema } from '@/lib/db';
import { selesaikanOtorisasiAds, kunciAds } from '@/lib/tiktok-ads';
import { stateMarketing, periksaState } from '@/lib/tiktok-ads-murni';
import { halaman, aman } from '@/lib/tiktok-ads-html';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 60;

function alih(lokasi) {
  return new Response(null, { status: 303, headers: { Location: lokasi, 'Cache-Control': 'no-store' } });
}

function gagal(pesan, kembali = '/tiktok') {
  return halaman('Gagal menghubungkan TikTok Ads', `<div class="kotak">
    <h1 class="gagal">Gagal menghubungkan TikTok Ads</h1>
    <p>${aman(pesan)}</p>
    <p style="margin-top:12px"><a href="${aman(kembali)}">Kembali</a> (perlu login), lalu klik Hubungkan lagi.
    Kode dari TikTok hanya berlaku sekali.</p>
  </div>`, 400);
}

export async function GET(req) {
  const p = req.nextUrl.searchParams;
  const state = p.get('state') || '';
  const error = p.get('error');

  // ── 1. Marketing API ──
  if (stateMarketing(state)) {
    if (error) return gagal(`TikTok menolak otorisasi: ${error}${p.get('error_description') ? ` — ${p.get('error_description')}` : ''}`);
    const authCode = p.get('auth_code') || p.get('code');
    if (!authCode) return gagal('TikTok tidak mengirim auth_code.');
    let isiState;
    try { isiState = periksaState(state, kunciAds().secret); } catch (e) { return gagal(e.message); }
    try {
      await ensureSchema();
      const r = await selesaikanOtorisasiAds(authCode, { pengguna: isiState?.u || null });
      const toko = r.toko?.galat ? 'galat' : String(r.toko?.toko ?? 0);
      return alih(`/tiktok?ads=terhubung&akun=${r.akun.length}&toko=${encodeURIComponent(toko)}#tiktok-ads`);
    } catch (e) {
      return gagal(e.message);
    }
  }

  if (error) return gagal(`TikTok menolak otorisasi: ${error}`);
  return halaman('Callback TikTok Ads aktif', `<div class="kotak"><h1 class="ok">Callback TikTok Ads aktif</h1>
    <p>Alamat ini siap menerima otorisasi, tapi permintaan ini tidak membawa state yang dikenali.</p></div>`);
}
