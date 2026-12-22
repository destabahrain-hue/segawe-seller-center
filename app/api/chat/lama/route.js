import { NextResponse } from 'next/server';
import { izinChat, tokoChat } from '@/lib/chat-izin';
import { muatPesanLama } from '@/lib/chat';
import { muatPesanLama as muatPesanLamaTiktok } from '@/lib/tiktok-chat';

export const dynamic = 'force-dynamic';

/** Muat satu halaman pesan yang lebih lama. Baca saja. */
export async function POST(req) {
  const { tolak } = await izinChat();
  if (tolak) return tolak;
  try {
    const b = await req.json().catch(() => ({}));
    const toko = await tokoChat(b.shop_id);
    if (!toko) return NextResponse.json({ ok: false, error: 'Toko tidak dikenal' }, { status: 400 });
    const muat = toko.platform === 'tiktok' ? muatPesanLamaTiktok : muatPesanLama;
    const h = await muat(String(b.shop_id), String(b.conversation_id || ''));
    return NextResponse.json({ ok: true, ...h });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e.message }, { status: 400 });
  }
}
