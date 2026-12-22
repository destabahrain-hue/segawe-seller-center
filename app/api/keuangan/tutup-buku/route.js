import { NextResponse } from 'next/server';
import { peranSekarang, bolehUang, bolehKelola, sesi } from '@/lib/auth';
import { ensureSchema, q, log } from '@/lib/db';
import { laporanKeuangan, daftarBulan } from '@/lib/keuangan';
import { potonganBulan, kelengkapan, sidikLaporan } from '@/lib/laporan-bulanan';
import { hariJakarta } from '@/lib/fmt';

export const dynamic = 'force-dynamic';

/**
 * Tutup buku atau buka kembali satu bulan.
 *
 * Tutup: hitung ulang laporan di server, simpan sebagai potret + sidik.
 * Buka: hapus potret, wajib beralasan. Keduanya tercatat di tutup_buku_log
 * dan activity_log. Hanya peran yang boleh melihat uang DAN mengelola.
 */
export async function POST(req) {
  const peran = await peranSekarang();
  if (!bolehUang(peran) || !bolehKelola(peran)) {
    return NextResponse.json({ ok: false, error: 'Tutup buku butuh izin keuangan dan kelola' }, { status: 403 });
  }
  const b = await req.json().catch(() => ({}));
  const periode = daftarBulan(24).find((x) => x.dari === b.bulan);
  if (!periode) return NextResponse.json({ ok: false, error: 'Bulan tidak dikenal' }, { status: 400 });
  await ensureSchema();
  const oleh = sesi()?.nama || null;

  if (b.aksi === 'buka') {
    const alasan = String(b.alasan || '').trim();
    if (alasan.length < 5) {
      return NextResponse.json({ ok: false, error: 'Tulis alasan membuka kembali (minimal 5 huruf)' }, { status: 400 });
    }
    const r = await q('DELETE FROM tutup_buku WHERE bulan = $1 RETURNING bulan', [periode.dari]);
    if (!r.length) return NextResponse.json({ ok: false, error: 'Buku bulan ini belum ditutup' }, { status: 409 });
    await q(`INSERT INTO tutup_buku_log (bulan, aksi, oleh, alasan) VALUES ($1, 'buka', $2, $3)`,
            [periode.dari, oleh, alasan]);
    await log('keuangan', `Buku ${periode.dari.slice(0, 7)} dibuka kembali: ${alasan}`);
    return NextResponse.json({ ok: true });
  }

  if (b.aksi !== 'tutup') return NextResponse.json({ ok: false, error: 'Aksi tidak dikenal' }, { status: 400 });
  // Bulan yang belum berakhir tidak bisa ditutup: pesanannya masih bisa cair.
  if (periode.sampai > hariJakarta()) {
    return NextResponse.json({ ok: false, error: 'Bulan ini belum berakhir. Tutup buku bisa dilakukan mulai tanggal 1 bulan berikutnya.' },
                             { status: 409 });
  }
  const L = await laporanKeuangan({ ...periode, mode: 'bulan' });
  const [pot, leng] = await Promise.all([potonganBulan(periode.dari, periode.sampai),
                                         kelengkapan(periode.dari, periode.sampai, L)]);
  const potret = { L, potongan: { ...pot, perToko: Object.fromEntries(pot.perToko) }, kelengkapan: leng };
  const r = await q(`INSERT INTO tutup_buku (bulan, potret, sidik, skor, ditutup_oleh)
                     VALUES ($1, $2, $3, $4, $5) ON CONFLICT (bulan) DO NOTHING RETURNING bulan`,
                    [periode.dari, JSON.stringify(potret), sidikLaporan(L), leng.skor, oleh]);
  if (!r.length) return NextResponse.json({ ok: false, error: 'Buku bulan ini sudah ditutup' }, { status: 409 });
  await q(`INSERT INTO tutup_buku_log (bulan, aksi, oleh) VALUES ($1, 'tutup', $2)`, [periode.dari, oleh]);
  await log('keuangan', `Buku ${periode.dari.slice(0, 7)} ditutup (skor kelengkapan ${leng.skor})`);
  return NextResponse.json({ ok: true });
}
