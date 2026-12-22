import { NextResponse } from 'next/server';
import { ensureSchema } from '@/lib/db';
import { peranSekarang, bolehRute } from '@/lib/auth';
import { daftarNotifikasi } from '@/lib/notifikasi';

export const dynamic = 'force-dynamic';

/** Baca saja: jumlah hal yang perlu dilihat, sesuai halaman yang boleh dibuka peran ini. */
export async function GET() {
  const peran = await peranSekarang();
  if (!peran) return NextResponse.json({ ok: false, error: 'Belum masuk' }, { status: 401 });
  await ensureSchema();
  const isi = await daftarNotifikasi((rute) => bolehRute(peran, rute));
  return NextResponse.json({ ok: true, isi });
}
