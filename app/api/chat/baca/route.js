import { NextResponse } from 'next/server';
import { izinChat, tokoChat } from '@/lib/chat-izin';
import { tandaiDibaca } from '@/lib/chat';
import { tandaiDibaca as tandaiDibacaTiktok } from '@/lib/tiktok-chat';

export const dynamic = 'force-dynamic';

/** Tandai percakapan sudah dibaca di Shopee atau TikTok saat CS membukanya. */
export async function POST(req) {
  const { tolak } = await izinChat();
  if (tolak) return tolak;
  try {
    const b = await req.json().catch(() => ({}));
    const toko = await tokoChat(b.shop_id);
    if (!toko) return NextResponse.json({ ok: false, error: 'Toko tidak dikenal' }, { status: 400 });
    const tandai = toko.platform === 'tiktok' ? tandaiDibacaTiktok : tandaiDibaca;
    const h = await tandai(String(b.shop_id), String(b.conversation_id || ''));
    return NextResponse.json({ ok: true, ...h });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e.message, kode: e.shopeeCode || e.kode || null }, { status: 400 });
  }
}
