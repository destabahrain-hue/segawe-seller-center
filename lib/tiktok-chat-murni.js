/**
 * ── Chat pembeli TikTok Shop: aturan murni ──
 *
 * Tanpa jaringan dan tanpa database, supaya bisa diuji dengan `npm run uji`.
 * Semua bentuk di sini diambil dari API Reference Partner Center bagian
 * Customer Service dan halaman Webhooks (dibaca 17 Des 2026):
 *   Get Conversations          GET  /customer_service/202309/conversations
 *   Get Conversation Messages  GET  /customer_service/202309/conversations/{id}/messages
 *   Send Message               POST /customer_service/202606/conversations/{id}/messages
 *   Mark Buyer Messages as Read POST /customer_service/202309/conversations/{id}/messages/read
 *   Upload Image               POST /customer_service/202309/images/upload  (multipart, field `data`)
 *
 * Video (dibaca 18 Des 2026, "Large File Uploads Solution Guide" wfi3nz36 +
 * API Reference › Tools › Upload File Init):
 *   1. POST /open/202512/file/init  body {file_name, file_type:'video', file_size,
 *      total_chunk_count, target_path} → data.upload_url, data.upload_token
 *   2. PUT {upload_url}?upload_token&chunk_num&app_key&shop_cipher, badan = isi potongan,
 *      header Content-Type video + x-tts-access-token → potongan terakhir: data.resource_id
 *   3. Send Message type VIDEO, content {"vid": resource_id}
 *   Customer Service: maks 100 MB; mp4/quicktime/webm; potongan 20 MB (5–30 MB),
 *   sisa < 5 MB digabung ke potongan sebelumnya.
 */
import crypto from 'node:crypto';

export const PLATFORM_TIKTOK = 'tiktok';

export const JALUR = Object.freeze({
  percakapan: '/customer_service/202309/conversations',
  pesan: (conv) => `/customer_service/202309/conversations/${conv}/messages`,
  kirim: (conv) => `/customer_service/202606/conversations/${conv}/messages`,
  baca: (conv) => `/customer_service/202309/conversations/${conv}/messages/read`,
  unggahGambar: '/customer_service/202309/images/upload',
  unggahMulai: '/open/202512/file/init',
});

/** target_path Upload File Init untuk chat, ditulis persis seperti contoh dokumen (placeholder tidak diganti). */
export const TARGET_VIDEO_CHAT = '[POST]/customer_service/202309/conversations/{conversation_id}/messages';
export const VIDEO_TIPE_TIKTOK = ['video/mp4', 'video/quicktime', 'video/webm'];
export const VIDEO_MAKS_TIKTOK = 100 * 1024 * 1024;
const POTONG_BAWAAN = 20 * 1024 * 1024;
const POTONG_MIN = 5 * 1024 * 1024;

/**
 * Rentang potongan [awal, akhir) untuk unggah video: 20 MB per potong, dan
 * potongan terakhir yang < 5 MB digabung ke sebelumnya (aturan panduan).
 */
export function potongVideo(ukuran) {
  const n = Number(ukuran);
  if (!Number.isFinite(n) || n <= 0) return [];
  const r = [];
  for (let a = 0; a < n; a += POTONG_BAWAAN) r.push([a, Math.min(a + POTONG_BAWAAN, n)]);
  if (r.length >= 2 && r[r.length - 1][1] - r[r.length - 1][0] < POTONG_MIN) {
    r[r.length - 2][1] = r.pop()[1];
  }
  return r;
}

/**
 * upload_url dipakai persis seperti dari TikTok, tapi token toko ikut
 * terkirim ke sana: hanya https ke domain TikTok Shop yang diterima.
 */
export function urlUnggahSah(u) {
  try {
    const x = new URL(String(u));
    return x.protocol === 'https:' && /(^|\.)(tiktokglobalshop\.com|tiktokshop\.com)$/i.test(x.hostname);
  } catch { return false; }
}

/** Batas dokumen: page_size percakapan 1–20, pesan 1–10. */
export const UKURAN_PERCAKAPAN = 20;
export const UKURAN_PESAN = 10;
/** Send Message TEXT: maks 2000 karakter. */
export const BATAS_TEKS_TIKTOK = 2000;
export const GAMBAR_TIPE_TIKTOK = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
export const GAMBAR_MAKS_TIKTOK = 10 * 1024 * 1024;

/** ID TikTok: angka sebagai teks. Dipakai juga di path, jadi harus ketat. */
export const ID_SAH = /^\d{1,30}$/;

/**
 * Tanda tangan webhook: header Authorization = hex HMAC-SHA256 dari
 * (app_key + badan mentah) dengan kunci app_secret. Bukan "Bearer".
 * Badan harus persis seperti diterima, sebelum diurai.
 */
export function tandaWebhook(appKey, appSecret, badanMentah) {
  return crypto.createHmac('sha256', appSecret).update(`${appKey}${badanMentah}`, 'utf8').digest('hex');
}

export function webhookSah({ appKey, appSecret, badanMentah, authorization }) {
  if (!appKey || !appSecret || !authorization) return false;
  const harap = Buffer.from(tandaWebhook(appKey, appSecret, badanMentah), 'utf8');
  const terima = Buffer.from(String(authorization).trim().toLowerCase(), 'utf8');
  return harap.length === terima.length && crypto.timingSafeEqual(harap, terima);
}

/** Waktu TikTok = detik Unix; 0 atau kosong berarti tidak ada (bukan 1970). */
export function dariDetik(n) {
  const x = Number(n);
  return Number.isFinite(x) && x > 0 ? new Date(x * 1000) : null;
}

/** `content` dikirim sebagai string JSON. Rusak = objek kosong, bukan galat. */
export function uraiKonten(s) {
  if (s && typeof s === 'object') return s;
  try {
    const v = JSON.parse(String(s ?? ''));
    return v && typeof v === 'object' ? v : {};
  } catch { return {}; }
}

/**
 * Jenis TikTok → jenis yang sudah dipakai halaman Chat (lib/chat.js), supaya
 * tampilan, pencarian, dan hitungan menunggu berlaku sama untuk dua platform.
 */
const JENIS = {
  TEXT: 'text', IMAGE: 'image', VIDEO: 'video', PRODUCT_CARD: 'item', ORDER_CARD: 'order',
  EMOTICONS: 'sticker', COUPON_CARD: 'voucher',
  NOTIFICATION: 'notification', ALLOCATED_SERVICE: 'notification', BUYER_ENTER_FROM_TRANSFER: 'notification',
  BUYER_ENTER_FROM_PRODUCT: 'lihat_produk', BUYER_ENTER_FROM_ORDER: 'lihat_pesanan',
  RETURN_REFUND_CARD: 'retur', LOGISTICS_CARD: 'logistik', OTHER: 'lain',
};
export const jenisTiktok = (t) => JENIS[String(t || '').toUpperCase()] || String(t || 'lain').toLowerCase();

/**
 * Peran pengirim → kolom `sumber`. SYSTEM dan ROBOT dipetakan ke nilai yang
 * sudah dikecualikan SQL_BALASAN_MANUSIA (server, chatbot), jadi balasan
 * otomatis TikTok tidak dihitung sebagai "sudah dibalas".
 */
export function sumberDariPeran(role) {
  const r = String(role || '').toUpperCase();
  if (r === 'SYSTEM') return 'server';
  if (r === 'ROBOT') return 'chatbot';
  return r ? `tiktok_${r.toLowerCase()}` : null;
}

/** Satu pesan TikTok (Get Conversation Messages / latest_message / webhook) → baris chat_pesan. */
export function petakanPesanTiktok(m) {
  const k = uraiKonten(m?.content);
  const jenis = jenisTiktok(m?.type);
  const peran = String(m?.sender?.role || '').toUpperCase();
  let media = null;
  if (jenis === 'image') media = { url: k.url || null, lebar: Number(k.width) || null, tinggi: Number(k.height) || null };
  else if (jenis === 'video') media = { video: k.url || null, thumb: k.cover || null, durasi: Number(k.duration) || null };
  const teks = typeof k.content === 'string' ? k.content : null;
  const sudahPunyaKolom = ['text', 'image', 'video', 'notification'].includes(jenis);
  return {
    message_id: String(m?.id ?? m?.message_id ?? ''),
    dari_pembeli: peran === 'BUYER',
    jenis,
    status: m?.is_visible === false ? 'tersembunyi' : null,
    sumber: sumberDariPeran(peran),
    teks,
    media,
    isi: sudahPunyaKolom ? null : k,
    order_sn: k.order_id != null ? String(k.order_id) : null,
    item_id: k.product_id != null ? String(k.product_id) : null,
    dibuat: dariDetik(m?.create_time),
    terlihat: m?.is_visible !== false,
    pengirim: m?.sender?.nickname || null,
  };
}

const LABEL = {
  text: 'Pesan', image: 'Gambar', video: 'Video', item: 'Kartu produk', order: 'Kartu pesanan',
  sticker: 'Stiker', voucher: 'Kupon', notification: 'Pemberitahuan', lihat_produk: 'Pembeli melihat produk',
  lihat_pesanan: 'Pembeli melihat pesanan', retur: 'Kartu pengembalian', logistik: 'Kartu pengiriman', lain: 'Pesan',
};
export const labelJenisTiktok = (j) => LABEL[j] || j || 'Pesan';

/** Ringkasan satu baris untuk daftar percakapan. */
export function cuplikanTiktok(p) {
  if (!p) return null;
  if (!p.terlihat) return '[Pesan sistem]';
  if (p.teks && (p.jenis === 'text' || p.jenis === 'notification')) return p.teks;
  return `[${labelJenisTiktok(p.jenis)}]`;
}

/** Peserta pembeli satu percakapan Get Conversations. */
export function pembeliDari(c) {
  return (Array.isArray(c?.participants) ? c.participants : []).find((x) => String(x?.role).toUpperCase() === 'BUYER') || null;
}

/**
 * Galat TikTok yang perlu kalimat sendiri untuk CS. Kode dari dokumen
 * (Common errors dan daftar galat tiap endpoint Customer Service).
 */
export const PESAN_OTORISASI_ULANG = 'Otorisasi ulang toko TikTok di Toko Terhubung';
export function jelaskanGalat(e) {
  const kode = Number(e?.kode);
  const pesan = String(e?.message || '');
  if (kode === 105005 || /access denied|scope/i.test(pesan)) {
    return { jenis: 'izin', teks: `${PESAN_OTORISASI_ULANG}: token toko belum membawa izin Customer Service (TikTok ${kode || '105005'}).` };
  }
  if (kode === 105002) return { jenis: 'izin', teks: `Token TikTok kedaluwarsa. ${PESAN_OTORISASI_ULANG} kalau galat ini menetap.` };
  if (kode === 45109001) return { jenis: 'ditutup', teks: 'TikTok menolak: percakapan ini sudah ditutup atau aturan percakapan tidak mengizinkan pesan baru (TikTok 45109001).' };
  if (kode === 45102007) return { jenis: 'ditutup', teks: 'TikTok menolak: toko tidak punya akses ke percakapan ini (TikTok 45102007).' };
  if (kode === 45101006) return { jenis: 'konten', teks: 'TikTok menolak: pesan berisi kata yang dianggap sensitif (TikTok 45101006). Ubah kalimatnya.' };
  if (kode === 45101004) return { jenis: 'kuota', teks: 'Kuota harian API chat TikTok (10.000 panggilan) habis. Coba lagi besok.' };
  return { jenis: 'lain', teks: pesan || 'Galat TikTok tanpa pesan' };
}

/**
 * Gambar chat di pasar Indonesia hanya bisa diunduh dengan token toko, jadi
 * diambilkan server. Hanya URL https di domain CDN TikTok/ByteDance yang
 * boleh menerima token itu.
 */
const HOST_GAMBAR = /(^|\.)(ibyteimg\.com|tiktokcdn\.com|tiktokcdn-us\.com|tiktokcdn-eu\.com|byteimg\.com|byted\.org|tiktokv\.com|ttwstatic\.com|tokopedia\.net|tiktokshop\.com|tiktokglobalshop\.com)$/i;
export function urlGambarSah(u) {
  try {
    const x = new URL(String(u || ''));
    return x.protocol === 'https:' && HOST_GAMBAR.test(x.hostname);
  } catch { return false; }
}

/**
 * Get Order Tracking (API Reference › Fulfillment, scope Logistics Basic):
 * GET /fulfillment/202309/orders/{order_id}/tracking → data.tracking[]
 * {description, update_time_millis (milidetik), action_code}.
 * Dipetakan ke bentuk tracking_info Shopee {waktu, status, catatan},
 * diurutkan dari yang terlama seperti di halaman Pesanan.
 */
export const JALUR_LACAK = (orderId) => `/fulfillment/202309/orders/${orderId}/tracking`;
export function petakanJejakTiktok(data) {
  const daftar = Array.isArray(data?.tracking) ? data.tracking : [];
  return daftar.map((x) => {
    const ms = Number(x?.update_time_millis);
    return {
      waktu: ms > 0 ? new Date(ms).toISOString() : null,
      status: x?.action_code != null ? String(x.action_code) : null,
      catatan: x?.description ? String(x.description).trim() : null,
    };
  }).filter((x) => x.waktu || x.catatan)
    .sort((a, b) => String(a.waktu || '').localeCompare(String(b.waktu || '')));
}
