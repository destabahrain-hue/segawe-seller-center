import { NextResponse } from 'next/server';
import { ensureSchema, one } from '@/lib/db';
import { sesi } from '@/lib/auth';
import { diagnosaChat, tiktokSiap } from '@/lib/tiktok-chat';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * Pembukti chat TikTok: memanggil Get Conversations (5 percakapan) dan Get
 * Conversation Messages (percakapan pertama) lalu memulangkan balasan mentah
 * TikTok. Token dan shop_cipher tidak ikut dipulangkan. Hanya baca: tidak
 * menandai dibaca, tidak mengirim pesan, tidak menyimpan apa pun.
 *
 * Wajib login, master atau pengelola. ?shop_id= (bawaan: toko TikTok aktif pertama).
 */

export async function GET(req) {
  const s = sesi();
  if (!s) return NextResponse.json({ ok: false, error: 'Belum masuk' }, { status: 401 });
  if (!(s.master || s.kelola)) return NextResponse.json({ ok: false, error: 'Khusus akun master atau pengelola' }, { status: 403 });
  await ensureSchema();
  if (!tiktokSiap()) return NextResponse.json({ ok: false, error: 'TIKTOK_APP_KEY / TIKTOK_APP_SECRET belum diisi' }, { status: 503 });

  const minta = new URL(req.url).searchParams.get('shop_id');
  const toko = minta && /^\d+$/.test(minta)
    ? await one(`SELECT shop_id, shop_name, status, connected_at FROM tiktok_shops WHERE shop_id = $1`, [minta])
    : await one(`SELECT shop_id, shop_name, status, connected_at FROM tiktok_shops
                  ORDER BY (COALESCE(status, 'active') = 'active') DESC, shop_name LIMIT 1`);
  if (!toko) return NextResponse.json({ ok: false, error: 'Toko TikTok tidak ditemukan' }, { status: 404 });

  const hasil = await diagnosaChat(toko.shop_id);
  return NextResponse.json({
    ok: !hasil.percakapan?.galat,
    toko: { shop_id: toko.shop_id, nama: toko.shop_name, status: toko.status, terhubung: toko.connected_at },
    catatan: 'Balasan mentah TikTok (tanpa token). Galat 105005 = token belum membawa scope Customer Service: '
           + 'otorisasi ulang toko TikTok di Toko Terhubung.',
    ...hasil,
  });
}
