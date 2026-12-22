/**
 * Bagian template balasan yang dipakai server dan peramban. Jangan impor
 * modul server (db, shopee) di sini.
 */

/** Batas Shopee untuk pesan teks (galat message_too_long). */
export const BATAS_TEKS = 600;
export const BATAS_JUDUL = 60;

export const PENANDA = [
  ['{pembeli}', 'username pembeli'],
  ['{toko}', 'nama toko'],
];

/** Ganti penanda dengan data percakapan. Penanda tanpa data dibiarkan supaya CS melihatnya. */
export function isiTemplate(teks, { pembeli, toko } = {}) {
  let t = String(teks || '');
  if (pembeli) t = t.split('{pembeli}').join(pembeli);
  if (toko) t = t.split('{toko}').join(toko);
  return t;
}
