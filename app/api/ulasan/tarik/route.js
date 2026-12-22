import { NextResponse } from 'next/server';
import { ensureSchema, q, one } from '@/lib/db';
import { sapuUlasan, kalimatHasil } from '@/lib/ulasan';

export const dynamic = 'force-dynamic';

/**
 * Tarik ulasan — berjalan di LATAR, layar memantau.
 *
 * Polanya sama dengan /api/retur/tarik: POST hanya MEMULAI lalu langsung
 * menjawab, hasilnya dicatat di jadwal 'ulasan_manual' dan dibaca lewat
 * GET. Menunggu penarikan selesai di dalam satu permintaan akan diputus
 * proxy Railway begitu lamanya melewati batas.
 *
 * Anggaran waktunya 20 menit. Toko yang sapuannya terpotong perlu disapu
 * per produk, dan itu bisa ratusan panggilan — kalau belum habis, tombol
 * boleh ditekan lagi atau dibiarkan: penjadwal melanjutkannya sendiri.
 */
let berjalan = null;   // { mulai: Date }

async function catat(teks) {
  await q(`INSERT INTO jadwal (nama, last_run, last_note) VALUES ('ulasan_manual', now(), $1)
           ON CONFLICT (nama) DO UPDATE SET last_run = now(), last_note = EXCLUDED.last_note`,
    [String(teks).slice(0, 1000)]).catch(() => {});
}

export async function POST() {
  try {
    await ensureSchema();
    if (berjalan) {
      return NextResponse.json({ ok: true, berjalan: true, mulai: berjalan.mulai, sudahJalan: true });
    }
    berjalan = { mulai: new Date() };
    await catat('BERJALAN — dimulai dari tombol Tarik ulasan');
    sapuUlasan({ budgetMs: 20 * 60 * 1000, paksaToko: true, maksProduk: 5000 })
      .then(async (h) => {
        // Semua toko gagal dan tidak ada satu pun yang tersimpan = gagal,
        // bukan "selesai, 0 ulasan".
        const gagalTotal = !h.tersimpan && !h.toko && !h.produk && h.gagal.length;
        await catat(`${gagalTotal ? 'GAGAL' : 'SELESAI'} — ${kalimatHasil(h)}`);
      })
      .catch(async (e) => { await catat(`GAGAL — ${e.message}`); })
      .finally(() => { berjalan = null; });
    return NextResponse.json({ ok: true, berjalan: true, mulai: berjalan.mulai });
  } catch (e) {
    berjalan = null;
    return NextResponse.json({ ok: false, error: e.message }, { status: 500 });
  }
}

/** Keadaan penarikan terakhir, untuk dipantau layar. */
export async function GET() {
  try {
    await ensureSchema();
    const [r, n] = await Promise.all([
      one(`SELECT last_run, last_note FROM jadwal WHERE nama = 'ulasan_manual'`),
      one(`SELECT COUNT(*)::int AS n FROM ulasan`),
    ]);
    return NextResponse.json({ ok: true, berjalan: !!berjalan, mulai: berjalan?.mulai || null,
      terakhir: r?.last_run || null, catatan: r?.last_note || null, tersimpan: n?.n || 0 });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e.message }, { status: 500 });
  }
}
