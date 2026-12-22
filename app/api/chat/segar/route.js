import { NextResponse } from 'next/server';
import { izinChat } from '@/lib/chat-izin';
import { segarkanSemua, jejakChat } from '@/lib/chat';
import { segarkanSemua as segarkanSemuaTiktok } from '@/lib/tiktok-chat';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * Dipanggil halaman /chat tiap ~45 detik selama tab terlihat. Tiap toko
 * (Shopee dan TikTok) paling banyak ditarik sekali per 60 detik, berapa pun tab yang terbuka.
 */
export async function POST() {
  const { tolak } = await izinChat();
  if (tolak) return tolak;
  // Shopee dulu dengan anggaran yang sama seperti sebelumnya, lalu TikTok dengan anggaran sendiri.
  const h = await segarkanSemua({ budgetMs: 40000, jedaDetik: 60 });
  const t = await segarkanSemuaTiktok({ budgetMs: 10000, jedaDetik: 60 })
    .catch((e) => ({ berubah: 0, galat: [{ shop_id: null, error: e.message }] }));
  const jejak = await jejakChat().catch(() => null);
  return NextResponse.json({ ok: true, berubah: h.berubah + t.berubah, galat: [...h.galat, ...t.galat], jejak });
}
