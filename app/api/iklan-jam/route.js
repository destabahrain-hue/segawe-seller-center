import { NextResponse } from 'next/server';
import { ensureSchema, q, one } from '@/lib/db';
import { tarikJamSemua, kalimatJam } from '@/lib/iklan-jam';
import { peranSekarang, bolehRute } from '@/lib/auth';

export const dynamic = 'force-dynamic';

/**
 * Tarik performa iklan per jam — berjalan di LATAR, layar memantau.
 *
 * Polanya sama dengan /api/ulasan/tarik: POST hanya MEMULAI lalu langsung
 * menjawab; hasilnya dicatat di jadwal 'iklan-jam_manual' dan dibaca lewat
 * GET. Satu panggilan Shopee per toko per hari dengan jeda 1,5 detik, jadi
 * 14 hari × 8 toko sudah hampir tiga menit — terlalu lama untuk ditunggu
 * dalam satu permintaan.
 *
 * Hanya MEMBACA dari Shopee. Tidak ada iklan yang diubah.
 */
let berjalan = null;

async function catat(teks) {
  await q(`INSERT INTO jadwal (nama, last_run, last_note) VALUES ('iklan-jam_manual', now(), $1)
           ON CONFLICT (nama) DO UPDATE SET last_run = now(), last_note = EXCLUDED.last_note`,
    [String(teks).slice(0, 1000)]).catch(() => {});
}

export async function POST(req) {
  try {
    await ensureSchema();
    const peran = await peranSekarang();
    if (!peran || !bolehRute(peran, '/iklan')) {
      return NextResponse.json({ ok: false, error: 'Akunmu tidak punya akses ke halaman Iklan' },
        { status: 403 });
    }
    if (berjalan) {
      return NextResponse.json({ ok: true, berjalan: true, mulai: berjalan.mulai, sudahJalan: true });
    }
    const { hari = 7 } = await req.json().catch(() => ({}));
    const n = Math.min(Math.max(Number(hari) || 7, 1), 30);
    berjalan = { mulai: new Date() };
    await catat(`BERJALAN — menarik ${n} hari terakhir`);
    tarikJamSemua({ hariKeBelakang: n - 1, budgetMs: 15 * 60 * 1000, paksa: true })
      .then(async (h) => {
        const gagalTotal = !h.tarikan && h.gagal.length;
        await catat(`${gagalTotal ? 'GAGAL' : 'SELESAI'} — ${kalimatJam(h)}`);
      })
      .catch(async (e) => { await catat(`GAGAL — ${e.message}`); })
      .finally(() => { berjalan = null; });
    return NextResponse.json({ ok: true, berjalan: true, mulai: berjalan.mulai });
  } catch (e) {
    berjalan = null;
    return NextResponse.json({ ok: false, error: e.message }, { status: 500 });
  }
}

export async function GET() {
  try {
    await ensureSchema();
    const r = await one(`SELECT last_run, last_note FROM jadwal WHERE nama = 'iklan-jam_manual'`);
    return NextResponse.json({ ok: true, berjalan: !!berjalan, mulai: berjalan?.mulai || null,
      terakhir: r?.last_run || null, catatan: r?.last_note || null });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e.message }, { status: 500 });
  }
}
