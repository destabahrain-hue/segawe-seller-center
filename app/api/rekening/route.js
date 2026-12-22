import { NextResponse } from 'next/server';
import { q } from '@/lib/db';
import { peranSekarang, bolehUang, sesi } from '@/lib/auth';

export const dynamic = 'force-dynamic';

/**
 * Baca nominal yang diketik orang. Membuang huruf lalu memaksa jadi angka itu
 * berbahaya: "abc" menjadi string kosong dan Number('') = 0, jadi salah ketik
 * tersimpan diam-diam sebagai saldo NOL. Di sini bentuknya diperiksa dulu,
 * dan yang tidak berbentuk angka ditolak.
 *
 * Diterima: 118500000 · 118.500.000 · 118500000,50 · "Rp 118.500.000"
 */
function baca(nilai) {
  let t = String(nilai ?? '').trim().replace(/rp/i, '').replace(/\s/g, '');
  if (!t) return null;
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(t)) t = t.replace(/\./g, '').replace(',', '.');  // format Indonesia
  else t = t.replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(t)) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

/** Rekening bank & pencatatan saldonya — data keuangan, dijaga izin uang. */
export async function POST(req) {
  if (!bolehUang(await peranSekarang())) {
    return NextResponse.json({ ok: false, error: 'Tidak punya akses ke data keuangan' }, { status: 403 });
  }
  const oleh = sesi()?.nama || null;
  const b = await req.json().catch(() => ({}));
  try {
    switch (b.aksi) {
      case 'rekening_simpan': {
        const nama = String(b.nama || '').trim();
        if (!nama) throw new Error('Nama rekening wajib diisi');
        if (b.id) await q(`UPDATE rekening SET nama = $2, bank = $3 WHERE id = $1`, [b.id, nama, b.bank || null]);
        else await q(`INSERT INTO rekening (nama, bank) VALUES ($1,$2)`, [nama, b.bank || null]);
        return NextResponse.json({ ok: true });
      }
      case 'rekening_arsip':
        // Rekening tidak dihapus supaya riwayat saldonya tidak ikut hilang.
        await q(`UPDATE rekening SET aktif = false WHERE id = $1`, [b.id]);
        return NextResponse.json({ ok: true });
      case 'saldo_catat': {
        const saldo = baca(b.saldo);
        if (saldo == null) throw new Error('Nominal saldo tidak valid');
        await q(`INSERT INTO saldo_rekening (rekening_id, saldo, tanggal, catatan, oleh)
                 VALUES ($1,$2,COALESCE($3::date, CURRENT_DATE),$4,$5)`,
          [b.rekening_id, saldo, b.tanggal || null, b.catatan || null, oleh]);
        return NextResponse.json({ ok: true });
      }
      case 'mutasi_catat': {
        const nominal = baca(b.nominal);
        if (nominal == null || nominal <= 0) throw new Error('Nominal tidak valid');
        const arah = b.arah === 'masuk' ? 'masuk' : 'keluar';
        await q(`INSERT INTO mutasi_rekening (rekening_id, arah, nominal, sumber, keterangan, tanggal, oleh)
                 VALUES ($1,$2,$3,'manual',$4,COALESCE($5::date, CURRENT_DATE),$6)`,
          [b.rekening_id, arah, nominal, b.keterangan || null, b.tanggal || null, oleh]);
        return NextResponse.json({ ok: true });
      }
      case 'mutasi_hapus': {
        // Mutasi dari PO hanya boleh hilang lewat "batal lunas" di halaman PO,
        // supaya status pembayaran PO dan saldo bank tidak saling bertentangan.
        const m = await q(`SELECT sumber FROM mutasi_rekening WHERE id = $1`, [b.id]);
        if (m[0]?.sumber === 'po') {
          throw new Error('Mutasi ini berasal dari pembayaran PO. Hapus lewat tombol "Lunas" di halaman Purchase Order.');
        }
        await q(`DELETE FROM mutasi_rekening WHERE id = $1`, [b.id]);
        return NextResponse.json({ ok: true });
      }
      case 'saldo_hapus':
        await q(`DELETE FROM saldo_rekening WHERE id = $1`, [b.id]);
        return NextResponse.json({ ok: true });
      default:
        return NextResponse.json({ ok: false, error: 'Aksi tidak dikenal' }, { status: 400 });
    }
  } catch (e) {
    return NextResponse.json({ ok: false, error: e.message }, { status: 400 });
  }
}
