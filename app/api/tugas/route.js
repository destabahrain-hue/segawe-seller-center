import { NextResponse } from 'next/server';
import { ensureSchema, q, log } from '@/lib/db';
import { sesi, peranSekarang, bolehRute } from '@/lib/auth';

export const dynamic = 'force-dynamic';

const STATUS = ['belum', 'berjalan', 'terhambat'];

/**
 * Buat tugas dari temuan, ubah PIC/tenggat/status/target, atau tandai selesai.
 * Tidak menyentuh marketplace; hanya daftar kerja tim di NSC.
 */
export async function POST(req) {
  const peran = await peranSekarang();
  const b = await req.json().catch(() => ({}));
  const mengubah = b.selesai || b.aksi === 'ubah';
  // Tugas lahir dari temuan Insight, jadi membuatnya mengikuti izin halaman itu;
  // mengubah dan menyelesaikan juga boleh dari halaman Tugas Tim.
  if (!bolehRute(peran, '/insight') && !(mengubah && bolehRute(peran, '/tugas'))) {
    return NextResponse.json({ ok: false, error: 'Tidak punya akses ke halaman Insight' }, { status: 403 });
  }
  await ensureSchema();
  const oleh = sesi()?.nama || null;

  if (b.aksi === 'ubah') {
    const id = Number(b.id);
    if (!id) return NextResponse.json({ ok: false, error: 'id tugas kosong' }, { status: 400 });
    const status = STATUS.includes(b.status) ? b.status : 'belum';
    const tenggat = /^\d{4}-\d{2}-\d{2}$/.test(String(b.tenggat || '')) ? b.tenggat : null;
    const r = await q(`UPDATE tugas SET pic = $2, tenggat = $3, status = $4, target = $5
                        WHERE id = $1 AND selesai_at IS NULL RETURNING judul`,
                      [id, String(b.pic || '').trim().slice(0, 80) || null, tenggat, status,
                       String(b.target || '').trim().slice(0, 200) || null]);
    if (r[0]) await log('tugas', `Tugas diubah: ${r[0].judul} (${status})`);
    return NextResponse.json({ ok: true });
  }

  if (b.selesai) {
    const id = Number(b.id);
    if (!id) return NextResponse.json({ ok: false, error: 'id tugas kosong' }, { status: 400 });
    const r = await q(`UPDATE tugas SET selesai_at = now(), selesai_oleh = $2
                        WHERE id = $1 AND selesai_at IS NULL RETURNING judul`, [id, oleh]);
    if (r[0]) await log('tugas', `Tugas selesai: ${r[0].judul}`);
    return NextResponse.json({ ok: true });
  }

  const judul = String(b.judul || '').trim().slice(0, 200);
  if (!judul) return NextResponse.json({ ok: false, error: 'Judul tugas kosong' }, { status: 400 });
  const kunci = b.kunci ? String(b.kunci).slice(0, 200) : null;
  const r = await q(`INSERT INTO tugas (judul, isi, sumber, kunci, dibuat_oleh)
                     VALUES ($1, $2, $3, $4, $5)
                     ON CONFLICT (kunci) WHERE selesai_at IS NULL DO NOTHING
                     RETURNING id`,
                    [judul, String(b.isi || '').slice(0, 1000) || null,
                     String(b.sumber || 'insight').slice(0, 40), kunci, oleh]);
  if (r[0]) await log('tugas', `Tugas dibuat: ${judul}`);
  return NextResponse.json({ ok: true, id: r[0]?.id || null, sudahAda: !r[0] });
}
