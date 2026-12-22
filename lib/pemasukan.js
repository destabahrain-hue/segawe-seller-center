import { q } from './db';

/** Pemasukan di luar marketplace, diketik tangan. Dipakai Arus Kas dan Laporan Bulanan. */
export const KATEGORI_PEMASUKAN = ['Penjualan offline', 'Pendapatan lain', 'Penjualan aset', 'Pinjaman / modal masuk'];

/** Aktivitas arus kas metode langsung untuk tiap kategori. */
export const AKTIVITAS_PEMASUKAN = {
  'Penjualan offline': 'operasional', 'Pendapatan lain': 'operasional',
  'Penjualan aset': 'investasi', 'Pinjaman / modal masuk': 'pendanaan',
};

export async function pemasukanRentang(dari, sampai) {
  return q(`SELECT id, to_char(tanggal, 'YYYY-MM-DD') AS tanggal, kategori, nominal::float AS nominal, sumber, catatan, oleh
              FROM pemasukan WHERE tanggal >= $1::date AND tanggal < $2::date
             ORDER BY tanggal DESC, id DESC`, [dari, sampai]);
}

export async function simpanPemasukan({ tanggal, kategori, nominal, sumber, catatan, oleh }) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(tanggal || ''))) throw new Error('Tanggal tidak sah');
  if (!KATEGORI_PEMASUKAN.includes(kategori)) throw new Error('Kategori tidak dikenal');
  const n = Number(nominal);
  if (!(n > 0)) throw new Error('Nominal harus lebih dari 0');
  await q(`INSERT INTO pemasukan (tanggal, kategori, nominal, sumber, catatan, oleh) VALUES ($1, $2, $3, $4, $5, $6)`,
          [tanggal, kategori, n, String(sumber || '').trim().slice(0, 120) || null,
           String(catatan || '').trim().slice(0, 300) || null, oleh || null]);
}

export async function hapusPemasukan(id) {
  await q(`DELETE FROM pemasukan WHERE id = $1`, [Number(id)]);
}
