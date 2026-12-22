import { NextResponse } from 'next/server';
import { webhookSah } from '@/lib/tiktok-chat-murni';
import { terimaWebhook } from '@/lib/tiktok-chat';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

/**
 * Callback URL webhook TikTok Shop (Partner Center › Manage Webhook).
 * Bebas sesi (BEBAS di middleware.js); yang menjaga adalah tanda tangan:
 * header Authorization = hex HMAC-SHA256(app_key + badan mentah, app_secret).
 *
 * Event yang ditangani: NEW_MESSAGE (type 14) dan NEW_CONVERSATION (type 13).
 * Event lain dijawab 200 dan diabaikan, supaya TikTok tidak mengirim ulang.
 * Tanpa webhook, sinkron berkala (lib/penjadwal.js) tetap menarik chat.
 */
export async function POST(req) {
  const appKey = process.env.TIKTOK_APP_KEY || '';
  const appSecret = process.env.TIKTOK_APP_SECRET || '';
  if (!appKey || !appSecret) {
    return NextResponse.json({ ok: false, error: 'Webhook TikTok belum diatur' }, { status: 503 });
  }
  const badan = await req.text();
  if (!webhookSah({ appKey, appSecret, badanMentah: badan, authorization: req.headers.get('authorization') })) {
    console.warn(`[tiktok-webhook] tanda tangan tidak sah; body ${badan.length} byte`);
    return NextResponse.json({ ok: false, error: 'Tanda tangan tidak sah' }, { status: 401 });
  }
  let isi = null;
  try { isi = JSON.parse(badan); } catch { /* bukan JSON: dijawab 200, tidak diproses */ }
  if (!isi) return new NextResponse(null, { status: 200 });
  try {
    const h = await terimaWebhook(isi);
    console.log(`[tiktok-webhook] type ${isi.type} toko ${isi.shop_id}: ${h}`);
  } catch (e) {
    // Dijawab 200 juga: sinkron berkala akan menyusul, dan kiriman ulang tidak akan memperbaiki galat izin.
    console.error(`[tiktok-webhook] type ${isi.type} toko ${isi.shop_id} gagal: ${e.message}`);
  }
  return new NextResponse(null, { status: 200 });
}
