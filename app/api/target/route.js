import { NextResponse } from 'next/server';
import { peranSekarang, bolehUang, sesi } from '@/lib/auth';
import { ensureSchema, q, log } from '@/lib/db';

export const dynamic = 'force-dynamic';

/** Simpan atau hapus target omzet satu bulan. Dijaga bolehUang() karena isinya angka uang. */
export async function POST(req) {
  if (!bolehUang(await peranSekarang())) {
    return NextResponse.json({ ok: false, error: 'Tidak punya akses ke data keuangan' }, { status: 403 });
  }
  const b = await req.json().catch(() => ({}));
  const bulan = String(b.bulan || '');
  if (!/^\d{4}-\d{2}$/.test(bulan)) {
    return NextResponse.json({ ok: false, error: 'Bulan harus berbentuk YYYY-MM' }, { status: 400 });
  }
  await ensureSchema();
  if (b.hapus) {
    await q('DELETE FROM target_gmv WHERE bulan = $1', [`${bulan}-01`]);
    await log('target', `Target omzet ${bulan} dihapus`);
    return NextResponse.json({ ok: true });
  }
  const nilai = Math.round(Number(b.nilai));
  if (!Number.isFinite(nilai) || nilai <= 0) {
    return NextResponse.json({ ok: false, error: 'Target harus angka rupiah lebih dari nol' }, { status: 400 });
  }
  await q(`INSERT INTO target_gmv (bulan, nilai, oleh) VALUES ($1, $2, $3)
           ON CONFLICT (bulan) DO UPDATE SET nilai = EXCLUDED.nilai, oleh = EXCLUDED.oleh, pada = now()`,
          [`${bulan}-01`, nilai, sesi()?.nama || null]);
  await log('target', `Target omzet ${bulan} diisi Rp ${nilai.toLocaleString('id-ID')}`);
  return NextResponse.json({ ok: true });
}
