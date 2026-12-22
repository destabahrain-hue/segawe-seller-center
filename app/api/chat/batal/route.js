import { NextResponse } from 'next/server';
import { one } from '@/lib/db';
import { izinChat, tokoSah } from '@/lib/chat-izin';
import { tanggapiBatal } from '@/lib/batal';
import { sesi, bolehRute } from '@/lib/auth';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

/**
 * Tanggapi pengajuan pembatalan pembeli dari panel "Pesanan pembeli" di Chat.
 * Body JSON: { shop_id, order_sn, keputusan: 'ACCEPT' | 'REJECT' }.
 *
 * Memakai alur yang sama dengan halaman Pesanan (lib/batal.js →
 * v2.order.handle_buyer_cancellation): status IN_CANCEL diperiksa dari
 * database tepat sebelum kirim, satu pesanan per permintaan, keputusan
 * dicatat di Riwayat sistem. Hanya akun yang boleh membuka Chat DAN
 * halaman Pesanan yang boleh menanggapi.
 */
export async function POST(req) {
  const { tolak, peran } = await izinChat();
  if (tolak) return tolak;
  if (!bolehRute(peran, '/pesanan')) {
    return NextResponse.json({ ok: false, error: 'Akunmu tidak punya akses halaman Pesanan, jadi tidak boleh menanggapi pembatalan' }, { status: 403 });
  }
  try {
    const b = await req.json().catch(() => ({}));
    const keputusan = String(b.keputusan || '').toUpperCase();
    if (!['ACCEPT', 'REJECT'].includes(keputusan)) {
      return NextResponse.json({ ok: false, error: 'Keputusan harus ACCEPT atau REJECT' }, { status: 400 });
    }
    const toko = await tokoSah(b.shop_id);
    if (!toko) return NextResponse.json({ ok: false, error: 'Toko Shopee tidak dikenal' }, { status: 400 });
    const sn = String(b.order_sn || '');
    if (!/^[A-Z0-9]{6,32}$/i.test(sn)) return NextResponse.json({ ok: false, error: 'Nomor pesanan tidak sah' }, { status: 400 });
    const o = await one('SELECT id FROM orders WHERE shop_id = $1 AND order_sn = $2', [Number(toko.shop_id), sn]);
    if (!o) return NextResponse.json({ ok: false, error: `Pesanan ${sn} tidak ada di Segawe` }, { status: 404 });
    const hasil = await tanggapiBatal(o.id, keputusan, sesi()?.nama || null);
    return NextResponse.json({ ok: true, ...hasil });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e.message }, { status: 500 });
  }
}
