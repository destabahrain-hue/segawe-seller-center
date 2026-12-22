import { NextResponse } from 'next/server';
import { izinChat, tokoChat } from '@/lib/chat-izin';
import { kirimBalasan } from '@/lib/chat';
import { kirimBalasan as kirimBalasanTiktok } from '@/lib/tiktok-chat';
import { sesi } from '@/lib/auth';

export const dynamic = 'force-dynamic';
// Video: Shopee sampai 30 MB lalu menunggu diproses; TikTok sampai 100 MB dalam potongan 20 MB.
export const maxDuration = 300;

/**
 * Kirim satu balasan ke pembeli. TIDAK BISA DITARIK.
 * Pengaman kirim dobel dan status belum pasti ada di kirimBalasan (lib/chat.js,
 * lib/tiktok-chat.js). TikTok: teks, gambar, video, dan kartu produk.
 * Body: multipart dengan kunci, shop_id, conversation_id, lalu satu dari:
 * teks, gambar, video, item_id (kartu produk), order_sn (kartu pesanan).
 */
export async function POST(req) {
  const { tolak } = await izinChat();
  if (tolak) return tolak;
  try {
    const f = await req.formData();
    const shopId = String(f.get('shop_id') || '');
    const toko = await tokoChat(shopId);
    if (!toko) return NextResponse.json({ ok: false, error: 'Toko tidak dikenal' }, { status: 400 });
    const ambilBerkas = async (nama) => {
      const b = f.get(nama);
      return b && typeof b === 'object' && b.size
        ? { bytes: Buffer.from(await b.arrayBuffer()), tipe: b.type, nama: b.name }
        : null;
    };
    const gambar = await ambilBerkas('gambar');
    if (toko.platform === 'tiktok') {
      if (f.get('order_sn')) {
        return NextResponse.json({ ok: false, status: 'gagal', galat: 'Kartu pesanan TikTok belum bisa dikirim dari Segawe' }, { status: 400 });
      }
      const itemTiktok = String(f.get('item_id') || '');
      const h = await kirimBalasanTiktok({
        kunci: String(f.get('kunci') || ''), shopId, conv: String(f.get('conversation_id') || ''),
        teks: String(f.get('teks') || ''), gambar, video: await ambilBerkas('video'),
        kartu: itemTiktok ? { jenis: 'item', itemId: itemTiktok } : null,
        oleh: sesi()?.nama || null,
      });
      return NextResponse.json({ ok: h.status === 'terkirim', ...h });
    }
    const video = await ambilBerkas('video');
    const itemId = String(f.get('item_id') || '');
    const orderSn = String(f.get('order_sn') || '');
    const kartu = itemId ? { jenis: 'item', itemId } : orderSn ? { jenis: 'order', orderSn } : null;
    const h = await kirimBalasan({
      kunci: String(f.get('kunci') || ''), shopId, conv: String(f.get('conversation_id') || ''),
      teks: String(f.get('teks') || ''), gambar, video, kartu, oleh: sesi()?.nama || null,
    });
    return NextResponse.json({ ok: h.status === 'terkirim', ...h });
  } catch (e) {
    return NextResponse.json({ ok: false, status: 'gagal', galat: e.message }, { status: 400 });
  }
}
