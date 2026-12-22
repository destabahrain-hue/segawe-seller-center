/**
 * Tema ulasan untuk alat kesehatan, dicocokkan dengan kata kunci (tanpa AI).
 * Daftar kata boleh diubah; huruf kecil, dicari sebagai potongan kata.
 */
export const TEMA_ULASAN = [
  { kunci: 'asli', nama: 'Keaslian dan izin edar', tim: 'Produk / legal',
    kata: ['asli', 'original', 'ori ', 'palsu', 'kw', 'izin edar', 'akl', 'akd', 'bpom', 'kemenkes', 'segel'] },
  { kunci: 'akurasi', nama: 'Akurasi alat', tim: 'Produk / QC',
    kata: ['akurat', 'tidak akurat', 'gak akurat', 'ga akurat', 'hasil beda', 'selisih', 'beda jauh', 'error', 'eror', 'kalibrasi', 'tepat', 'presisi'] },
  { kunci: 'cara', nama: 'Cara pakai', tim: 'CS / konten',
    kata: ['cara pakai', 'cara pake', 'manual', 'petunjuk', 'buku panduan', 'bingung', 'mudah digunakan', 'gampang dipakai', 'susah dipakai'] },
  { kunci: 'kemasan', nama: 'Kemasan rusak', tim: 'Gudang',
    kata: ['penyok', 'pecah', 'rusak', 'sobek', 'bubble', 'packing', 'kemasan', 'dus', 'kardus', 'aman sampai', 'rapi'] },
  { kunci: 'sesuai', nama: 'Barang tidak sesuai', tim: 'Gudang / listing',
    kata: ['tidak sesuai', 'gak sesuai', 'ga sesuai', 'salah kirim', 'beda warna', 'beda dengan foto', 'kurang lengkap', 'tidak lengkap', 'sesuai pesanan', 'sesuai deskripsi'] },
  { kunci: 'kirim', nama: 'Pengiriman', tim: 'Gudang / kurir',
    kata: ['pengiriman', 'kirim', 'lama sampai', 'telat', 'lambat', 'cepat sampai', 'kurir', 'ekspedisi', 'cepat'] },
  { kunci: 'baterai', nama: 'Baterai atau strip', tim: 'Produk / gudang',
    kata: ['baterai', 'batre', 'batere', 'strip', 'lancet', 'jarum', 'refill', 'habis', 'kadaluarsa', 'expired', 'ed '] },
];

/** Tema yang cocok dengan satu komentar. */
export function temaKomentar(teks) {
  const t = ` ${String(teks || '').toLowerCase()} `;
  return TEMA_ULASAN.filter((x) => x.kata.some((k) => t.includes(k))).map((x) => x.kunci);
}

/** Balasan yang hanya mengarahkan ke chat, tanpa tindakan. */
const POLA_GENERIK = /(silakan|silahkan|mohon)\s+(chat|hubungi|menghubungi)|via chat|melalui chat/i;
const POLA_TINDAKAN = /(kirim ulang|ganti|tukar|refund|pengembalian|kami cek|sudah kami|akan kami|resi|garansi|kalibrasi|langkah)/i;
export function balasanGenerik(teks) {
  const s = String(teks || '');
  return POLA_GENERIK.test(s) && !POLA_TINDAKAN.test(s);
}
