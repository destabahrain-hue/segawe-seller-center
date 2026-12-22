import { NextResponse } from 'next/server';
import { peranSekarang, bolehUang } from '@/lib/auth';
import { tarikSaldo, contohTransaksi } from '@/lib/saldo';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/** Tarik Saldo Penjual dari Shopee sekarang juga (di luar penjadwal). */
export async function POST(req) {
  if (!bolehUang(await peranSekarang())) {
    return NextResponse.json({ ok: false, error: 'Tidak punya akses ke data keuangan' }, { status: 403 });
  }
  const b = await req.json().catch(() => ({}));
  try {
    if (b.aksi === 'contoh') {
      // Penelusuran sekali pakai: melihat bentuk asli balasan Shopee kalau
      // kolom saldonya tidak dikenali.
      return NextResponse.json({ ok: true, contoh: await contohTransaksi(b.shop_id) });
    }
    return NextResponse.json({ ok: true, ...(await tarikSaldo({ shopId: b.shop_id || null })) });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e.message }, { status: 500 });
  }
}
