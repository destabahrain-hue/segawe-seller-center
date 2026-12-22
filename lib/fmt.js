export const rp = (n) =>
  'Rp ' + new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 }).format(Number(n) || 0);

export const num = (n) =>
  new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 }).format(Number(n) || 0);

export const pct = (n, d = 1) =>
  (Number(n) || 0).toLocaleString('id-ID', { minimumFractionDigits: d, maximumFractionDigits: d }) + '%';

// timeZone WAJIB: server Railway berjalan di UTC, jadi tanpa ini semua jam
// tampil 7 jam lebih awal (dan tanggal bisa mundur sehari untuk dini hari).
export const jam = (d) =>
  d ? new Date(d).toLocaleString('id-ID', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit',
                                           timeZone: 'Asia/Jakarta' }) : '—';

export const tgl = (d) =>
  d ? new Date(d).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric',
                                               timeZone: 'Asia/Jakarta' }) : '—';

/** Rupiah diringkas untuk kotak dan grafik: Rp 34,82 jt, Rp 1,98 M. */
export function rpRingkas(n) {
  const v = Number(n) || 0;
  const a = Math.abs(v);
  const f = (x, d) => x.toLocaleString('id-ID', { minimumFractionDigits: 0, maximumFractionDigits: d });
  if (a >= 1e9) return `Rp ${f(v / 1e9, 2)} M`;
  if (a >= 1e6) return `Rp ${f(v / 1e6, a >= 1e8 ? 0 : 2)} jt`;
  if (a >= 1e3) return `Rp ${f(v / 1e3, 0)} rb`;
  return `Rp ${f(v, 0)}`;
}

/** Nama listing marketplace sering berupa deret kata kunci; ambil bagian sebelum " / " pertama. */
export function namaPendek(s = '', maks = 60) {
  const a = String(s || '').split(' / ')[0].trim();
  return a.length > maks ? `${a.slice(0, maks - 1)}…` : a;
}

// Kunci hari memakai zona Asia/Jakarta, bukan UTC.
export function hariJakarta(date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(date); // yyyy-mm-dd
}
