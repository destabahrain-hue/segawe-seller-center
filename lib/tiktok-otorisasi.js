/**
 * Tautan otorisasi toko TikTok Shop (penjual), murni tanpa I/O supaya bisa diuji.
 *
 * Sumber: Partner Center › Developer Guide › Authorization overview, tabel
 * "Authorization domains by market". Toko Indonesia termasuk Rest of World:
 *   https://services.tiktokshop.com/open/authorize?service_id={service_id}
 * (pasar US memakai services.us.tiktokshop.com, tidak dipakai di sini).
 *
 * service_id bukan rahasia: disalin dari tombol "Copy authorization link" di
 * halaman detail app TikTok milik Segawe di Partner Center (App & Service),
 * lalu diisi ke TIKTOK_SERVICE_ID. Sengaja tanpa nilai bawaan: service_id
 * aplikasi lain akan mengarahkan toko memberi izin ke aplikasi yang salah.
 */
export const HOST_OTORISASI = 'https://services.tiktokshop.com';
export const SCOPE_CHAT = 'seller.customer_service';

/**
 * Tautan yang dipakai tombol. TIKTOK_AUTH_LINK (tempelan utuh dari Partner
 * Center) didahulukan karena Segawe sudah memakainya sebelum TIKTOK_SERVICE_ID ada.
 */
export function tautanOtorisasi(env = process.env) {
  const utuh = String(env.TIKTOK_AUTH_LINK || '').trim();
  if (utuh.startsWith('https://')) return utuh;
  return urlOtorisasiToko(env.TIKTOK_SERVICE_ID || '');
}

export function urlOtorisasiToko(serviceId = process.env.TIKTOK_SERVICE_ID) {
  const id = String(serviceId || '').trim();
  if (!id) throw new Error('TIKTOK_SERVICE_ID belum diisi di Railway (service_id app TikTok Segawe).');
  if (!/^\d{5,30}$/.test(id)) throw new Error('TIKTOK_SERVICE_ID tidak sah (harus angka).');
  return `${HOST_OTORISASI}/open/authorize?service_id=${id}`;
}

/** Ringkas granted_scopes dari balasan token: apakah izin chat ikut. */
export function izinChatDari(dataToken) {
  const daftar = Array.isArray(dataToken?.granted_scopes) ? dataToken.granted_scopes.map(String) : null;
  return { daftar, chat: daftar ? daftar.includes(SCOPE_CHAT) : null };
}
