import { NextResponse } from 'next/server';
import { pushDiatur, periksaTanda, terimaPush } from '@/lib/shopee-push';

export const dynamic = 'force-dynamic';

/**
 * Callback URL Live Push Shopee. Bebas sesi (middleware BEBAS); yang menjaga
 * adalah tanda tangan Authorization. Tanpa kunci push di env, rute ini menolak
 * semua kiriman supaya tidak ada yang diproses tanpa pemeriksaan.
 */
export async function POST(req) {
  if (!pushDiatur()) {
    return NextResponse.json({ ok: false, error: 'Push Shopee belum diatur' }, { status: 503 });
  }
  const body = await req.text();
  const cek = periksaTanda(req, body);
  if (!cek.sah) {
    console.warn(`[push] tanda tangan tidak cocok: ${cek.bentuk}; body ${body.length} byte`);
    return NextResponse.json({ ok: false, error: 'Tanda tangan tidak sah' }, { status: 401 });
  }
  let isi = null;
  try { isi = JSON.parse(body); } catch { /* verifikasi Console bisa tanpa JSON */ }
  console.log(`[push] diterima (kunci ${cek.varian}): ${isi ? terimaPush(isi) : 'bukan JSON'}`);
  return new NextResponse(null, { status: 200 });
}
