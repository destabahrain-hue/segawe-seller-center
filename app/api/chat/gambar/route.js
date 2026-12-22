import { NextResponse } from 'next/server';
import { izinChat, tokoChat } from '@/lib/chat-izin';
import { ambilGambar } from '@/lib/tiktok-chat';

export const dynamic = 'force-dynamic';

/**
 * Gambar chat TikTok. Di pasar Indonesia URL gambar pesan hanya bisa
 * dibuka dengan token toko, jadi server yang mengambilnya; token tidak
 * pernah sampai ke browser. ?shop_id=&message_id= (URL dibaca dari
 * pesan tersimpan, bukan dari klien).
 */
export async function GET(req) {
  const { tolak } = await izinChat();
  if (tolak) return tolak;
  const sp = new URL(req.url).searchParams;
  const shopId = String(sp.get('shop_id') || '');
  try {
    const toko = await tokoChat(shopId);
    if (!toko || toko.platform !== 'tiktok') return NextResponse.json({ ok: false, error: 'Toko tidak dikenal' }, { status: 400 });
    const g = await ambilGambar(shopId, String(sp.get('message_id') || ''));
    return new NextResponse(g.bytes, {
      headers: { 'content-type': g.tipe, 'cache-control': 'private, max-age=3600', 'x-content-type-options': 'nosniff' },
    });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e.message }, { status: 404 });
  }
}
