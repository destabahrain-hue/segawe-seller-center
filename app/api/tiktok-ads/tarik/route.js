// app/api/tiktok-ads/tarik/route.js — tombol "Tarik sekarang" biaya GMV Max.
//   body {hari}: berapa hari ke belakang selain hari ini (bawaan 7).
//   Maks 29 → 30 hari termasuk hari ini, batas rincian harian /gmv_max/report/get/.
import { NextResponse } from 'next/server';
import { ensureSchema } from '@/lib/db';
import { sesi, peranSekarang, bolehUang } from '@/lib/auth';
import { sinkronIklanTiktok } from '@/lib/tiktok-ads';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 120;

export async function POST(req) {
  if (!sesi() || !bolehUang(await peranSekarang())) {
    return NextResponse.json({ ok: false, error: 'Tidak punya akses' }, { status: 403 });
  }
  await ensureSchema();
  const b = await req.json().catch(() => ({}));
  const hari = Math.min(Math.max(Math.floor(Number(b.hari)) || 7, 1), 29);
  try {
    const h = await sinkronIklanTiktok({ hari, sumber: 'layar' });
    return NextResponse.json({ ok: !h.galat.length, ...h });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e.message, belumDiatur: !!e.belumDiatur },
      { status: e.belumDiatur ? 503 : 500 });
  }
}
