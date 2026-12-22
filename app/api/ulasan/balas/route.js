import { NextResponse } from 'next/server';
import { ensureSchema } from '@/lib/db';
import { balasUlasan } from '@/lib/ulasan';
import { sesi, peranSekarang, bolehRute } from '@/lib/auth';

export const dynamic = 'force-dynamic';

/**
 * Balas satu ulasan pembeli.
 *
 * TIDAK BISA DIBATALKAN: balasan tampil publik di halaman produk, hanya
 * boleh satu per ulasan, dan tidak bisa diubah lewat API. Pengamannya ada
 * di lib/ulasan.js (balasUlasan); rute ini hanya menjaga siapa yang boleh.
 *
 * Middleware cuma memeriksa tiket sesinya sah, tidak memeriksa peran —
 * jadi izin halaman Produk diperiksa ulang di sini. Tanpa ini, akun yang
 * tidak diberi akses Produk tetap bisa membalas ulasan lewat alamat ini.
 */
export async function POST(req) {
  try {
    await ensureSchema();
    const peran = await peranSekarang();
    if (!peran || !bolehRute(peran, '/produk')) {
      return NextResponse.json({ ok: false, error: 'Akunmu tidak punya akses ke halaman Produk' },
        { status: 403 });
    }
    const b = await req.json().catch(() => ({}));
    if (!/^\d+$/.test(String(b.shop_id ?? '')) || !/^\d+$/.test(String(b.comment_id ?? ''))) {
      return NextResponse.json({ ok: false, error: 'shop_id dan comment_id wajib diisi' }, { status: 400 });
    }
    const h = await balasUlasan({
      shopId: Number(b.shop_id), commentId: String(b.comment_id), teks: b.teks,
      oleh: sesi()?.nama || null,
    });
    return NextResponse.json(h);
  } catch (e) {
    return NextResponse.json({ ok: false, error: e.message }, { status: 400 });
  }
}
