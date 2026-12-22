import { NextResponse } from 'next/server';
import { ensureSchema, log } from '@/lib/db';
import { sesi, peranSekarang, bolehUang } from '@/lib/auth';
import { simpanPemasukan, hapusPemasukan } from '@/lib/pemasukan';

export const dynamic = 'force-dynamic';

/** Catat atau hapus pemasukan di luar marketplace. Dijaga izin uang, sama seperti Beban Operasional. */
export async function POST(req) {
  if (!bolehUang(await peranSekarang())) {
    return NextResponse.json({ ok: false, error: 'Tidak punya akses ke data keuangan' }, { status: 403 });
  }
  await ensureSchema();
  const b = await req.json().catch(() => ({}));
  try {
    if (b.aksi === 'hapus') {
      await hapusPemasukan(b.id);
      await log('pemasukan', `Pemasukan dihapus #${b.id}`);
      return NextResponse.json({ ok: true });
    }
    await simpanPemasukan({ ...b, oleh: sesi()?.nama || null });
    await log('pemasukan', `Pemasukan dicatat: ${b.kategori} ${b.nominal}`);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e.message }, { status: 400 });
  }
}
