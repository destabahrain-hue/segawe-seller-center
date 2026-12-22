import { q, one, log, ensureSchema } from './db';
import { panggil, tokenHidupTiktok, unggahPotongan } from './tiktok';
import { sidikPembeli } from './pembeli';
import { hitungMenunggu, cocokkanKirim, notifBaru, KUNCI_SAH } from './chat';
import { BATAS_TEKS } from './chat-template';
import {
  PLATFORM_TIKTOK as PLATFORM, JALUR, UKURAN_PERCAKAPAN, UKURAN_PESAN, BATAS_TEKS_TIKTOK, ID_SAH,
  GAMBAR_TIPE_TIKTOK, GAMBAR_MAKS_TIKTOK, petakanPesanTiktok, cuplikanTiktok, pembeliDari, dariDetik,
  jelaskanGalat, urlGambarSah, labelJenisTiktok, JALUR_LACAK, petakanJejakTiktok,
  TARGET_VIDEO_CHAT, VIDEO_TIPE_TIKTOK, VIDEO_MAKS_TIKTOK, potongVideo, urlUnggahSah,
} from './tiktok-chat-murni';

/**
 * ── Chat pembeli TikTok Shop ──
 *
 * Tabel yang sama dengan chat Shopee (chat_percakapan, chat_pesan,
 * chat_kirim, chat_sinkron) dengan platform = 'tiktok', supaya halaman Chat,
 * label, filter, hitungan menunggu, notifikasi, dan pembersihan 90 hari
 * berlaku tanpa cabang kedua. Path dan parameter dari API Reference
 * Customer Service (lihat lib/tiktok-chat-murni.js).
 *
 * Kuota TikTok: 10.000 panggilan per hari per API (galat 45101004). Karena
 * itu tiap toko ditarik paling sering sekali per menit selama halaman Chat
 * terbuka, 5 menit sekali di latar, dan webhook NEW_MESSAGE langsung
 * disimpan tanpa memanggil API.
 *
 * Token toko lama belum membawa scope Customer Service. Galat izin
 * diterjemahkan jelaskanGalat() menjadi "Otorisasi ulang toko TikTok di
 * Toko Terhubung" dan disimpan di chat_sinkron.galat, tidak membuat halaman
 * crash.
 */
export { PLATFORM };
const LOCALE = 'id-ID';

export const tiktokSiap = () => !!(process.env.TIKTOK_APP_KEY && process.env.TIKTOK_APP_SECRET);

/** Galat TikTok dengan kalimat yang bisa dibaca CS; kode asli tetap terbawa. */
function galatJelas(e) {
  if (e?.jelas) return e;
  const j = jelaskanGalat(e);
  const g = new Error(j.jenis === 'lain' ? e.message : j.teks);
  g.kode = e?.kode ?? null; g.jenis = j.jenis; g.jelas = true; g.kodeJaringan = e?.kodeJaringan || null;
  return g;
}

async function tokoAktifTiktok(shopId) {
  const t = await one(`SELECT shop_id, shop_name, status FROM tiktok_shops WHERE shop_id = $1`, [String(shopId)]);
  if (!t || (t.status && t.status !== 'active')) throw new Error(`Toko TikTok ${shopId} tidak aktif atau belum terhubung`);
  return t;
}

/** Satu panggilan API chat untuk satu toko: token disegarkan bila perlu, galat diterjemahkan. */
async function api(shopId, path, opsi = {}) {
  if (!tiktokSiap()) throw new Error('TIKTOK_APP_KEY / TIKTOK_APP_SECRET belum diisi: chat TikTok tidak ditarik di lingkungan ini');
  await tokoAktifTiktok(shopId);
  const t = await tokenHidupTiktok(String(shopId));
  try {
    return await panggil(path, { ...opsi, token: t.access_token, shopCipher: t.shop_cipher });
  } catch (e) { throw galatJelas(e); }
}

// ── Daftar percakapan ──────────────────────────────────────────

/** Simpan satu percakapan Get Conversations. Memulangkan true kalau pesan terakhirnya belum dimuat. */
async function simpanPercakapan(shopId, c) {
  const conv = String(c?.id || '');
  if (!ID_SAH.test(conv)) return false;
  const b = pembeliDari(c);
  const akhir = c.latest_message ? petakanPesanTiktok(c.latest_message) : null;
  const akhirId = akhir?.message_id || null;
  const userId = b?.user_id ? String(b.user_id) : null;
  const [r] = await q(`
    INSERT INTO chat_percakapan (platform, shop_id, conversation_id, pembeli_user_id, pembeli_username,
      pembeli_avatar, pembeli_id, belum_dibaca, terakhir_id, terakhir_jenis, terakhir_teks,
      terakhir_dari_pembeli, terakhir_waktu, bisa_kirim, diperbarui)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14, now())
    ON CONFLICT (platform, shop_id, conversation_id) DO UPDATE SET
      pembeli_user_id = COALESCE(EXCLUDED.pembeli_user_id, chat_percakapan.pembeli_user_id),
      pembeli_username = COALESCE(EXCLUDED.pembeli_username, chat_percakapan.pembeli_username),
      pembeli_avatar = COALESCE(EXCLUDED.pembeli_avatar, chat_percakapan.pembeli_avatar),
      pembeli_id = COALESCE(EXCLUDED.pembeli_id, chat_percakapan.pembeli_id),
      belum_dibaca = EXCLUDED.belum_dibaca,
      terakhir_id = COALESCE(EXCLUDED.terakhir_id, chat_percakapan.terakhir_id),
      terakhir_jenis = COALESCE(EXCLUDED.terakhir_jenis, chat_percakapan.terakhir_jenis),
      terakhir_teks = COALESCE(EXCLUDED.terakhir_teks, chat_percakapan.terakhir_teks),
      terakhir_dari_pembeli = COALESCE(EXCLUDED.terakhir_dari_pembeli, chat_percakapan.terakhir_dari_pembeli),
      terakhir_waktu = COALESCE(EXCLUDED.terakhir_waktu, chat_percakapan.terakhir_waktu),
      bisa_kirim = EXCLUDED.bisa_kirim, diperbarui = now()
    RETURNING pesan_dimuat_id`,
    [PLATFORM, String(shopId), conv, userId, b?.nickname || null, b?.avatar || null,
     userId ? sidikPembeli(String(shopId), userId) : null, Number(c.unread_count) || 0,
     akhirId, akhir?.jenis || null, cuplikanTiktok(akhir), akhir ? akhir.dari_pembeli : null,
     akhir?.dibuat || dariDetik(c.create_time), c.can_send_message == null ? null : !!c.can_send_message]);
  return !!akhirId && r?.pesan_dimuat_id !== akhirId;
}

/**
 * Tarik daftar percakapan (terbaru dulu) dengan next_page_token. Berhenti
 * di halaman tanpa perubahan, di token kosong, atau di batas halaman.
 * Memulangkan conversation_id yang pesannya perlu dimuat.
 */
export async function sinkronDaftar(shopId, { halamanMaks = 1 } = {}) {
  const berubah = [];
  let token = null;
  for (let i = 0; i < halamanMaks; i++) {
    const params = { page_size: UKURAN_PERCAKAPAN, locale: LOCALE };
    if (token) params.page_token = token;
    const json = await api(shopId, JALUR.percakapan, { params });
    const d = json.data || {};
    const daftar = Array.isArray(d.conversations) ? d.conversations : [];
    let adaBaru = false;
    for (const c of daftar) {
      if (await simpanPercakapan(shopId, c)) { berubah.push(String(c.id)); adaBaru = true; }
    }
    token = d.next_page_token || null;
    if (!token || !daftar.length || !adaBaru) break;
  }
  return berubah;
}

// ── Pesan ──────────────────────────────────────────────────────

/** Simpan pesan; memulangkan pesan pembeli yang baru dan apakah ada yang sudah tersimpan sebelumnya. */
async function simpanPesan(shopId, conv, daftar) {
  const baru = [];
  let adaLama = false;
  for (const m of daftar) {
    const p = petakanPesanTiktok(m);
    if (!ID_SAH.test(p.message_id)) continue;
    const [r] = await q(`
      INSERT INTO chat_pesan (platform, shop_id, conversation_id, message_id, dari_pembeli, jenis, status,
        sumber, teks, media, isi, order_sn, item_id, dibuat)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
      ON CONFLICT (platform, shop_id, message_id) DO UPDATE SET
        status = EXCLUDED.status, sumber = EXCLUDED.sumber,
        teks = CASE WHEN chat_pesan.isi_dibersihkan IS NULL THEN EXCLUDED.teks ELSE chat_pesan.teks END,
        media = CASE WHEN chat_pesan.isi_dibersihkan IS NULL THEN EXCLUDED.media ELSE chat_pesan.media END,
        isi = CASE WHEN chat_pesan.isi_dibersihkan IS NULL THEN EXCLUDED.isi ELSE chat_pesan.isi END
      RETURNING (xmax = 0) AS baru`,
      [PLATFORM, String(shopId), String(conv), p.message_id, p.dari_pembeli, p.jenis, p.status, p.sumber,
       p.teks, p.media ? JSON.stringify(p.media) : null, p.isi ? JSON.stringify(p.isi) : null,
       p.order_sn, p.item_id, p.dibuat || new Date()]);
    if (!r?.baru) adaLama = true;
    else if (p.dari_pembeli && p.terlihat && p.jenis !== 'notification') baru.push({ ...p, dibuat: p.dibuat || new Date() });
  }
  return { baru, adaLama };
}

/**
 * Muat pesan terbaru satu percakapan (10 per halaman, batas dokumen).
 * Halaman berikutnya ditarik selama semua pesannya masih baru, paling
 * banyak `halamanMaks`, supaya celah setelah lama tidak dibuka tertutup.
 */
export async function muatPesan(shopId, conv, { halamanMaks = 3 } = {}) {
  if (!ID_SAH.test(String(conv))) throw new Error('conversation_id tidak sah');
  const kunci = [PLATFORM, String(shopId), String(conv)];
  const pc = await one(`SELECT pesan_dimuat_id, pesan_token_lama, pesan_tertua_habis FROM chat_percakapan
                         WHERE platform = $1 AND shop_id = $2 AND conversation_id = $3`, kunci);
  let token = null, jumlah = 0, habis = false;
  const semuaBaru = [];
  for (let i = 0; i < halamanMaks; i++) {
    const params = { page_size: UKURAN_PESAN, locale: LOCALE, sort_order: 'DESC' };
    if (token) params.page_token = token;
    const json = await api(shopId, JALUR.pesan(conv), { params });
    const d = json.data || {};
    const daftar = Array.isArray(d.messages) ? d.messages : [];
    const h = await simpanPesan(shopId, conv, daftar);
    semuaBaru.push(...h.baru);
    jumlah += daftar.length;
    token = d.next_page_token || null;
    habis = !token || !daftar.length;
    if (habis || h.adaLama) break;
  }
  // Token halaman lebih lama hanya dipasang pada muatan pertama; sesudahnya "Muat lama" yang memajukannya.
  const pertama = !pc?.pesan_dimuat_id && !pc?.pesan_token_lama;
  await q(`UPDATE chat_percakapan SET pesan_dimuat_id = terakhir_id,
                  pesan_token_lama = CASE WHEN $4 THEN $5 ELSE pesan_token_lama END,
                  pesan_tertua_habis = pesan_tertua_habis OR ($4 AND $6)
            WHERE platform = $1 AND shop_id = $2 AND conversation_id = $3`,
    [...kunci, pertama, token, habis]);
  await hitungMenunggu(shopId, String(conv), PLATFORM);
  await cocokkanKirim(shopId, String(conv), PLATFORM);
  await notifBaru(shopId, String(conv), semuaBaru, PLATFORM);
  return { jumlah, habis };
}

/** Satu halaman pesan yang lebih lama, memakai token yang disimpan muatan sebelumnya. */
export async function muatPesanLama(shopId, conv) {
  if (!ID_SAH.test(String(conv))) throw new Error('conversation_id tidak sah');
  const kunci = [PLATFORM, String(shopId), String(conv)];
  const pc = await one(`SELECT pesan_token_lama FROM chat_percakapan
                         WHERE platform = $1 AND shop_id = $2 AND conversation_id = $3`, kunci);
  if (!pc) throw new Error('Percakapan tidak ditemukan');
  if (!pc.pesan_token_lama) {
    await q(`UPDATE chat_percakapan SET pesan_tertua_habis = true
              WHERE platform = $1 AND shop_id = $2 AND conversation_id = $3`, kunci);
    return { jumlah: 0, habis: true };
  }
  const json = await api(shopId, JALUR.pesan(conv), {
    params: { page_size: UKURAN_PESAN, locale: LOCALE, sort_order: 'DESC', page_token: pc.pesan_token_lama },
  });
  const d = json.data || {};
  const daftar = Array.isArray(d.messages) ? d.messages : [];
  await simpanPesan(shopId, conv, daftar);
  const token = d.next_page_token || null;
  const habis = !token || !daftar.length;
  await q(`UPDATE chat_percakapan SET pesan_token_lama = $4, pesan_tertua_habis = $5
            WHERE platform = $1 AND shop_id = $2 AND conversation_id = $3`, [...kunci, token, habis]);
  await hitungMenunggu(shopId, String(conv), PLATFORM);
  return { jumlah: daftar.length, habis };
}

// ── Sinkron berkala ────────────────────────────────────────────

/** Satu toko, paling sering sekali per `jedaDetik` berapa pun tab/CS yang membuka Chat. */
export async function segarkanToko(shopId, { jedaDetik = 60, maksPesan = 5 } = {}) {
  const s = String(shopId);
  await q(`INSERT INTO chat_sinkron (platform, shop_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [PLATFORM, s]);
  const giliran = await one(`
    UPDATE chat_sinkron c SET last_run = now()
      FROM (SELECT last_run AS lama FROM chat_sinkron WHERE platform = $1 AND shop_id = $2) o
     WHERE c.platform = $1 AND c.shop_id = $2
       AND (c.last_run IS NULL OR c.last_run < now() - make_interval(secs => $3))
    RETURNING o.lama AS sebelumnya`, [PLATFORM, s, jedaDetik]);
  if (!giliran) return { dilewati: true, berubah: 0 };
  try {
    // Sinkron pertama 5 halaman (100 percakapan); berikutnya 2 halaman cukup.
    const berubah = await sinkronDaftar(s, { halamanMaks: giliran.sebelumnya ? 2 : 5 });
    for (const conv of berubah.slice(0, maksPesan)) await muatPesan(s, conv, { halamanMaks: 2 });
    const n = await one(`SELECT COALESCE(SUM(belum_dibaca), 0)::int AS n FROM chat_percakapan
                          WHERE platform = $1 AND shop_id = $2`, [PLATFORM, s]);
    await q(`UPDATE chat_sinkron SET belum_dibaca = $3, galat = NULL WHERE platform = $1 AND shop_id = $2`, [PLATFORM, s, n?.n || 0]);
    return { dilewati: false, berubah: berubah.length };
  } catch (e) {
    await q(`UPDATE chat_sinkron SET galat = $3 WHERE platform = $1 AND shop_id = $2`,
      [PLATFORM, s, String(e.message).slice(0, 400)]).catch(() => {});
    throw e;
  }
}

/** Semua toko TikTok aktif, yang paling lama tidak ditarik lebih dulu, sampai anggaran waktu habis. */
export async function segarkanSemua({ budgetMs = 30000, jedaDetik = 60, maksPesan = 5 } = {}) {
  if (!tiktokSiap()) return { berubah: 0, ditarik: 0, galat: [] };
  const toko = await q(`
    SELECT t.shop_id, t.shop_name FROM tiktok_shops t
      LEFT JOIN chat_sinkron c ON c.platform = $1 AND c.shop_id = t.shop_id
     WHERE COALESCE(t.status, 'active') = 'active'
     ORDER BY c.last_run NULLS FIRST`, [PLATFORM]);
  const mulai = Date.now();
  let berubah = 0, ditarik = 0;
  const galat = [];
  for (const t of toko) {
    if (Date.now() - mulai > budgetMs) break;
    try {
      const h = await segarkanToko(t.shop_id, { jedaDetik, maksPesan });
      berubah += h.berubah || 0;
      if (!h.dilewati) ditarik++;
    } catch (e) {
      galat.push({ shop_id: t.shop_id, nama: t.shop_name, error: e.message });
    }
  }
  return { berubah, ditarik, galat };
}

// ── Webhook ────────────────────────────────────────────────────

/**
 * Event NEW_MESSAGE (type 14) membawa pesan lengkap: langsung disimpan
 * tanpa memanggil API. Percakapan yang belum dikenal (pembeli baru) dan
 * event NEW_CONVERSATION (type 13) memicu satu halaman Get Conversations.
 * Duplikat (TikTok mengirim ulang) dikenali dari tts_notification_id.
 */
export async function terimaWebhook(isi) {
  await ensureSchema();
  const tipe = Number(isi?.type);
  const shopId = String(isi?.shop_id ?? '');
  if (!ID_SAH.test(shopId)) return 'shop_id kosong';
  if (tipe !== 13 && tipe !== 14) return `type ${tipe} tidak ditangani`;
  const nid = isi?.tts_notification_id != null ? String(isi.tts_notification_id) : null;
  if (nid) {
    const [r] = await q(`INSERT INTO tiktok_webhook_terima (notification_id, tipe, shop_id) VALUES ($1, $2, $3)
                         ON CONFLICT DO NOTHING RETURNING notification_id`, [nid, tipe, shopId]);
    if (!r) return 'duplikat, dilewati';
  }
  const toko = await one(`SELECT 1 AS ada FROM tiktok_shops WHERE shop_id = $1 AND COALESCE(status, 'active') = 'active'`, [shopId]);
  if (!toko) return `toko ${shopId} tidak terdaftar/aktif, diabaikan`;
  const d = isi.data || {};
  const conv = String(d.conversation_id ?? '');
  if (!ID_SAH.test(conv)) return 'conversation_id kosong';

  const ada = await one(`SELECT terakhir_id, terakhir_waktu, pesan_dimuat_id FROM chat_percakapan
                          WHERE platform = $1 AND shop_id = $2 AND conversation_id = $3`, [PLATFORM, shopId, conv]);
  if (tipe === 13 || !ada) {
    await sinkronDaftar(shopId, { halamanMaks: 1 });
    if (tipe === 14) await muatPesan(shopId, conv, { halamanMaks: 1 }).catch(() => {});
    await tandaiPush(shopId);
    return tipe === 13 ? 'percakapan disegarkan' : 'percakapan baru dimuat';
  }

  const p = petakanPesanTiktok({ ...d, id: d.message_id });
  const h = await simpanPesan(shopId, conv, [{ ...d, id: d.message_id }]);
  const lebihBaru = p.dibuat && (!ada.terakhir_waktu || p.dibuat >= new Date(ada.terakhir_waktu));
  if (lebihBaru && p.terlihat) {
    // Kalau pesan sebelumnya sudah termuat, pesan ini melengkapinya: tidak perlu tarik ulang.
    const lengkap = ada.pesan_dimuat_id && ada.pesan_dimuat_id === ada.terakhir_id;
    await q(`UPDATE chat_percakapan SET terakhir_id = $4, terakhir_jenis = $5, terakhir_teks = $6,
                    terakhir_dari_pembeli = $7, terakhir_waktu = $8,
                    belum_dibaca = CASE WHEN $7 THEN belum_dibaca + 1 ELSE belum_dibaca END,
                    pesan_dimuat_id = CASE WHEN $9 THEN $4 ELSE pesan_dimuat_id END, diperbarui = now()
              WHERE platform = $1 AND shop_id = $2 AND conversation_id = $3`,
      [PLATFORM, shopId, conv, p.message_id, p.jenis, cuplikanTiktok(p), p.dari_pembeli, p.dibuat, !!lengkap]);
  }
  await hitungMenunggu(shopId, conv, PLATFORM);
  await cocokkanKirim(shopId, conv, PLATFORM);
  await notifBaru(shopId, conv, h.baru, PLATFORM);
  await tandaiPush(shopId);
  return `pesan ${p.jenis} disimpan`;
}

const tandaiPush = (shopId) => q(`INSERT INTO chat_sinkron (platform, shop_id, push_terakhir) VALUES ($1, $2, now())
  ON CONFLICT (platform, shop_id) DO UPDATE SET push_terakhir = now()`, [PLATFORM, String(shopId)]);

// ── Tandai dibaca ──────────────────────────────────────────────

/** Mark Buyer Messages as Read: MENGUBAH status di TikTok (pesan pembeli tertanda dibaca). */
export async function tandaiDibaca(shopId, conv) {
  if (!ID_SAH.test(String(conv))) throw new Error('conversation_id tidak sah');
  const kunci = [PLATFORM, String(shopId), String(conv)];
  const c = await one(`SELECT belum_dibaca FROM chat_percakapan WHERE platform = $1 AND shop_id = $2 AND conversation_id = $3`, kunci);
  if (!c) throw new Error('Percakapan tidak ditemukan');
  if (!c.belum_dibaca) return { dilewati: true };
  await api(shopId, JALUR.baca(conv), { method: 'POST', body: {} });
  await q(`UPDATE chat_percakapan SET belum_dibaca = 0, terakhir_dibaca_id = terakhir_id
            WHERE platform = $1 AND shop_id = $2 AND conversation_id = $3`, kunci);
  return { ok: true };
}

// ── Kirim balasan ──────────────────────────────────────────────

/** Tidak sampai ke TikTok sama sekali (DNS, koneksi ditolak) = pasti belum terkirim. */
const pastiTidakSampai = (e) => ['ENOTFOUND', 'ECONNREFUSED', 'EAI_AGAIN'].includes(e?.kodeJaringan);

/**
 * Kirim satu balasan teks atau gambar. TIDAK BISA DITARIK.
 * Pengamannya sama dengan Shopee (lib/chat.js kirimBalasan): kunci dari
 * browser dicatat dulu dengan indeks unik; galat dari TikTok = 'gagal'
 * (boleh kirim ulang); timeout/jawaban tak terbaca = 'belum_pasti' (tidak
 * dikirim ulang otomatis, dicocokkan saat pesan dimuat lagi).
 */
export async function kirimBalasan({ kunci, shopId, conv, teks = '', gambar = null, video = null, kartu = null, oleh = null }) {
  const isi = String(teks || '').trim();
  if (!KUNCI_SAH.test(String(kunci || ''))) throw new Error('Kunci kiriman tidak sah');
  if (!ID_SAH.test(String(conv))) throw new Error('conversation_id tidak sah');
  if (!isi && !gambar && !video && !kartu) throw new Error('Balasan masih kosong');
  if ([isi, gambar, video, kartu].filter(Boolean).length > 1) throw new Error('Teks, gambar, video, dan kartu dikirim sebagai pesan terpisah');
  if (video) {
    if (!VIDEO_TIPE_TIKTOK.includes(video.tipe)) throw new Error('Video TikTok harus MP4, MOV, atau WEBM');
    if (!video.bytes.length) throw new Error('Berkas video kosong');
    if (video.bytes.length > VIDEO_MAKS_TIKTOK) throw new Error('Video lebih dari 100 MB');
  }
  // Kartu produk: Send Message type PRODUCT_CARD, content {"product_id": "..."} (string, int64 tidak diubah jadi angka).
  let produk = null;
  if (kartu) {
    if (kartu.jenis !== 'item') throw new Error('Chat TikTok di Segawe baru bisa mengirim kartu produk');
    const id = String(kartu.itemId || '');
    if (!ID_SAH.test(id)) throw new Error('product_id tidak sah');
    produk = await one(`SELECT product_id, product_name FROM tiktok_order_items WHERE shop_id = $1 AND product_id = $2 LIMIT 1`,
      [String(shopId), id]);
    if (!produk) throw new Error('Produk ini belum pernah terjual di toko TikTok ini, jadi tidak dikenal Segawe');
  }
  if (isi.length > Math.min(BATAS_TEKS, BATAS_TEKS_TIKTOK)) throw new Error(`Teks lebih dari ${Math.min(BATAS_TEKS, BATAS_TEKS_TIKTOK)} karakter`);
  if (gambar) {
    if (!GAMBAR_TIPE_TIKTOK.includes(gambar.tipe)) throw new Error('Gambar harus JPG, PNG, GIF, atau WEBP');
    if (gambar.bytes.length > GAMBAR_MAKS_TIKTOK) throw new Error('Gambar lebih dari 10 MB');
  }
  const kunciPc = [PLATFORM, String(shopId), String(conv)];
  const c = await one(`SELECT bisa_kirim FROM chat_percakapan WHERE platform = $1 AND shop_id = $2 AND conversation_id = $3`, kunciPc);
  if (!c) throw new Error('Percakapan tidak ditemukan');
  if (c.bisa_kirim === false) {
    throw new Error('TikTok tidak mengizinkan pesan baru di percakapan ini (can_send_message = false): percakapan sudah ditutup atau di luar jendela balas');
  }

  const jenis = gambar ? 'image' : video ? 'video' : produk ? 'item' : 'text';
  const labelKartu = produk ? (produk.product_name || `Produk ${produk.product_id}`) : null;
  const [baru] = await q(`
    INSERT INTO chat_kirim (kunci, platform, shop_id, conversation_id, jenis, teks, status, oleh, item_id)
    VALUES ($1, $2, $3, $4, $5, $6, 'proses', $7, $8) ON CONFLICT (kunci) DO NOTHING RETURNING kunci`,
    [kunci, ...kunciPc, jenis, isi || labelKartu, oleh, produk ? String(produk.product_id) : null]);
  if (!baru) {
    const ada = await one(`SELECT status, galat FROM chat_kirim WHERE kunci = $1`, [kunci]);
    return { duplikat: true, status: ada?.status, galat: ada?.galat || null };
  }
  const selesai = (status, extra = {}) => q(`
    UPDATE chat_kirim SET status = $2, message_id = $3, galat = $4, respons = $5, gambar_url = COALESCE($6, gambar_url),
                          selesai = now() WHERE kunci = $1`,
    [kunci, status, extra.messageId || null, extra.galat || null,
     extra.respons ? JSON.stringify(extra.respons) : null, extra.gambarUrl || null]);

  let konten = produk ? JSON.stringify({ product_id: String(produk.product_id) }) : JSON.stringify({ content: isi });
  let media = null;
  if (gambar) {
    // Unggah belum mengirim apa pun ke pembeli, jadi kegagalannya pasti 'gagal'.
    try {
      const u = await api(shopId, JALUR.unggahGambar, {
        method: 'POST', detik: 40,
        berkas: { field: 'data', bytes: gambar.bytes, nama: gambar.nama || 'gambar.jpg', tipe: gambar.tipe },
      });
      const g = u.data || {};
      if (!g.url) throw new Error('TikTok tidak memulangkan URL gambar');
      media = { url: g.url, lebar: Number(g.width) || null, tinggi: Number(g.height) || null };
      konten = JSON.stringify({ url: g.url, width: Number(g.width) || 0, height: Number(g.height) || 0 });
    } catch (e) {
      const galat = `Unggah gambar gagal: ${e.message}`;
      await selesai('gagal', { galat });
      return { status: 'gagal', galat };
    }
  }
  if (video) {
    // Unggah belum mengirim apa pun ke pembeli, jadi kegagalannya pasti 'gagal'.
    try {
      const vid = await unggahVideo(shopId, video);
      konten = JSON.stringify({ vid });
    } catch (e) {
      const galat = `Unggah video gagal: ${e.message}`;
      await selesai('gagal', { galat });
      await log('chat', `Unggah video chat TikTok gagal: ${e.message}`, { shopId: String(shopId), ok: false,
        detail: { platform: PLATFORM, conversation_id: String(conv), kunci, ukuran: video.bytes.length } });
      return { status: 'gagal', galat };
    }
  }

  let hasil;
  try {
    const json = await api(shopId, JALUR.kirim(conv), {
      method: 'POST', body: { type: gambar ? 'IMAGE' : video ? 'VIDEO' : produk ? 'PRODUCT_CARD' : 'TEXT', content: konten, sender_role: 'CUSTOMER_SERVICE' },
    });
    hasil = json.data || {};
  } catch (e) {
    const status = e.kode != null || pastiTidakSampai(e) ? 'gagal' : 'belum_pasti';
    await selesai(status, { galat: e.message, gambarUrl: media?.url });
    if (e.jenis === 'ditutup') {
      await q(`UPDATE chat_percakapan SET bisa_kirim = false WHERE platform = $1 AND shop_id = $2 AND conversation_id = $3`, kunciPc);
    }
    await log('chat', `Kirim chat TikTok ${status}: ${e.message}`, { shopId: String(shopId), ok: false,
      detail: { platform: PLATFORM, conversation_id: String(conv), kunci } });
    return { status, galat: e.message };
  }

  const messageId = hasil.message_id ? String(hasil.message_id) : null;
  if (!messageId) {
    await selesai('belum_pasti', { galat: 'TikTok menjawab tanpa message_id', respons: hasil, gambarUrl: media?.url });
    return { status: 'belum_pasti', galat: 'TikTok menjawab tanpa message_id' };
  }
  await selesai('terkirim', { messageId, respons: hasil, gambarUrl: media?.url });
  const dibuat = new Date();
  await q(`
    INSERT INTO chat_pesan (platform, shop_id, conversation_id, message_id, dari_pembeli, jenis, sumber, teks, media, dibuat, dikirim_oleh, item_id)
    VALUES ($1,$2,$3,$4,false,$5,'tiktok_customer_service',$6,$7,$8,$9,$10)
    ON CONFLICT (platform, shop_id, message_id) DO UPDATE SET dikirim_oleh = EXCLUDED.dikirim_oleh`,
    [...kunciPc, messageId, jenis, isi || null, media ? JSON.stringify(media) : null, dibuat, oleh,
     produk ? String(produk.product_id) : null]);
  await q(`UPDATE chat_percakapan SET menunggu_sejak = NULL, terakhir_waktu = GREATEST(terakhir_waktu, $4),
                  terakhir_teks = $5, terakhir_jenis = $6, terakhir_dari_pembeli = false
            WHERE platform = $1 AND shop_id = $2 AND conversation_id = $3`,
    [...kunciPc, dibuat, isi || `[${labelJenisTiktok(jenis)}]`, jenis]);
  await log('chat', `Balas chat TikTok ${conv}: ${(isi || (labelKartu ? `[kartu produk] ${labelKartu}` : video ? '[video]' : '[gambar]')).slice(0, 120)}`,
    { shopId: String(shopId), detail: { platform: PLATFORM, conversation_id: String(conv), message_id: messageId } });
  return { status: 'terkirim', messageId };
}

/**
 * Produk untuk kartu produk TikTok. NSC belum menyimpan katalog TikTok, jadi
 * pilihannya produk yang pernah terjual di toko ini (tiktok_order_items),
 * terbaru dulu. Tidak memanggil TikTok.
 */
export async function pilihanProdukTiktok(shopId, { cari = '' } = {}) {
  const kata = String(cari || '').trim().slice(0, 60);
  return q(`
    SELECT i.product_id AS item_id, MAX(i.product_name) AS name, MAX(i.seller_sku) AS item_sku,
           (ARRAY_AGG(i.sku_image ORDER BY o.create_time DESC NULLS LAST) FILTER (WHERE i.sku_image IS NOT NULL))[1] AS image_url,
           MIN(i.sale_price) AS harga_min, MAX(i.sale_price) AS harga_max, NULL::int AS stok,
           MAX(o.create_time) AS terakhir
      FROM tiktok_order_items i JOIN tiktok_orders o ON o.order_id = i.order_id
     WHERE i.shop_id = $1 AND i.product_id IS NOT NULL
       AND ($2 = '' OR i.product_name ILIKE '%' || $2 || '%' OR i.seller_sku ILIKE '%' || $2 || '%' OR i.product_id = $2)
     GROUP BY i.product_id ORDER BY terakhir DESC NULLS LAST LIMIT 20`, [String(shopId), kata]);
}

/**
 * Unggah video chat lewat jalur "Large File Uploads" (lihat kepala
 * lib/tiktok-chat-murni.js): Upload File Init → PUT tiap potongan ke
 * upload_url → resource_id dari potongan terakhir dipakai sebagai `vid`.
 */
async function unggahVideo(shopId, video) {
  const rentang = potongVideo(video.bytes.length);
  const mulai = await api(shopId, JALUR.unggahMulai, {
    method: 'POST', detik: 30,
    body: {
      file_name: String(video.nama || 'video.mp4').slice(0, 200),
      file_type: 'video',
      file_size: video.bytes.length,
      total_chunk_count: rentang.length,
      target_path: TARGET_VIDEO_CHAT,
    },
  });
  const { upload_url: url, upload_token: uploadToken } = mulai.data || {};
  if (!url || !uploadToken) throw new Error('TikTok tidak memulangkan upload_url / upload_token');
  if (!urlUnggahSah(url)) throw new Error(`upload_url dari TikTok tidak dikenali (${String(url).slice(0, 80)})`);
  const t = await tokenHidupTiktok(String(shopId));
  let akhir = null;
  for (let i = 0; i < rentang.length; i++) {
    const [a, b] = rentang[i];
    try {
      akhir = await unggahPotongan(url, {
        token: t.access_token, shopCipher: t.shop_cipher, uploadToken, nomor: i + 1,
        bytes: video.bytes.subarray(a, b), tipe: video.tipe,
      });
    } catch (e) { throw galatJelas(e); }
  }
  const vid = akhir?.data?.resource_id;
  if (!vid) throw new Error('TikTok tidak memulangkan resource_id setelah potongan terakhir');
  return String(vid);
}

// ── Gambar ─────────────────────────────────────────────────────

/**
 * Gambar chat pasar Indonesia hanya bisa diunduh dengan header
 * x-tts-access-token dan query shop_cipher (Changelog "For ID market: One
 * Change for Privacy Improvement of Image Message"). Token tidak boleh ke
 * browser, jadi server yang mengambilnya. URL diambil dari pesan yang
 * tersimpan, bukan dari klien.
 */
export async function ambilGambar(shopId, messageId) {
  if (!ID_SAH.test(String(messageId))) throw new Error('message_id tidak sah');
  const m = await one(`SELECT media FROM chat_pesan WHERE platform = $1 AND shop_id = $2 AND message_id = $3
                         AND isi_dibersihkan IS NULL`, [PLATFORM, String(shopId), String(messageId)]);
  const url = m?.media?.url;
  if (!url) throw new Error('Gambar tidak ditemukan');
  if (!urlGambarSah(url)) throw new Error('Alamat gambar bukan dari CDN TikTok');
  await tokoAktifTiktok(shopId);
  const t = await tokenHidupTiktok(String(shopId));
  const u = new URL(url);
  if (t.shop_cipher && !u.searchParams.has('shop_cipher')) u.searchParams.set('shop_cipher', t.shop_cipher);
  const pengatur = new AbortController();
  const jam = setTimeout(() => pengatur.abort(), 20000);
  try {
    const r = await fetch(u, { headers: { 'x-tts-access-token': t.access_token }, signal: pengatur.signal, redirect: 'follow' });
    if (!r.ok) throw new Error(`TikTok menolak gambar (HTTP ${r.status})`);
    const tipe = r.headers.get('content-type') || 'image/jpeg';
    if (!/^image\//i.test(tipe)) throw new Error('Balasan TikTok bukan gambar');
    return { bytes: Buffer.from(await r.arrayBuffer()), tipe };
  } finally { clearTimeout(jam); }
}

// ── Diagnosa ───────────────────────────────────────────────────

/** Balasan mentah Get Conversations dan Get Conversation Messages (tanpa token) untuk satu toko. */
export async function diagnosaChat(shopId) {
  const hasil = { shop_id: String(shopId) };
  const coba = async (nama, fn) => {
    try { hasil[nama] = await fn(); } catch (e) {
      const j = jelaskanGalat(e);
      hasil[nama] = { galat: e.message, kode: e.kode ?? null, jenis: e.jenis || j.jenis };
    }
  };
  await coba('percakapan', () => api(shopId, JALUR.percakapan, { params: { page_size: 5, locale: LOCALE } }));
  const conv = hasil.percakapan?.data?.conversations?.[0]?.id;
  if (conv && ID_SAH.test(String(conv))) {
    await coba('pesan', () => api(shopId, JALUR.pesan(conv), { params: { page_size: UKURAN_PESAN, locale: LOCALE, sort_order: 'DESC' } }));
    hasil.pesan_dari_percakapan = String(conv);
  } else {
    hasil.pesan = { dilewati: 'Tidak ada percakapan untuk diuji, atau Get Conversations gagal' };
  }
  return hasil;
}

/** Pembersihan id webhook lama (isi pesan sendiri dibersihkan bersihkanChat untuk semua platform). */
export async function bersihkanWebhookLama() {
  const r = await q(`DELETE FROM tiktok_webhook_terima WHERE diterima < now() - interval '7 days' RETURNING 1`);
  return r.length;
}


// ── Perjalanan paket (untuk tombol Rincian di panel Pesanan pembeli) ──

const STATUS_AKHIR_TIKTOK = new Set(['DELIVERED', 'COMPLETED', 'CANCELLED']);

/**
 * Riwayat perjalanan paket satu pesanan TikTok. Disimpan di tiktok_orders
 * dan dipakai ulang 30 menit (selamanya kalau pesanan sudah selesai/batal),
 * supaya membuka Rincian berulang kali tidak menghabiskan panggilan API.
 * Galat tidak diterjemahkan sebagai galat chat: endpoint ini memakai scope
 * Logistics Basic, bukan Customer Service.
 */
export async function lacakPesananTiktok(shopId, orderId) {
  if (!ID_SAH.test(String(orderId || ''))) throw new Error('Nomor pesanan TikTok tidak sah');
  const o = await one(`SELECT order_id, status, tracking_number, tracking_info, tracking_at FROM tiktok_orders
                        WHERE shop_id = $1 AND order_id = $2`, [String(shopId), String(orderId)]);
  if (!o) throw new Error('Pesanan TikTok ini belum tersimpan di Segawe');
  const segar = o.tracking_at && (STATUS_AKHIR_TIKTOK.has(o.status) || Date.now() - new Date(o.tracking_at) < 30 * 60e3);
  if (segar && Array.isArray(o.tracking_info)) return { jejak: o.tracking_info, dari: 'simpanan', diambil: o.tracking_at };
  if (!o.tracking_number) return { jejak: [], dari: 'kosong', pesan: 'Belum ada resi, jadi belum ada perjalanan paket.' };
  if (!tiktokSiap()) throw new Error('TIKTOK_APP_KEY / TIKTOK_APP_SECRET belum diisi');
  await tokoAktifTiktok(shopId);
  const t = await tokenHidupTiktok(String(shopId));
  const r = await panggil(JALUR_LACAK(String(orderId)), { token: t.access_token, shopCipher: t.shop_cipher });
  const jejak = petakanJejakTiktok(r.data);
  await q(`UPDATE tiktok_orders SET tracking_info = $3::jsonb, tracking_at = now() WHERE shop_id = $1 AND order_id = $2`,
    [String(shopId), String(orderId), JSON.stringify(jejak)]);
  return { jejak, dari: 'tiktok', diambil: new Date().toISOString() };
}
