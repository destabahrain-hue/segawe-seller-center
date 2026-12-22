/**
 * Hitungan murni untuk halaman Analitik, tanpa database, supaya bisa diuji
 * (uji/analitik.test.mjs). Masukannya baris dari barisAnalitik().
 */

const unik = (xs) => new Set(xs).size;

/** Ringkasan satu kumpulan baris. Omzet = baris tidak batal; kotor = semuanya. */
export function jumlah(rows) {
  let omzet = 0, kotor = 0, batalNilai = 0, pcs = 0, hpp = 0, potongan = 0, potonganTaksir = 0, returNilai = 0;
  let barisTanpaHpp = 0, barisSah = 0;
  const pesanan = new Set(), semua = new Set(), batal = new Set(), retur = new Set(), pembeli = new Set();
  for (const r of rows) {
    const k = r.mp + r.oid;
    semua.add(k);
    kotor += r.nilai;
    if (r.batal) { batal.add(k); batalNilai += r.nilai; continue; }
    barisSah += 1;
    pesanan.add(k);
    omzet += r.nilai;
    pcs += r.qty;
    potongan += r.potongan || 0;
    if (r.taksir) potonganTaksir += r.potongan || 0;
    if (r.hpp === null || r.hpp === undefined || r.hpp === 0) barisTanpaHpp += 1;
    else hpp += r.hpp;
    if (r.retur) { retur.add(k); returNilai += r.nilai; }
    if (r.pembeli_id) pembeli.add(r.mp + r.shop_id + r.pembeli_id);
  }
  const nPesanan = pesanan.size;
  const sisa = omzet - potongan - hpp;
  return {
    omzet, kotor, batalNilai, pcs, hpp, potongan, potonganTaksir, returNilai, sisa,
    labaKotor: omzet - hpp,
    pesanan: nPesanan, pesananSemua: semua.size, batal: batal.size, retur: retur.size,
    pembeli: pembeli.size, barisTanpaHpp, barisSah,
    rataPesanan: nPesanan ? omzet / nPesanan : 0,
    pcsPesanan: nPesanan ? pcs / nPesanan : 0,
    hargaPcs: pcs ? omzet / pcs : 0,
    tingkatBatal: semua.size ? (batal.size / semua.size) * 100 : 0,
    tingkatRetur: nPesanan ? (retur.size / nPesanan) * 100 : 0,
    persenPotongan: omzet ? (potongan / omzet) * 100 : 0,
    marginKotor: omzet ? ((omzet - hpp) / omzet) * 100 : 0,
    marginSisa: omzet ? (sisa / omzet) * 100 : 0,
    sisaPesanan: nPesanan ? sisa / nPesanan : 0,
    hppLengkap: barisSah ? 1 - barisTanpaHpp / barisSah : 1,
  };
}

/** Kelompokkan baris menurut kunci; hasilnya Map kunci → baris. */
export function kelompok(rows, kunci) {
  const m = new Map();
  for (const r of rows) {
    const k = kunci(r);
    if (k === null || k === undefined) continue;
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(r);
  }
  return m;
}

/** Ringkasan per kelompok, diurutkan menurut omzet. */
export function ringkasPer(rows, kunci, tambah = () => ({})) {
  return [...kelompok(rows, kunci).entries()]
    .map(([k, rs]) => ({ kunci: k, ...jumlah(rs), ...tambah(rs) }))
    .sort((a, b) => b.omzet - a.omzet);
}

/** Persen perubahan; null kalau pembandingnya nol. */
export function arah(kini, lalu) {
  return lalu ? ((kini - lalu) / Math.abs(lalu)) * 100 : null;
}

/** Semua tanggal YYYY-MM-DD dari `dari` (inklusif) sampai `sampai` (eksklusif), WIB. */
export function daftarTanggal(dari, sampai) {
  const hasil = [];
  const f = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' });
  for (let t = new Date(dari).getTime(); t < new Date(sampai).getTime(); t += 86400e3) hasil.push(f.format(new Date(t)));
  return [...new Set(hasil)];
}

/** Ringkasan per tanggal, termasuk tanggal tanpa penjualan. */
export function perTanggal(rows, dari, sampai) {
  const g = kelompok(rows, (r) => r.tgl);
  return daftarTanggal(dari, sampai).map((d) => ({ tgl: d, ...jumlah(g.get(d) || []) }));
}

/** Pcs dan omzet per jam 0–23 (hanya baris tidak batal). */
export function perJam(rows) {
  const jam = Array.from({ length: 24 }, (_, j) => ({ jam: j, pcs: 0, omzet: 0, pesanan: new Set() }));
  for (const r of rows) {
    if (r.batal) continue;
    jam[r.jam].pcs += r.qty; jam[r.jam].omzet += r.nilai; jam[r.jam].pesanan.add(r.mp + r.oid);
  }
  return jam.map((x) => ({ jam: x.jam, pcs: x.pcs, omzet: x.omzet, pesanan: x.pesanan.size }));
}

/** Tiga jam dengan pcs terbanyak. */
export function jamEmas(jam) {
  return [...jam].sort((a, b) => b.pcs - a.pcs).filter((x) => x.pcs > 0).slice(0, 3).map((x) => x.jam);
}

/** Jendela 3 jam berturut-turut dengan pcs terbanyak (melingkar lewat tengah malam). */
export function jendelaTerbaik(jam, lebar = 3) {
  let terbaik = { mulai: 0, pcs: -1 };
  for (let i = 0; i < 24; i++) {
    let s = 0;
    for (let k = 0; k < lebar; k++) s += jam[(i + k) % 24].pcs;
    if (s > terbaik.pcs) terbaik = { mulai: i, pcs: s };
  }
  return terbaik;
}

/** Sama dengan SEGMEN di lib/waktu.js supaya dua halaman tidak memakai batas berbeda. */
export const SEGMEN = [
  ['Dini hari', 0, 3], ['Pagi awal', 4, 7], ['Jam kerja', 8, 11], ['Makan siang', 12, 13],
  ['Sore', 14, 17], ['Prime time', 18, 21], ['Malam', 22, 23],
];

/** Total dan kepadatan (pcs per jam) tiap segmen waktu. */
export function perSegmen(jam) {
  return SEGMEN.map(([nama, a, b]) => {
    const isi = jam.slice(a, b + 1);
    const pcs = isi.reduce((s, x) => s + x.pcs, 0);
    return { nama, dari: a, sampai: b, pcs, omzet: isi.reduce((s, x) => s + x.omzet, 0), kepadatan: pcs / isi.length };
  });
}

/** Hari dalam seminggu yang adil: total dibagi berapa kali hari itu muncul di rentang. */
export function perHariMinggu(harian) {
  const hasil = Array.from({ length: 7 }, (_, i) => ({ dow: i + 1, muncul: 0, pcs: 0, omzet: 0, masuk: 0, batal: 0 }));
  for (const h of harian) {
    const dow = ((new Date(`${h.tgl}T12:00:00+07:00`).getUTCDay() + 6) % 7) + 1;
    const x = hasil[dow - 1];
    x.muncul += 1; x.pcs += h.pcs; x.omzet += h.omzet; x.masuk += h.pesananSemua; x.batal += h.batal;
  }
  return hasil.map((x) => ({
    ...x, pcsHari: x.muncul ? x.pcs / x.muncul : 0, omzetHari: x.muncul ? x.omzet / x.muncul : 0,
    tingkatBatal: x.masuk ? (x.batal / x.masuk) * 100 : 0,
  }));
}

/** Ritme bulanan: rata-rata pcs per hari menurut minggu ke-1..5 dan awal/tengah/akhir bulan. */
export function ritmeBulanan(harian) {
  const ember = (fn, n) => {
    const e = Array.from({ length: n }, () => ({ hari: 0, pcs: 0, omzet: 0 }));
    for (const h of harian) {
      const i = fn(Number(h.tgl.slice(8, 10)));
      e[i].hari += 1; e[i].pcs += h.pcs; e[i].omzet += h.omzet;
    }
    return e.map((x) => ({ ...x, pcsHari: x.hari ? x.pcs / x.hari : 0, omzetHari: x.hari ? x.omzet / x.hari : 0 }));
  };
  return {
    minggu: ember((d) => Math.min(Math.ceil(d / 7), 5) - 1, 5),
    sepertiga: ember((d) => (d <= 10 ? 0 : d <= 20 ? 1 : 2), 3),
  };
}

/** Kuartil tertimbang: pasangan [nilai, bobot]. */
export function kuartilTertimbang(pasangan) {
  const a = pasangan.filter(([, w]) => w > 0).sort((x, y) => x[0] - y[0]);
  const total = a.reduce((s, [, w]) => s + w, 0);
  if (!total) return null;
  const cari = (p) => {
    let jalan = 0;
    for (const [v, w] of a) { jalan += w; if (jalan >= total * p) return v; }
    return a[a.length - 1][0];
  };
  return { q1: cari(0.25), q2: cari(0.5), q3: cari(0.75) };
}

/** Median biasa. */
export function median(xs) {
  const a = xs.filter((x) => Number.isFinite(x)).sort((p, q) => p - q);
  if (!a.length) return null;
  const t = Math.floor(a.length / 2);
  return a.length % 2 ? a[t] : (a[t - 1] + a[t]) / 2;
}

/** Simpangan relatif (koefisien variasi) dalam persen. */
export function simpanganRelatif(xs) {
  if (!xs.length) return 0;
  const rata = xs.reduce((s, x) => s + x, 0) / xs.length;
  if (!rata) return 0;
  const v = xs.reduce((s, x) => s + (x - rata) ** 2, 0) / xs.length;
  return (Math.sqrt(v) / rata) * 100;
}

/**
 * Huruf A–D dari ambang. `ambang` = [batasA, batasB, batasC]; untuk ukuran
 * yang makin kecil makin baik (tingkat batal), pakai rendahLebihBaik.
 */
export function huruf(nilai, ambang, rendahLebihBaik = false) {
  if (nilai === null || nilai === undefined || !Number.isFinite(nilai)) return null;
  const [a, b, c] = ambang;
  if (rendahLebihBaik) return nilai <= a ? 'A' : nilai <= b ? 'B' : nilai <= c ? 'C' : 'D';
  return nilai >= a ? 'A' : nilai >= b ? 'B' : nilai >= c ? 'C' : 'D';
}
export const NILAI_HURUF = { A: 100, B: 75, C: 50, D: 25 };

/**
 * Indeks kecocokan produk × wilayah: 100 = produk laku sebanding ukuran
 * wilayah. Sel bersampel kecil ditarik ke 100 (penyusutan dengan bobot `k`).
 */
export function indeksKecocokan(pcsSel, pcsProduk, pcsWilayah, pcsTotal, k = 20) {
  if (!pcsProduk || !pcsWilayah || !pcsTotal) return 100;
  const harapan = (pcsProduk * pcsWilayah) / pcsTotal;
  const mentah = harapan ? (pcsSel / harapan) * 100 : 100;
  return (pcsSel * mentah + k * 100) / (pcsSel + k);
}

/** Angka unit bundel dari nama varian ("isi 3", "3 pcs", "x2"); null kalau tidak ada. */
export function unitBundel(nama) {
  const s = String(nama || '').toLowerCase();
  const m = s.match(/(?:isi|paket|bundle|beli)\s*(\d+)|(\d+)\s*(?:pcs|pc|box|botol|strip|buah|unit|set)\b|x\s*(\d+)\b|\b(\d+)\s*x\b/);
  const n = m ? Number(m[1] || m[2] || m[3] || m[4]) : null;
  return n && n > 0 && n < 1000 ? n : null;
}

/** Kelompok alasan batal menurut siapa yang bisa memperbaikinya. */
const KELOMPOK_PERBAIKAN = [
  [/failed delivery|lost in transit|seller did not ship|out of stock|not responsive|rejected/i,
    'Bisa dicegah toko', 'Percepat kirim, cek stok sebelum Pack, pilih kurir dengan gagal kirim rendah'],
  [/unpaid|payment procedure|change of mind|don.t want|cheaper/i,
    'Bisa dikurangi lewat komunikasi', 'Ingatkan pembayaran, jelaskan nilai produk di chat dan deskripsi'],
  [/modify|change delivery address|voucher/i,
    'Wajar, biasanya pesan ulang', 'Tidak perlu tindakan khusus; pastikan pesanan penggantinya diproses cepat'],
];
export function kelompokPerbaikan(alasan, mp) {
  if (mp === 'tiktok' && !alasan) return { kelompok: 'Tidak jelas', saran: 'TikTok belum memberi alasan batal lewat API' };
  const k = KELOMPOK_PERBAIKAN.find(([re]) => re.test(alasan || ''));
  return k ? { kelompok: k[1], saran: k[2] } : { kelompok: 'Tidak jelas', saran: 'Baca alasan mentahnya di halaman Pesanan' };
}

/**
 * Kelompok alasan retur dengan tim penanggung jawab. Shopee mengirim kode
 * (FUNCTIONAL_DMG, WRONG_ITEM, …), TikTok teks; keduanya dicocokkan di sini.
 */
const KELOMPOK_RETUR = [
  [/dmg|damag|broken|scratch|dent|spill|rusak|pecah|defect|cacat|tidak berfungsi/i, 'Barang rusak', 'Packing / QC'],
  [/wrong|missing|salah|kurang|incomplete|tidak lengkap/i, 'Salah atau kurang', 'Picking'],
  [/different_description|not as described|tidak sesuai|different|berbeda|fake|counterfeit|palsu/i, 'Tidak sesuai deskripsi', 'Konten'],
  [/not_receipt|not receive|tidak diterima|non.?receipt|tidak sampai/i, 'Tidak diterima', 'CS / kurir'],
  [/change_mind|change.*mind|berubah pikiran|no longer|tidak jadi/i, 'Berubah pikiran', 'CS'],
  [/failed delivery|gagal kirim|returned to seller|delivery failed/i, 'Gagal kirim kurir', 'Gudang / COD'],
];
export function kelompokRetur(teks) {
  const k = KELOMPOK_RETUR.find(([re]) => re.test(teks || ''));
  return k ? { kategori: k[1], tim: k[2] } : { kategori: 'Lainnya', tim: 'CS' };
}
