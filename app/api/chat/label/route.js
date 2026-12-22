import { NextResponse } from 'next/server';
import { izinChat, tokoChat } from '@/lib/chat-izin';
import { daftarLabel, buatLabel, hapusLabel, pasangLabel } from '@/lib/chat-label';
import { sesi } from '@/lib/auth';
import { log } from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function GET() {
  const { tolak } = await izinChat();
  if (tolak) return tolak;
  return NextResponse.json({ ok: true, label: await daftarLabel() });
}

/**
 * Body JSON, satu dari:
 *   { aksi: 'buat', nama, warna }
 *   { aksi: 'hapus', id }
 *   { aksi: 'pasang', shop_id, conversation_id, label_ids: [] }  (mengganti semua label percakapan itu)
 */
export async function POST(req) {
  const { tolak } = await izinChat();
  if (tolak) return tolak;
  try {
    const b = await req.json().catch(() => ({}));
    if (b.aksi === 'buat') return NextResponse.json({ ok: true, label: await buatLabel(b.nama, b.warna) });
    if (b.aksi === 'hapus') {
      const l = await hapusLabel(b.id);
      if (l) await log('chat', `Label chat "${l.nama}" dihapus${sesi()?.nama ? ` oleh ${sesi().nama}` : ''}, dilepas dari ${l.jumlah} percakapan`);
      return NextResponse.json({ ok: true, dilepas: l?.jumlah || 0 });
    }
    if (b.aksi === 'pasang') {
      const toko = await tokoChat(b.shop_id);
      if (!toko) return NextResponse.json({ ok: false, error: 'Toko tidak dikenal' }, { status: 400 });
      const label = await pasangLabel(String(b.shop_id), String(b.conversation_id || ''), b.label_ids, sesi()?.nama || null, toko.platform);
      return NextResponse.json({ ok: true, label });
    }
    return NextResponse.json({ ok: false, error: 'Aksi tidak dikenal' }, { status: 400 });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e.message }, { status: 400 });
  }
}
