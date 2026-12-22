/**
 * Pulau per provinsi, untuk mengelompokkan alamat TikTok. Nama provinsi dari
 * TikTok tidak selalu seragam (huruf besar, "Daerah Khusus", "DKI"), jadi
 * dicocokkan dengan kata kunci, bukan sama persis.
 */
const PULAU = [
  ['Jawa', /jakarta|dki|jawa|banten|yogyakarta|diy/i],
  ['Sumatera', /aceh|sumatera|sumatra|riau|jambi|bengkulu|lampung|bangka|belitung/i],
  ['Kalimantan', /kalimantan/i],
  ['Sulawesi', /sulawesi|gorontalo/i],
  ['Bali & Nusa Tenggara', /bali|nusa tenggara|ntb|ntt/i],
  ['Maluku & Papua', /maluku|papua/i],
];

export function pulauDari(provinsi) {
  if (!provinsi) return null;
  return (PULAU.find(([, re]) => re.test(provinsi)) || ['Lainnya'])[0];
}

/** Rapikan penulisan provinsi/kota supaya "JAWA BARAT" dan "Jawa Barat" jadi satu. */
export function rapikanWilayah(s) {
  if (!s) return null;
  return String(s).trim().toLowerCase().replace(/\s+/g, ' ').replace(/\b\w/g, (h) => h.toUpperCase());
}
