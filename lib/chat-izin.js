import { NextResponse } from 'next/server';
import { ensureSchema, one } from './db';
import { peranSekarang, bolehRute } from './auth';
import { tokoAktif } from './tokens';

/**
 * Middleware hanya memeriksa sesi sah, bukan peran. Semua rute /api/chat
 * memeriksa ulang izin halaman /chat di sini.
 */
export async function izinChat() {
  await ensureSchema();
  const peran = await peranSekarang();
  if (!peran || !bolehRute(peran, '/chat')) {
    return { tolak: NextResponse.json({ ok: false, error: 'Akunmu tidak punya akses ke halaman Chat' }, { status: 403 }) };
  }
  return { peran };
}

/** shop_id harus toko Shopee aktif yang terhubung, bukan angka sembarang dari klien. */
export async function tokoSah(shopId) {
  if (!/^\d+$/.test(String(shopId ?? ''))) return null;
  const daftar = (await tokoAktif()).filter((t) => (t.platform || 'shopee') === 'shopee');
  return daftar.find((t) => String(t.shop_id) === String(shopId)) || null;
}

/**
 * Toko chat dari platform mana pun: Shopee aktif (tokoSah) atau TikTok aktif.
 * Memulangkan { platform, shop_id, nama } atau null.
 */
export async function tokoChat(shopId) {
  const s = await tokoSah(shopId);
  if (s) return { platform: 'shopee', shop_id: String(s.shop_id), nama: s.shop_name || null };
  if (!/^\d+$/.test(String(shopId ?? ''))) return null;
  const t = await one(`SELECT shop_id, shop_name FROM tiktok_shops
                        WHERE shop_id = $1 AND COALESCE(status, 'active') = 'active'`, [String(shopId)]);
  return t ? { platform: 'tiktok', shop_id: t.shop_id, nama: t.shop_name || null } : null;
}
