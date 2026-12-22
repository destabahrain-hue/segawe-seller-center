import { q, one } from './db';
import { PLATFORM } from './chat';

/**
 * Label percakapan: daftar buatan tim, dipakai bersama semua toko. Hanya
 * tersimpan di NSC; Shopee tidak tahu-menahu.
 */
export const WARNA = ['#1a73e8', '#f9ab00', '#e8590c', '#ae3ec9', '#a3b919', '#e64980', '#12b886', '#9775fa', '#495057'];

// Usulan yang tampil sampai dipakai; dicentang pertama kali = dibuat.
export const SARAN = [
  ['Pelanggan baru', '#1a73e8'], ['Order baru', '#f9ab00'], ['Menunggu pembayaran', '#e8590c'],
  ['Lunas', '#ae3ec9'], ['Order selesai', '#a3b919'], ['Penting', '#e64980'],
  ['Tindak lanjut', '#12b886'], ['Prospek', '#9775fa'],
];

export const NAMA_MAKS = 40;
const ANGKA = /^\d+$/;

export async function daftarLabel() {
  return q(`SELECT l.id::text AS id, l.nama, l.warna,
                   (SELECT COUNT(*)::int FROM chat_label_percakapan p WHERE p.label_id = l.id) AS jumlah
              FROM chat_label l WHERE l.platform = $1 ORDER BY lower(l.nama)`, [PLATFORM]);
}

/** Buat label, atau pakai yang sudah ada dengan nama sama (tanpa beda huruf besar-kecil). */
export async function buatLabel(nama, warna) {
  const n = String(nama || '').replace(/\s+/g, ' ').trim();
  if (!n) throw new Error('Nama label kosong');
  if (n.length > NAMA_MAKS) throw new Error(`Nama label maksimal ${NAMA_MAKS} karakter`);
  const w = WARNA.includes(warna) ? warna : WARNA[0];
  const ada = await one(`SELECT id::text AS id, nama, warna FROM chat_label WHERE platform = $1 AND lower(nama) = lower($2)`, [PLATFORM, n]);
  if (ada) return ada;
  return one(`INSERT INTO chat_label (platform, nama, warna) VALUES ($1, $2, $3)
              ON CONFLICT (platform, lower(nama)) DO UPDATE SET nama = chat_label.nama
              RETURNING id::text AS id, nama, warna`, [PLATFORM, n, w]);
}

/**
 * Hapus label itu sendiri. Tautannya di semua percakapan ikut terlepas
 * (chat_label_percakapan ON DELETE CASCADE). Memulangkan nama dan jumlah
 * percakapan yang dilepas, atau null kalau labelnya sudah tidak ada.
 */
export async function hapusLabel(id) {
  if (!ANGKA.test(String(id))) throw new Error('Label tidak dikenal');
  const l = await one(`SELECT nama, (SELECT COUNT(*)::int FROM chat_label_percakapan p WHERE p.label_id = l.id) AS jumlah
                         FROM chat_label l WHERE l.platform = $1 AND l.id = $2`, [PLATFORM, String(id)]);
  if (!l) return null;
  await q(`DELETE FROM chat_label WHERE platform = $1 AND id = $2`, [PLATFORM, String(id)]);
  return l;
}

/**
 * Ganti seluruh label satu percakapan dengan `ids`. Daftar label dipakai
 * bersama semua marketplace (tersimpan dengan platform 'shopee'); baris
 * tautannya memakai platform percakapan itu sendiri.
 */
export async function pasangLabel(shopId, conv, ids, oleh = null, platform = PLATFORM) {
  if (!ANGKA.test(String(conv))) throw new Error('conversation_id tidak sah');
  const bersih = [...new Set((ids || []).map(String).filter((x) => ANGKA.test(x)))].slice(0, 20);
  const kunci = [platform, String(shopId), String(conv)];
  await q(`DELETE FROM chat_label_percakapan WHERE platform = $1 AND shop_id = $2 AND conversation_id = $3
             AND NOT (label_id::text = ANY($4))`, [...kunci, bersih]);
  if (bersih.length) {
    await q(`INSERT INTO chat_label_percakapan (platform, shop_id, conversation_id, label_id, oleh)
             SELECT $1, $2, $3, l.id, $5 FROM chat_label l WHERE l.platform = $6 AND l.id::text = ANY($4)
             ON CONFLICT DO NOTHING`, [...kunci, bersih, oleh, PLATFORM]);
  }
  return labelSatu(shopId, conv, platform);
}

export async function labelSatu(shopId, conv, platform = PLATFORM) {
  return q(`SELECT l.id::text AS id, l.nama, l.warna FROM chat_label_percakapan p
              JOIN chat_label l ON l.id = p.label_id
             WHERE p.platform = $1 AND p.shop_id = $2 AND p.conversation_id = $3
             ORDER BY lower(l.nama)`, [platform, String(shopId), String(conv)]);
}
