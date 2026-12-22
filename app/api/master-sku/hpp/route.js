import { NextResponse } from 'next/server';
import * as XLSX from 'xlsx';
import { ensureSchema, q, log } from '@/lib/db';
import { sesi, peranSekarang, bolehUang, bolehRute } from '@/lib/auth';
import { buatXlsx } from '@/lib/xlsx';
import { hariJakarta } from '@/lib/fmt';

export const dynamic = 'force-dynamic';

const KOLOM = ['Kode', 'Nama', 'Jenis', 'HPP sekarang', 'Berlaku sejak', 'HPP baru', 'Berlaku mulai'];

async function boleh() {
  const p = await peranSekarang();
  return bolehUang(p) && bolehRute(p, '/master-sku');
}

/** Ekspor HPP semua Master SKU tunggal; kolom "HPP baru" dikosongkan untuk diisi lalu diimpor balik. */
export async function GET() {
  if (!(await boleh())) return NextResponse.json({ ok: false, error: 'Tidak punya akses ke HPP' }, { status: 403 });
  await ensureSchema();
  const rows = await q(`
    SELECT ms.code, ms.name, ms.kind, h.hpp::float AS hpp, h.effective_from::text AS berlaku
      FROM master_sku ms
      LEFT JOIN LATERAL (SELECT hpp, effective_from FROM master_sku_hpp WHERE master_sku_id = ms.id
                          ORDER BY effective_from DESC LIMIT 1) h ON TRUE
     ORDER BY ms.kind DESC, ms.code`);
  const buf = buatXlsx({
    nama: 'HPP', header: KOLOM,
    rows: rows.map((r) => [r.code, r.name, r.kind === 'paket' ? 'paket (dari komponen)' : 'tunggal',
                           r.hpp === null ? '' : { v: r.hpp, s: 3 }, r.berlaku || '', '', '']),
  });
  return new Response(buf, { headers: {
    'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'Content-Disposition': `attachment; filename="hpp-master-sku-${hariJakarta()}.xlsx"`,
  } });
}

/**
 * Impor HPP dari berkas ekspor di atas. mode=periksa hanya membaca dan
 * melaporkan perubahan; mode=simpan menulis riwayat HPP baru (yang lama tetap ada).
 */
export async function POST(req) {
  if (!(await boleh())) return NextResponse.json({ ok: false, error: 'Tidak punya akses ke HPP' }, { status: 403 });
  await ensureSchema();
  const form = await req.formData();
  const f = form.get('file');
  const mode = form.get('mode') === 'simpan' ? 'simpan' : 'periksa';
  if (!f || !f.arrayBuffer) return NextResponse.json({ ok: false, error: 'Berkas belum dipilih' }, { status: 400 });

  let baris;
  try {
    const wb = XLSX.read(Buffer.from(await f.arrayBuffer()), { type: 'buffer' });
    baris = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '' });
  } catch {
    return NextResponse.json({ ok: false, error: 'Berkas tidak terbaca sebagai Excel atau CSV' }, { status: 400 });
  }
  const ambil = (r, nama) => r[Object.keys(r).find((k) => k.trim().toLowerCase() === nama.toLowerCase())];
  const master = new Map((await q(`
    SELECT ms.id, ms.code, ms.kind, h.hpp::float AS hpp
      FROM master_sku ms
      LEFT JOIN LATERAL (SELECT hpp FROM master_sku_hpp WHERE master_sku_id = ms.id
                          ORDER BY effective_from DESC LIMIT 1) h ON TRUE`)).map((m) => [String(m.code).trim(), m]));

  const hariIni = hariJakarta();
  const ubah = [], lewati = [];
  for (const r of baris) {
    const kode = String(ambil(r, 'Kode') ?? '').trim();
    const mentah = ambil(r, 'HPP baru');
    if (!kode || mentah === '' || mentah === undefined) continue;
    // Sel angka Excel dipakai apa adanya; teks ditulis gaya Indonesia (titik ribuan, koma desimal).
    const hpp = typeof mentah === 'number' ? mentah : Number(String(mentah).replace(/[^\d.,-]/g, '').replace(/\./g, '').replace(',', '.'));
    const tgl = String(ambil(r, 'Berlaku mulai') || '').trim() || hariIni;
    const m = master.get(kode);
    if (!m) { lewati.push({ kode, sebab: 'kode tidak ada di Master SKU' }); continue; }
    if (m.kind === 'paket') { lewati.push({ kode, sebab: 'SKU paket: HPP dihitung dari komponen' }); continue; }
    if (!(hpp > 0)) { lewati.push({ kode, sebab: 'HPP baru bukan angka positif' }); continue; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(tgl)) { lewati.push({ kode, sebab: 'Berlaku mulai harus YYYY-MM-DD' }); continue; }
    if (m.hpp === hpp) { lewati.push({ kode, sebab: 'sama dengan HPP sekarang' }); continue; }
    ubah.push({ id: m.id, kode, lama: m.hpp, baru: hpp, berlaku: tgl });
  }

  if (mode === 'simpan') {
    const oleh = sesi()?.nama || null;
    for (const u of ubah) {
      await q(`INSERT INTO master_sku_hpp (master_sku_id, hpp, effective_from, dicatat_oleh, note)
               VALUES ($1, $2, $3, $4, 'impor Excel')
               ON CONFLICT (master_sku_id, effective_from) DO UPDATE SET hpp = EXCLUDED.hpp, dicatat_oleh = EXCLUDED.dicatat_oleh`,
              [u.id, u.baru, u.berlaku, oleh]);
    }
    await log('hpp', `Impor HPP: ${ubah.length} SKU diubah, ${lewati.length} dilewati`, {
      detail: { ubah: ubah.map(({ kode, lama, baru, berlaku }) => ({ kode, lama, baru, berlaku })) } });
  }
  return NextResponse.json({ ok: true, mode, ubah, lewati });
}
