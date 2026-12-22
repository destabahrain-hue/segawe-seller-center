// app/api/tiktok-ads/peta/route.js — pemetaan akun iklan / toko GMV Max → toko NSC.
//   POST {aksi:'segarkan'}                                   muat ulang daftar toko GMV Max
//   POST {aksi:'simpan', advertiser_id, store_id, shop_id}   pilih toko NSC ('' = lepaskan)
import { NextResponse } from 'next/server';
import { ensureSchema } from '@/lib/db';
import { sesi } from '@/lib/auth';
import { segarkanTokoGmvMax, simpanPeta } from '@/lib/tiktok-ads';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 60;

export async function POST(req) {
  const s = sesi();
  if (!s || !(s.master || s.kelola)) {
    return NextResponse.json({ ok: false, error: 'Hanya akun master atau pengelola' }, { status: 403 });
  }
  await ensureSchema();
  const b = await req.json().catch(() => ({}));
  try {
    if (b.aksi === 'segarkan') {
      const r = await segarkanTokoGmvMax();
      return NextResponse.json({ ok: !r.galat.length, ...r });
    }
    if (b.aksi === 'simpan') {
      if (!b.advertiser_id || !b.store_id) {
        return NextResponse.json({ ok: false, error: 'advertiser_id dan store_id wajib' }, { status: 400 });
      }
      await simpanPeta(b.advertiser_id, b.store_id, b.shop_id || null);
      return NextResponse.json({ ok: true });
    }
    return NextResponse.json({ ok: false, error: 'aksi tidak dikenal' }, { status: 400 });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e.message }, { status: e.belumDiatur ? 503 : 500 });
  }
}
