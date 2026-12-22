import { NextResponse } from 'next/server';
import { izinChat, tokoChat } from '@/lib/chat-izin';
import { lacakPesananTiktok } from '@/lib/tiktok-chat';

export const dynamic = 'force-dynamic';

/**
 * Perjalanan paket satu pesanan TikTok untuk tombol Rincian di Chat. Baca saja.
 * Pesanan Shopee tidak lewat sini: riwayatnya sudah tersimpan dan ikut dirender halaman.
 */
export async function POST(req) {
  const { tolak } = await izinChat();
  if (tolak) return tolak;
  try {
    const b = await req.json().catch(() => ({}));
    const toko = await tokoChat(b.shop_id);
    if (!toko || toko.platform !== 'tiktok') {
      return NextResponse.json({ ok: false, error: 'Toko TikTok tidak dikenal' }, { status: 400 });
    }
    const h = await lacakPesananTiktok(toko.shop_id, String(b.order_id || ''));
    return NextResponse.json({ ok: true, ...h });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e.message }, { status: 400 });
  }
}
