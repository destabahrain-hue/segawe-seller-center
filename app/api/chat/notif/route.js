import { NextResponse } from 'next/server';
import { izinChat } from '@/lib/chat-izin';
import { sesi } from '@/lib/auth';
import { kunciVapid, langgananSah, simpanLangganan, hapusLangganan, terdaftar, notifUji } from '@/lib/chat-notif';

export const dynamic = 'force-dynamic';

/** GET: kunci publik VAPID. POST aksi: daftar | hapus | cek | uji (hanya ke perangkat milik sendiri). */
export async function GET() {
  const { tolak } = await izinChat();
  if (tolak) return tolak;
  const k = await kunciVapid();
  return NextResponse.json({ ok: true, publik: k.publik });
}

export async function POST(req) {
  const { tolak } = await izinChat();
  if (tolak) return tolak;
  const s = sesi();
  let b = {};
  try { b = await req.json(); } catch {}
  try {
    if (b.aksi === 'daftar') {
      if (!langgananSah(b.langganan)) return NextResponse.json({ ok: false, error: 'Data langganan tidak sah' }, { status: 400 });
      await simpanLangganan(b.langganan, s, b.perangkat);
      return NextResponse.json({ ok: true });
    }
    if (b.aksi === 'hapus') {
      await hapusLangganan(b.endpoint, s);
      return NextResponse.json({ ok: true });
    }
    if (b.aksi === 'cek') return NextResponse.json({ ok: true, terdaftar: await terdaftar(b.endpoint, s) });
    if (b.aksi === 'uji') {
      const h = await notifUji(s);
      if (!h.total) return NextResponse.json({ ok: false, error: 'Perangkat ini belum terdaftar' }, { status: 400 });
      return NextResponse.json({ ok: true, ...h });
    }
    return NextResponse.json({ ok: false, error: 'Aksi tidak dikenal' }, { status: 400 });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e.message }, { status: 500 });
  }
}
