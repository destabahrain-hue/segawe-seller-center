import { NextResponse } from 'next/server';
import { izinChat, tokoChat } from '@/lib/chat-izin';
import { pilihanProdukTiktok } from '@/lib/tiktok-chat';
import { pilihanKartu } from '@/lib/chat';

export const dynamic = 'force-dynamic';

/** Produk toko dan pesanan pembeli ini, untuk dipilih sebagai kartu. Tidak memanggil Shopee/TikTok. */
export async function GET(req) {
  const { tolak } = await izinChat();
  if (tolak) return tolak;
  try {
    const sp = new URL(req.url).searchParams;
    const shopId = String(sp.get('shop_id') || '');
    const conv = String(sp.get('conversation_id') || '');
    const toko = await tokoChat(shopId);
    if (!toko) return NextResponse.json({ ok: false, error: 'Toko tidak dikenal' }, { status: 400 });
    if (!/^\d+$/.test(conv)) return NextResponse.json({ ok: false, error: 'conversation_id tidak sah' }, { status: 400 });
    // TikTok: hanya kartu produk (dari produk yang pernah terjual); kartu pesanan belum.
    const h = toko.platform === 'tiktok'
      ? { produk: await pilihanProdukTiktok(shopId, { cari: sp.get('cari') || '' }), pesanan: [] }
      : await pilihanKartu(shopId, conv, { cari: sp.get('cari') || '' });
    return NextResponse.json({
      ok: true,
      produk: h.produk.map((p) => ({ item_id: p.item_id, nama: p.name, sku: p.item_sku, gambar: p.image_url,
                                    harga_min: p.harga_min != null ? Number(p.harga_min) : null,
                                    harga_max: p.harga_max != null ? Number(p.harga_max) : null, stok: p.stok })),
      pesanan: h.pesanan.map((o) => ({ order_sn: o.order_sn, status: o.status, dibuat: o.created_time, isi: o.isi })),
    });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e.message }, { status: 500 });
  }
}
