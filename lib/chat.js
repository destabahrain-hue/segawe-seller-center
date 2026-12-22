import { q, one, log, ensureSchema } from './db';
import { call, callMultipart, tidur } from './shopee';
import { EP, JEDA_MS } from './endpoints';
import { tokenHidup } from './tokens';
import { BATAS_TEKS } from './chat-template';
import { sidikPembeli } from './pembeli';

/**
 * ── Chat pembeli Shopee ──
 *
 * Bentuk data dibuktikan lewat /api/diagnosa-chat (7 Des 2026) dan dicatat di
 * lib/endpoints.js. Semua kunci memakai (platform, shop_id TEXT) supaya chat
 * TikTok nanti cukup jadi platform kedua di tabel yang sama.
 *
 * conversation_id dan message_id int64 melewati batas aman Number: selalu
 * diperlakukan sebagai teks, dan body POST ditulis lewat bodyMentah.
 */
export const PLATFORM = 'shopee';
/** Semua marketplace yang chatnya masuk ke halaman Chat (TikTok: lib/tiktok-chat.js). */
export const PLATFORM_SEMUA = ['shopee', 'tiktok'];
const ANGKA = /^\d+$/;

/** Shopee tidak menulis batas laju Chat; tandanya hanya system_busy. */
const MUNDUR_MS = [1000, 2000, 4000];
const sibuk = (e) => /system_busy|decrease the qps/i.test(`${e?.shopeeCode || ''} ${e?.message || ''}`);

/**
 * tokenHidup menandai toko "perlu otorisasi ulang" kalau penyegaran token
 * gagal. Tanpa SHOPEE_HOST (service uji, lokal) kegagalan itu pasti terjadi,
 * dan polling halaman Chat akan merusak status semua toko. Jadi berhenti
 * sebelum token disentuh.
 */
function pastikanShopee() {
  if (!process.env.SHOPEE_HOST) throw new Error('SHOPEE_HOST belum diisi: chat tidak ditarik dari Shopee di lingkungan ini');
}

async function baca(ep, shopId, params) {
  pastikanShopee();
  const token = await tokenHidup(Number(shopId));
  for (let i = 0; ; i++) {
    try {
      const json = await call(ep, { accessToken: token, shopId: Number(shopId), metode: 'GET', params });
      return json.response || {};
    } catch (e) {
      if (sibuk(e) && i < MUNDUR_MS.length) { await tidur(MUNDUR_MS[i]); continue; }
      throw e;
    }
  }
}

/** last_message_timestamp nanodetik (19 digit); 13 digit pertama = milidetik. */
const dariNano = (s) => {
  const t = String(s ?? '');
  return ANGKA.test(t) && t.length >= 13 ? new Date(Number(t.slice(0, 13))) : null;
};
const dariDetik = (n) => (Number(n) > 0 ? new Date(Number(n) * 1000) : null);

const LABEL_JENIS = {
  image: 'Gambar', video: 'Video', sticker: 'Stiker', item: 'Kartu produk', order: 'Kartu pesanan',
  voucher: 'Voucher', notification: 'Pemberitahuan', crm_order_rate: 'Pengingat ulasan dari Shopee',
  item_list: 'Daftar produk', offer: 'Penawaran',
  // Paket pesan FAQ/Chatbot Shopee: content.messages = daftar message_id di dalamnya
  // (docs/shopee-chat/sellerchat-get_message.md).
  bundle_message: 'FAQ/Chatbot Shopee',
  // Jenis dari chat TikTok (lib/tiktok-chat-murni.js).
  lihat_produk: 'Pembeli melihat produk', lihat_pesanan: 'Pembeli melihat pesanan',
  retur: 'Kartu pengembalian', logistik: 'Kartu pengiriman', lain: 'Pesan',
};
export const labelJenis = (j) => LABEL_JENIS[j] || j || 'Pesan';

/** Ringkasan satu baris untuk daftar percakapan. */
function cuplikan(jenis, konten) {
  if (konten?.text) return String(konten.text);
  return `[${labelJenis(jenis)}]`;
}

// ── Daftar percakapan ──────────────────────────────────────────

/** Simpan satu baris get_conversation_list. Memulangkan true kalau pesan terakhirnya berubah. */
async function simpanPercakapan(shopId, c) {
  const conv = String(c.conversation_id || '');
  if (!ANGKA.test(conv) || conv === '0') return false;
  const username = c.to_name ? String(c.to_name) : null;
  const dariPembeli = c.latest_message_from_id != null && String(c.latest_message_from_id) === String(c.to_id);
  const [r] = await q(`
    INSERT INTO chat_percakapan (platform, shop_id, conversation_id, pembeli_user_id, pembeli_username,
      pembeli_avatar, pembeli_id, belum_dibaca, disematkan, dibisukan, terakhir_id, terakhir_jenis,
      terakhir_teks, terakhir_dari_pembeli, terakhir_waktu, terakhir_dibaca_id, diperbarui)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16, now())
    ON CONFLICT (platform, shop_id, conversation_id) DO UPDATE SET
      pembeli_user_id = EXCLUDED.pembeli_user_id, pembeli_username = EXCLUDED.pembeli_username,
      pembeli_avatar = EXCLUDED.pembeli_avatar,
      pembeli_id = COALESCE(EXCLUDED.pembeli_id, chat_percakapan.pembeli_id),
      belum_dibaca = EXCLUDED.belum_dibaca, disematkan = EXCLUDED.disematkan, dibisukan = EXCLUDED.dibisukan,
      terakhir_id = EXCLUDED.terakhir_id, terakhir_jenis = EXCLUDED.terakhir_jenis,
      terakhir_teks = EXCLUDED.terakhir_teks, terakhir_dari_pembeli = EXCLUDED.terakhir_dari_pembeli,
      terakhir_waktu = EXCLUDED.terakhir_waktu, terakhir_dibaca_id = EXCLUDED.terakhir_dibaca_id,
      diperbarui = now()
    RETURNING (xmax = 0) AS baru, pesan_dimuat_id`,
    [PLATFORM, String(shopId), conv, c.to_id != null ? String(c.to_id) : null, username,
     c.to_avatar || null, username ? sidikPembeli(Number(shopId), username) : null,
     Number(c.unread_count) || 0, !!c.pinned, !!c.mute,
     c.latest_message_id ? String(c.latest_message_id) : null, c.latest_message_type || null,
     cuplikan(c.latest_message_type, c.latest_message_content), dariPembeli,
     dariNano(c.last_message_timestamp), c.last_read_message_id ? String(c.last_read_message_id) : null]);
  return r?.pesan_dimuat_id !== (c.latest_message_id ? String(c.latest_message_id) : null);
}

/**
 * Tarik daftar percakapan terbaru satu toko. Berhenti di halaman yang semua
 * barisnya tidak berubah, atau di batas halaman. Memulangkan conversation_id
 * yang pesannya perlu dimuat ulang.
 */
export async function sinkronDaftar(shopId, { halamanMaks = 1 } = {}) {
  const berubah = [];
  let nano = null;
  for (let i = 0; i < halamanMaks; i++) {
    const params = { direction: 'older', type: 'all' };
    if (nano) params.next_timestamp_nano = nano;
    const r = await baca(EP.chatDaftar, shopId, params);
    const daftar = Array.isArray(r.conversations) ? r.conversations : [];
    let adaBaru = false;
    for (const c of daftar) {
      if (await simpanPercakapan(shopId, c)) { berubah.push(String(c.conversation_id)); adaBaru = true; }
    }
    const pr = r.page_result || {};
    nano = pr.next_cursor?.next_message_time_nano;
    if (!pr.more || !nano || !daftar.length || !adaBaru) break;
    await tidur(JEDA_MS);
  }
  return berubah;
}

/** Jumlah percakapan belum dibaca, di-cache 30 detik per toko untuk semua tab dan CS. */
const cacheBelum = new Map();
export async function belumDibaca(shopId) {
  const k = String(shopId);
  const ada = cacheBelum.get(k);
  if (ada && Date.now() - ada.t < 30000) return ada.n;
  const r = await baca(EP.chatBelumBaca, shopId, {});
  const n = Number(r.total_unread_count) || 0;
  cacheBelum.set(k, { n, t: Date.now() });
  return n;
}

// ── Pesan ──────────────────────────────────────────────────────

function petakanPesan(shopId, m) {
  const k = m.content || {};
  const sc = m.source_content || {};
  const jenis = m.message_type || null;
  let media = null;
  if (jenis === 'image') media = { url: k.url || null, thumb: k.thumb_url || null, lebar: k.thumb_width || null, tinggi: k.thumb_height || null };
  else if (jenis === 'video') media = { video: k.video_url || null, thumb: k.thumb_url || null, durasi: k.duration_seconds || null };
  else if (jenis === 'sticker') media = { url: k.image_url || null };
  const teks = k.text ?? (jenis === 'notification' ? k.notification_for_sender : null) ?? null;
  return {
    message_id: String(m.message_id),
    // Pesan pembeli membawa from_shop_id milik akun pembeli, bukan toko kita.
    dari_pembeli: String(m.from_shop_id) !== String(shopId),
    jenis, status: m.status || null, sumber: m.source || null,
    teks: teks != null ? String(teks) : null,
    media,
    // Teks dan gambar sudah punya kolom; content jenis lain disimpan untuk ditampilkan.
    isi: ['text', 'image'].includes(jenis) ? null : k,
    order_sn: k.order_sn || sc.order_sn || null,
    item_id: k.item_id != null ? String(k.item_id) : sc.item_id != null ? String(sc.item_id) : null,
    dibuat: dariDetik(m.created_timestamp) || new Date(),
    kutip_id: m.quoted_msg?.message_id ? String(m.quoted_msg.message_id) : null,
  };
}

/** Memulangkan pesan pembeli yang baru pertama kali tersimpan (bukan pembaruan). */
async function simpanPesan(shopId, conv, daftar) {
  const baru = [];
  for (const m of daftar) {
    if (!m?.message_id) continue;
    const p = petakanPesan(shopId, m);
    const [r] = await q(`
      INSERT INTO chat_pesan (platform, shop_id, conversation_id, message_id, dari_pembeli, jenis, status,
        sumber, teks, media, isi, order_sn, item_id, dibuat, kutip_id)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
      ON CONFLICT (platform, shop_id, message_id) DO UPDATE SET
        status = EXCLUDED.status, sumber = EXCLUDED.sumber, kutip_id = EXCLUDED.kutip_id,
        teks = CASE WHEN chat_pesan.isi_dibersihkan IS NULL THEN EXCLUDED.teks ELSE chat_pesan.teks END,
        media = CASE WHEN chat_pesan.isi_dibersihkan IS NULL THEN EXCLUDED.media ELSE chat_pesan.media END,
        -- isi.anggota (isi bundle_message, lihat lengkapiBundle) dipertahankan saat sinkron ulang.
        isi = CASE WHEN chat_pesan.isi_dibersihkan IS NOT NULL THEN chat_pesan.isi
                   WHEN chat_pesan.isi ? 'anggota' AND EXCLUDED.isi IS NOT NULL
                     THEN EXCLUDED.isi || jsonb_build_object('anggota', chat_pesan.isi->'anggota')
                   ELSE EXCLUDED.isi END
      RETURNING (xmax = 0) AS baru`,
      [PLATFORM, String(shopId), conv, p.message_id, p.dari_pembeli, p.jenis, p.status, p.sumber,
       p.teks, p.media ? JSON.stringify(p.media) : null, p.isi ? JSON.stringify(p.isi) : null,
       p.order_sn, p.item_id, p.dibuat, p.kutip_id]);
    if (r?.baru && p.dari_pembeli && p.jenis !== 'notification') baru.push(p);
  }
  return baru;
}

// Pesan lama yang baru tertarik (sinkron pertama, toko baru terhubung) tidak dinotifikasi.
const NOTIF_MAKS_UMUR_MS = 15 * 60 * 1000;

export async function notifBaru(shopId, conv, baru, platform = PLATFORM) {
  const segar = baru.filter((p) => Date.now() - new Date(p.dibuat).getTime() <= NOTIF_MAKS_UMUR_MS)
    .sort((a, b) => new Date(a.dibuat) - new Date(b.dibuat));
  if (!segar.length) return;
  try {
    const { notifPesanPembeli } = await import('./chat-notif');
    await notifPesanPembeli(shopId, conv, segar, platform);
  } catch (e) {
    console.error(`[notif] ${e.message}`);
  }
}

/** Balasan manusia dari toko: bukan otomatis Shopee, bukan chatbot, bukan pesan sistem. */
export const SQL_BALASAN_MANUSIA = `NOT s.dari_pembeli
  AND COALESCE(s.status, '') NOT IN ('auto_reply', 'offwork_autoreply')
  AND COALESCE(s.sumber, '') NOT IN ('chatbot', 'server', 'crm', 'proactive_update')
  AND COALESCE(s.jenis, '') NOT IN ('notification', 'crm_order_rate')`;

export async function hitungMenunggu(shopId, conv, platform = PLATFORM) {
  await q(`
    UPDATE chat_percakapan c SET menunggu_sejak = (
      SELECT MIN(p.dibuat) FROM chat_pesan p
       WHERE p.platform = c.platform AND p.shop_id = c.shop_id AND p.conversation_id = c.conversation_id
         AND p.dari_pembeli AND COALESCE(p.jenis, '') <> 'notification'
         AND p.dibuat > COALESCE((
           SELECT MAX(s.dibuat) FROM chat_pesan s
            WHERE s.platform = c.platform AND s.shop_id = c.shop_id AND s.conversation_id = c.conversation_id
              AND ${SQL_BALASAN_MANUSIA}), '-infinity'::timestamptz))
     WHERE c.platform = $1 AND c.shop_id = $2 AND c.conversation_id = $3`,
    [platform, String(shopId), conv]);
}

/**
 * Cocokkan kiriman yang belum pasti dengan pesan yang benar-benar ada di Shopee.
 * Kiriman 'proses' yang menggantung lebih dari 10 menit (server mati di
 * tengah jalan) diturunkan ke belum_pasti, bukan gagal: bisa jadi sudah sampai.
 */
export async function cocokkanKirim(shopId, conv, platform = PLATFORM) {
  const kunci = [platform, String(shopId), conv];
  await q(`UPDATE chat_kirim SET status = 'belum_pasti', galat = COALESCE(galat, 'Proses terputus sebelum marketplace menjawab')
            WHERE platform = $1 AND shop_id = $2 AND conversation_id = $3
              AND status = 'proses' AND dibuat < now() - interval '10 minutes'`, kunci);
  const tunggu = await q(`SELECT * FROM chat_kirim WHERE platform = $1 AND shop_id = $2 AND conversation_id = $3
                            AND status = 'belum_pasti' ORDER BY dibuat`, kunci);
  for (const k of tunggu) {
    const cocok = await one(`
      SELECT p.message_id FROM chat_pesan p
       WHERE p.platform = $1 AND p.shop_id = $2 AND p.conversation_id = $3 AND NOT p.dari_pembeli
         AND p.jenis = $4 AND p.dibuat BETWEEN $5::timestamptz - interval '2 minutes'
                                          AND $5::timestamptz + interval '30 minutes'
         AND (($4 = 'text' AND p.teks = $6) OR ($4 = 'image' AND p.media->>'url' = $7)
              OR ($4 = 'item' AND p.item_id = $8) OR ($4 = 'order' AND p.order_sn = $9))
         AND NOT EXISTS (SELECT 1 FROM chat_kirim x WHERE x.message_id = p.message_id)
       ORDER BY p.dibuat LIMIT 1`, [...kunci, k.jenis, k.dibuat, k.teks, k.gambar_url, k.item_id, k.order_sn]);
    if (cocok) {
      await q(`UPDATE chat_kirim SET status = 'terkirim', message_id = $2, selesai = now(),
                      galat = 'Dipastikan terkirim dari daftar pesan' WHERE kunci = $1`, [k.kunci, cocok.message_id]);
    }
  }
  // Pesan kiriman NSC yang baru masuk lewat sinkron diberi nama pengirimnya.
  await q(`UPDATE chat_pesan p SET dikirim_oleh = k.oleh FROM chat_kirim k
            WHERE k.message_id = p.message_id AND k.platform = p.platform AND k.shop_id = p.shop_id
              AND p.platform = $1 AND p.shop_id = $2 AND p.conversation_id = $3
              AND p.dikirim_oleh IS NULL AND k.oleh IS NOT NULL`, kunci);
}

/**
 * Muat satu halaman pesan (25, bawaan Shopee). Tanpa `offset` = halaman
 * terbaru; dengan `offset` = pesan yang lebih lama dari message_id itu.
 */
export async function muatPesan(shopId, conv, { offset = null } = {}) {
  if (!ANGKA.test(String(conv))) throw new Error('conversation_id tidak sah');
  const params = { conversation_id: String(conv) };
  if (offset) params.offset = String(offset);
  const r = await baca(EP.chatPesan, shopId, params);
  const daftar = Array.isArray(r.messages) ? r.messages : [];
  const baru = await simpanPesan(shopId, String(conv), daftar);
  await lengkapiBundle(shopId, String(conv), daftar);

  const ukuran = Number(r.page_result?.page_size) || daftar.length;
  const next = r.page_result?.next_offset ? String(r.page_result.next_offset) : null;
  // Halaman terakhir terbukti pulang dengan page_size di bawah 25.
  const habis = !daftar.length || ukuran < 25 || !next || next === String(offset || '');
  if (offset) {
    await q(`UPDATE chat_percakapan SET pesan_tertua_habis = $4
              WHERE platform = $1 AND shop_id = $2 AND conversation_id = $3`,
      [PLATFORM, String(shopId), String(conv), habis]);
  } else {
    await q(`UPDATE chat_percakapan SET pesan_dimuat_id = terakhir_id,
                    pesan_tertua_habis = pesan_tertua_habis OR $4
              WHERE platform = $1 AND shop_id = $2 AND conversation_id = $3`,
      [PLATFORM, String(shopId), String(conv), habis]);
  }
  await hitungMenunggu(shopId, String(conv));
  await cocokkanKirim(shopId, String(conv));
  if (!offset) await notifBaru(shopId, String(conv), baru);
  return { jumlah: daftar.length, habis };
}

/**
 * bundle_message (sesi FAQ/Chatbot Shopee) hanya membawa content.messages:
 * daftar message_id yang isinya TIDAK ikut di riwayat get_message biasa.
 * Isinya diambil lewat get_message dengan message_id_list (parameter resmi di
 * docs/shopee-chat/sellerchat-get_message.md), lalu disimpan sebagai
 * isi.anggota di baris bundle itu sendiri — bukan baris chat_pesan baru —
 * supaya hitungan "Belum dibalas", urutan, dan notifikasi tidak berubah.
 * Hanya pesan yang message_id-nya memang diminta yang dipakai. Gagal = diam;
 * halaman tetap menampilkan keterangan "lihat di Seller Centre".
 */
async function lengkapiBundle(shopId, conv, daftar) {
  for (const m of daftar) {
    if (m?.message_type !== 'bundle_message') continue;
    const ids = (Array.isArray(m.content?.messages) ? m.content.messages : []).map(String).filter((x) => ANGKA.test(x));
    if (!ids.length) continue;
    const ada = await one(`SELECT 1 FROM chat_pesan WHERE platform = $1 AND shop_id = $2 AND message_id = $3
                            AND isi ? 'anggota'`, [PLATFORM, String(shopId), String(m.message_id)]);
    if (ada) continue;
    try {
      const r = await baca(EP.chatPesan, shopId, {
        conversation_id: String(conv), message_id_list: ids.join(','),
        page_size: String(Math.min(60, Math.max(ids.length, 1))),
      });
      const diminta = new Set(ids);
      const anggota = (Array.isArray(r.messages) ? r.messages : [])
        .filter((x) => diminta.has(String(x?.message_id)))
        .map((x) => {
          const p = petakanPesan(shopId, x);
          const k = x.content || {};
          // Jenis FAQ bisa menaruh teksnya di field lain (preview_text); ambil yang ada.
          const teks = p.teks || k.preview_text || null;
          return { message_id: p.message_id, dari_pembeli: p.dari_pembeli, jenis: p.jenis, sumber: p.sumber,
                   teks: teks != null ? String(teks) : null, dibuat: p.dibuat };
        })
        .sort((a, b) => new Date(a.dibuat) - new Date(b.dibuat));
      if (!anggota.length) continue;
      await q(`UPDATE chat_pesan SET isi = COALESCE(isi, '{}'::jsonb) || jsonb_build_object('anggota', $4::jsonb)
                WHERE platform = $1 AND shop_id = $2 AND message_id = $3 AND isi_dibersihkan IS NULL`,
        [PLATFORM, String(shopId), String(m.message_id), JSON.stringify(anggota)]);
    } catch { /* isi bundle hanya pelengkap tampilan */ }
  }
}

/** Halaman pesan yang lebih lama dari pesan tertua yang sudah tersimpan. */
export async function muatPesanLama(shopId, conv) {
  const tertua = await one(`SELECT message_id FROM chat_pesan
                             WHERE platform = $1 AND shop_id = $2 AND conversation_id = $3
                             ORDER BY dibuat ASC, message_id ASC LIMIT 1`, [PLATFORM, String(shopId), String(conv)]);
  return muatPesan(shopId, conv, { offset: tertua?.message_id || null });
}

/**
 * Pembaruan ringan selama halaman /chat terbuka. Kunci giliran di database
 * membuat beberapa tab dan beberapa CS tetap menghasilkan satu tarikan per
 * toko per `jedaDetik`.
 */
export async function segarkanToko(shopId, { jedaDetik = 60, maksPesan = 5 } = {}) {
  const s = String(shopId);
  await q(`INSERT INTO chat_sinkron (platform, shop_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [PLATFORM, s]);
  const giliran = await one(`
    UPDATE chat_sinkron c SET last_run = now()
      FROM (SELECT last_run AS lama FROM chat_sinkron WHERE platform = $1 AND shop_id = $2) o
     WHERE c.platform = $1 AND c.shop_id = $2
       AND (c.last_run IS NULL OR c.last_run < now() - make_interval(secs => $3))
    RETURNING o.lama AS sebelumnya`,
    [PLATFORM, s, jedaDetik]);
  if (!giliran) return { dilewati: true, berubah: 0 };

  try {
    const n = await belumDibaca(s);
    await tidur(JEDA_MS);
    // Sinkron pertama menarik 4 halaman (100 percakapan); berikutnya 1 halaman cukup.
    const berubah = await sinkronDaftar(s, { halamanMaks: giliran.sebelumnya ? 2 : 4 });
    for (const conv of berubah.slice(0, maksPesan)) {
      await tidur(JEDA_MS);
      await muatPesan(s, conv);
    }
    await q(`UPDATE chat_sinkron SET belum_dibaca = $3, galat = NULL WHERE platform = $1 AND shop_id = $2`, [PLATFORM, s, n]);
    return { dilewati: false, berubah: berubah.length, belumDibaca: n };
  } catch (e) {
    await q(`UPDATE chat_sinkron SET galat = $3 WHERE platform = $1 AND shop_id = $2`,
      [PLATFORM, s, String(e.message).slice(0, 400)]).catch(() => {});
    throw e;
  }
}

/**
 * Tarikan karena webchat_push: halaman teratas daftar percakapan (menangkap
 * percakapan baru dan jumlah belum dibaca), lalu pesan percakapan yang disebut
 * push. Isi push sendiri tidak disimpan; get_message tetap sumber datanya.
 */
export async function tarikKarenaPush(shopId, convs) {
  // Push bisa tiba sesaat setelah deploy, sebelum halaman mana pun menjalankan migrasi.
  await ensureSchema();
  const s = String(shopId);
  const berubah = await sinkronDaftar(s, { halamanMaks: 1 });
  const muat = [...new Set([...convs.filter((c) => ANGKA.test(c)), ...berubah])].slice(0, 8);
  for (const conv of muat) {
    await tidur(JEDA_MS);
    await muatPesan(s, conv);
  }
  await q(`INSERT INTO chat_sinkron (platform, shop_id, push_terakhir) VALUES ($1, $2, now())
            ON CONFLICT (platform, shop_id) DO UPDATE SET push_terakhir = now(), galat = NULL`, [PLATFORM, s]);
  return { dimuat: muat.length };
}

/**
 * Segarkan semua toko Shopee aktif, yang paling lama tidak ditarik lebih
 * dulu, sampai anggaran waktu habis. Dipakai halaman /chat (polling) dan
 * penjadwal (latar, supaya chat baru terlihat walau /chat tidak dibuka).
 */
export async function segarkanSemua({ budgetMs = 40000, jedaDetik = 60, maksPesan = 5 } = {}) {
  const toko = await q(`
    SELECT s.shop_id::text AS shop_id, s.shop_name
      FROM shops s
      LEFT JOIN chat_sinkron c ON c.platform = $1 AND c.shop_id = s.shop_id::text
     WHERE s.status = 'active' AND COALESCE(s.platform, 'shopee') = 'shopee'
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

/**
 * Percakapan yang pesan terakhirnya dari pembeli dan belum dibalas manusia.
 * Kalau pesannya belum dimuat, pesan terakhir dari pembeli dianggap menunggu.
 *
 * Yang sudah menunggu lebih dari BATAS_MENUNGGU_HARI keluar dari hitungan
 * (tab "Belum dibalas", angka di menu, kartu statistik, notifikasi): chat
 * selama itu sudah lewat jendela balas marketplace (TikTok 7 hari) dan
 * hanya menimbun daftar. Percakapannya tetap ada di tab "Semua".
 */
export const BATAS_MENUNGGU_HARI = 7;
export const SQL_MENUNGGU = `((c.menunggu_sejak IS NOT NULL
  OR (c.pesan_dimuat_id IS DISTINCT FROM c.terakhir_id AND c.terakhir_dari_pembeli))
  AND COALESCE(c.menunggu_sejak, c.terakhir_waktu) > now() - interval '${BATAS_MENUNGGU_HARI} days')`;

/**
 * Waktu dan tingkat balas 7 hari, hitungan NSC dari pesan yang tersimpan
 * (bukan angka resmi Shopee). Satu "giliran" dimulai pesan pembeli yang
 * tidak didahului pesan pembeli lain yang belum dibalas; selesai pada
 * balasan manusia pertama sesudahnya. Tingkat balas hanya menghitung
 * giliran yang sudah lewat 12 jam, supaya yang baru masuk tidak dihukum.
 */
export async function statistikBalas(shopId = null, platforms = [PLATFORM]) {
  const nilai = [platforms];
  let toko = `AND s.shop_id IN (SELECT t.shop_id FROM toko_semua t WHERE t.platform = s.platform AND t.status = 'active')`;
  if (shopId) { nilai.push(String(shopId)); toko = 'AND s.shop_id = $2'; }
  return one(`
    WITH ev AS (
      SELECT s.platform, s.shop_id, s.conversation_id, s.dibuat, CASE WHEN s.dari_pembeli THEN 'b' ELSE 't' END AS e
        FROM chat_pesan s
       WHERE s.platform = ANY($1) ${toko} AND s.dibuat > now() - interval '8 days'
         AND COALESCE(s.status, '') <> 'tersembunyi'
         AND ((s.dari_pembeli AND COALESCE(s.jenis, '') <> 'notification') OR (${SQL_BALASAN_MANUSIA}))
    ), urut AS (
      SELECT ev.*, LAG(e) OVER (PARTITION BY platform, shop_id, conversation_id ORDER BY dibuat) AS sebelum FROM ev
    ), mulai AS (
      SELECT u.dibuat,
             (SELECT MIN(t.dibuat) FROM ev t WHERE t.e = 't' AND t.platform = u.platform AND t.shop_id = u.shop_id
                 AND t.conversation_id = u.conversation_id AND t.dibuat > u.dibuat) AS dibalas
        FROM urut u
       WHERE u.e = 'b' AND (u.sebelum IS NULL OR u.sebelum = 't') AND u.dibuat > now() - interval '7 days'
    )
    SELECT COUNT(*)::int AS giliran,
           COUNT(*) FILTER (WHERE dibuat < now() - interval '12 hours')::int AS layak,
           COUNT(*) FILTER (WHERE dibuat < now() - interval '12 hours'
                              AND dibalas <= dibuat + interval '12 hours')::int AS tepat,
           percentile_cont(0.5) WITHIN GROUP (ORDER BY EXTRACT(EPOCH FROM dibalas - dibuat))
             FILTER (WHERE dibalas IS NOT NULL) AS median_detik
      FROM mulai`, nilai);
}

let tahanMenunggu = { pada: 0, nilai: null };
/** Jumlah pembeli menunggu balasan, ditahan 20 detik karena dibaca di setiap halaman. */
export async function jumlahMenunggu() {
  if (tahanMenunggu.nilai !== null && Date.now() - tahanMenunggu.pada < 20000) return tahanMenunggu.nilai;
  const r = await one(`
    SELECT COUNT(*)::int AS n FROM chat_percakapan c
      JOIN toko_semua s ON s.platform = c.platform AND s.shop_id = c.shop_id AND s.status = 'active'
     WHERE c.platform = ANY($1) AND ${SQL_MENUNGGU}`, [PLATFORM_SEMUA]);
  tahanMenunggu = { pada: Date.now(), nilai: r?.n || 0 };
  return tahanMenunggu.nilai;
}

/**
 * Sidik daftar percakapan toko aktif. Halaman /chat memuat ulang kalau sidik
 * ini berbeda dari saat dirender, termasuk perubahan dari push dan penjadwal.
 */
export async function jejakChat() {
  const r = await one(`
    SELECT COUNT(*)::int AS n, MAX(c.terakhir_waktu) AS w, MAX(c.menunggu_sejak) AS ms,
           COALESCE(SUM(c.belum_dibaca), 0)::int AS b,
           COUNT(*) FILTER (WHERE ${SQL_MENUNGGU})::int AS m,
           COUNT(*) FILTER (WHERE c.pesan_dimuat_id = c.terakhir_id)::int AS d
      FROM chat_percakapan c
     WHERE c.platform = ANY($1)
       AND c.shop_id IN (SELECT t.shop_id FROM toko_semua t WHERE t.platform = c.platform AND t.status = 'active')`, [PLATFORM_SEMUA]);
  if (!r) return '';
  const t = (d) => (d ? new Date(d).getTime() : 0);
  return [r.n, t(r.w), t(r.ms), r.b, r.m, r.d].join('.');
}

// ── Tandai dibaca ──────────────────────────────────────────────

/**
 * read_conversation: MENGUBAH status di Shopee (tanda baca terlihat di Seller
 * Centre). Metodenya POST sesuai dokumentasi dan belum terbukti; kalau
 * ditolak, kegagalannya dilaporkan, tidak dicoba dengan metode lain.
 */
export async function tandaiDibaca(shopId, conv) {
  const c = await one(`SELECT terakhir_id, belum_dibaca FROM chat_percakapan
                        WHERE platform = $1 AND shop_id = $2 AND conversation_id = $3`,
    [PLATFORM, String(shopId), String(conv)]);
  if (!c) throw new Error('Percakapan tidak ditemukan');
  if (!c.belum_dibaca) return { dilewati: true };
  if (!ANGKA.test(String(conv)) || !ANGKA.test(String(c.terakhir_id || ''))) throw new Error('ID pesan tidak sah');
  pastikanShopee();
  const token = await tokenHidup(Number(shopId));
  await call(EP.chatTandaiBaca, {
    accessToken: token, shopId: Number(shopId),
    bodyMentah: `{"conversation_id":${conv},"last_read_message_id":"${c.terakhir_id}"}`,
  });
  await q(`UPDATE chat_percakapan SET belum_dibaca = 0, terakhir_dibaca_id = terakhir_id
            WHERE platform = $1 AND shop_id = $2 AND conversation_id = $3`, [PLATFORM, String(shopId), String(conv)]);
  cacheBelum.delete(String(shopId));
  return { ok: true };
}

// ── Kirim balasan ──────────────────────────────────────────────

export const GAMBAR_MAKS = 10 * 1024 * 1024;
export const GAMBAR_TIPE = ['image/jpeg', 'image/png', 'image/gif'];
export const VIDEO_MAKS = 30 * 1024 * 1024;
const VIDEO_TUNGGU_MS = 75000;
export const KUNCI_SAH = /^[A-Za-z0-9-]{16,64}$/;

const SN_SAH = /^[A-Za-z0-9]{6,32}$/;

/**
 * Kartu produk harus produk toko ini. Kartu pesanan harus pesanan pembeli
 * ini (atau sudah disebut di percakapan ini): pesanan pembeli lain berisi
 * alamat dan data pribadi orang lain.
 */
async function periksaKartu(shopId, conv, pembeliId, kartu) {
  if (kartu.jenis === 'item') {
    const id = String(kartu.itemId || '');
    if (!ANGKA.test(id) || id.length > 20) throw new Error('item_id tidak sah');
    const p = await one(`SELECT name FROM products WHERE shop_id = $1 AND item_id::text = $2`, [Number(shopId), id]);
    if (!p) throw new Error('Produk tidak ditemukan di toko ini');
    return { jenis: 'item', itemId: id, label: `[Kartu produk] ${p.name || id}` };
  }
  if (kartu.jenis === 'order') {
    const sn = String(kartu.orderSn || '');
    if (!SN_SAH.test(sn)) throw new Error('No. pesanan tidak sah');
    const o = await one(`
      SELECT o.order_sn FROM orders o
       WHERE o.shop_id = $1 AND o.order_sn = $2
         AND (($3::text IS NOT NULL AND o.pembeli_id = $3)
              OR EXISTS (SELECT 1 FROM chat_pesan p WHERE p.platform = $4 AND p.shop_id = $5
                            AND p.conversation_id = $6 AND p.order_sn = o.order_sn))`,
      [Number(shopId), sn, pembeliId || null, PLATFORM, String(shopId), String(conv)]);
    if (!o) throw new Error('Pesanan ini bukan milik pembeli di percakapan ini');
    return { jenis: 'order', orderSn: sn, label: `[Kartu pesanan] ${sn}` };
  }
  throw new Error('Jenis kartu tidak dikenal');
}

/**
 * Pilihan kartu untuk satu percakapan: produk toko (dicari nama/SKU) dan
 * pesanan pembeli ini saja.
 */
export async function pilihanKartu(shopId, conv, { cari = '' } = {}) {
  const c = await one(`SELECT pembeli_id FROM chat_percakapan WHERE platform = $1 AND shop_id = $2 AND conversation_id = $3`,
    [PLATFORM, String(shopId), String(conv)]);
  if (!c) throw new Error('Percakapan tidak ditemukan');
  const kata = String(cari || '').trim().slice(0, 60);
  const produk = await q(`
    SELECT p.item_id::text AS item_id, p.name, p.item_sku, p.image_url, p.status,
           MIN(m.price) AS harga_min, MAX(m.price) AS harga_max, SUM(m.stock)::int AS stok
      FROM products p LEFT JOIN product_models m ON m.product_id = p.id
     WHERE p.shop_id = $1 AND COALESCE(p.status, 'NORMAL') = 'NORMAL'
       AND ($2 = '' OR p.name ILIKE '%' || $2 || '%' OR p.item_sku ILIKE '%' || $2 || '%'
            OR m.model_sku ILIKE '%' || $2 || '%' OR p.item_id::text = $2)
     GROUP BY p.id ORDER BY p.name LIMIT 20`, [Number(shopId), kata]);
  const pesanan = await q(`
    SELECT o.order_sn, o.status, o.created_time,
           (SELECT string_agg(i.qty || '× ' || i.item_name, ', ') FROM order_items i WHERE i.order_id = o.id) AS isi
      FROM orders o
     WHERE o.shop_id = $1
       AND (($2::text IS NOT NULL AND o.pembeli_id = $2)
            OR o.order_sn IN (SELECT p.order_sn FROM chat_pesan p WHERE p.platform = $3 AND p.shop_id = $4
                                 AND p.conversation_id = $5 AND p.order_sn IS NOT NULL))
     ORDER BY o.created_time DESC NULLS LAST LIMIT 10`,
    [Number(shopId), c.pembeli_id || null, PLATFORM, String(shopId), String(conv)]);
  return { produk, pesanan };
}

/**
 * Unggah video lalu tunggu Shopee selesai memprosesnya (status "reported" → "successful").
 * Belum ada yang sampai ke pembeli di tahap ini, jadi setiap kegagalan aman diulang.
 */
async function unggahVideo(video, token, shopId) {
  const u = await callMultipart(EP.chatUnggahVideo, {
    bytes: video.bytes, namaBerkas: video.nama || 'video.mp4', tipe: video.tipe, field: 'file',
    accessToken: token, shopId: Number(shopId),
  });
  const vid = String(u.response?.vid ?? '');
  if (!vid) throw new Error('Shopee tidak memulangkan vid');

  const batas = Date.now() + VIDEO_TUNGGU_MS;
  let r = {};
  while (Date.now() < batas) {
    await tidur(2000);
    const j = await call(EP.chatHasilVideo, { params: { vid }, accessToken: token, shopId: Number(shopId) });
    r = j.response || {};
    if (r.status === 'successful') break;
    if (r.status === 'failed') throw new Error('Shopee gagal memproses video');
  }
  if (r.status !== 'successful') throw new Error('Shopee belum selesai memproses video. Coba kirim lagi sebentar lagi');
  if (!r.video) throw new Error('Shopee tidak memulangkan URL video');

  const detik = Math.min(Math.max(Math.round(Number(r.duration || 0) / 1000), 1), 180);
  // send_message meminta vid int32; ditulis sebagai angka mentah bila berupa angka.
  const vidJson = /^\d+$/.test(vid) ? vid : JSON.stringify(vid);
  const sisa = JSON.stringify({
    video_url: r.video, thumb_url: r.thumbnail || '', thumb_width: Number(r.width) || 0,
    thumb_height: Number(r.height) || 0, duration_seconds: detik,
  }).slice(1);
  return {
    konten: `{"vid":${vidJson},${sisa}`,
    media: { video: r.video, thumb: r.thumbnail || null, durasi: detik },
  };
}

/**
 * Kirim satu balasan teks, gambar, video, kartu produk, atau kartu pesanan.
 *
 * TIDAK BISA DITARIK: pesan langsung sampai ke pembeli. Pengamannya:
 *   1. `kunci` dari browser dicatat dulu dengan indeks unik. Kunci yang sama
 *      tidak akan pernah sampai ke Shopee dua kali.
 *   2. Shopee membalas error → 'gagal', CS boleh kirim lagi (kunci baru).
 *   3. Timeout, gangguan jaringan, atau jawaban tak terbaca → 'belum_pasti'.
 *      Tidak dikirim ulang otomatis; cocokkanKirim() memastikannya dari
 *      get_message saat percakapan dimuat lagi.
 */
export async function kirimBalasan({ kunci, shopId, conv, teks = '', gambar = null, video = null, kartu = null, oleh = null }) {
  const isi = String(teks || '').trim();
  if (!KUNCI_SAH.test(String(kunci || ''))) throw new Error('Kunci kiriman tidak sah');
  if (!ANGKA.test(String(conv))) throw new Error('conversation_id tidak sah');
  if (!isi && !gambar && !video && !kartu) throw new Error('Balasan masih kosong');
  if ([isi, gambar, video, kartu].filter(Boolean).length > 1) throw new Error('Teks, gambar, video, dan kartu dikirim sebagai pesan terpisah');
  if (isi.length > BATAS_TEKS) throw new Error(`Teks lebih dari ${BATAS_TEKS} karakter (batas Shopee)`);
  if (gambar) {
    if (!GAMBAR_TIPE.includes(gambar.tipe)) throw new Error('Gambar harus JPG, PNG, atau GIF');
    if (gambar.bytes.length > GAMBAR_MAKS) throw new Error('Gambar lebih dari 10 MB');
  }
  if (video) {
    if (!String(video.tipe || '').startsWith('video/')) throw new Error('Berkas harus video');
    if (video.bytes.length > VIDEO_MAKS) throw new Error('Video lebih dari 30 MB');
  }
  const c = await one(`SELECT pembeli_user_id, pembeli_id FROM chat_percakapan
                        WHERE platform = $1 AND shop_id = $2 AND conversation_id = $3`,
    [PLATFORM, String(shopId), String(conv)]);
  if (!c) throw new Error('Percakapan tidak ditemukan');
  if (!ANGKA.test(String(c.pembeli_user_id || ''))) throw new Error('ID pembeli tidak sah');
  const kartuSah = kartu ? await periksaKartu(shopId, conv, c.pembeli_id, kartu) : null;

  // Token diambil SEBELUM kunci dicatat: kalau gagal, belum ada yang dikirim.
  pastikanShopee();
  const token = await tokenHidup(Number(shopId));
  const jenis = gambar ? 'image' : video ? 'video' : kartuSah ? kartuSah.jenis : 'text';
  const [baru] = await q(`
    INSERT INTO chat_kirim (kunci, platform, shop_id, conversation_id, jenis, teks, status, oleh, item_id, order_sn)
    VALUES ($1, $2, $3, $4, $5, $6, 'proses', $7, $8, $9)
    ON CONFLICT (kunci) DO NOTHING RETURNING kunci`,
    [kunci, PLATFORM, String(shopId), String(conv), jenis, isi || kartuSah?.label || null, oleh,
     kartuSah?.itemId || null, kartuSah?.orderSn || null]);
  if (!baru) {
    const ada = await one(`SELECT status, galat FROM chat_kirim WHERE kunci = $1`, [kunci]);
    return { duplikat: true, status: ada?.status, galat: ada?.galat || null };
  }

  const selesai = (status, extra = {}) => q(`
    UPDATE chat_kirim SET status = $2, message_id = $3, galat = $4, respons = $5, gambar_url = COALESCE($6, gambar_url),
                          selesai = now() WHERE kunci = $1`,
    [kunci, status, extra.messageId || null, extra.galat || null,
     extra.respons ? JSON.stringify(extra.respons) : null, extra.gambarUrl || null]);

  // item_id int64 ditulis sebagai angka mentah, sama seperti to_id.
  let konten = JSON.stringify({ text: isi });
  if (kartuSah?.itemId) konten = `{"item_id":${kartuSah.itemId}}`;
  if (kartuSah?.orderSn) konten = JSON.stringify({ order_sn: kartuSah.orderSn });
  let gambarUrl = null;
  if (gambar) {
    // Unggah belum mengirim apa pun ke pembeli, jadi kegagalannya pasti 'gagal'.
    try {
      const u = await callMultipart(EP.chatUnggahGambar, {
        bytes: gambar.bytes, namaBerkas: gambar.nama || 'gambar.jpg', tipe: gambar.tipe, field: 'file',
        accessToken: token, shopId: Number(shopId),
      });
      gambarUrl = u.response?.url || null;
      if (!gambarUrl) throw new Error('Shopee tidak memulangkan URL gambar');
    } catch (e) {
      await selesai('gagal', { galat: `Unggah gambar gagal: ${e.message}`, respons: e.respons });
      return { status: 'gagal', galat: `Unggah gambar gagal: ${e.message}` };
    }
    konten = JSON.stringify({ image_url: gambarUrl });
  }
  let mediaVideo = null;
  if (video) {
    try {
      const v = await unggahVideo(video, token, shopId);
      konten = v.konten;
      mediaVideo = v.media;
      gambarUrl = v.media.video;
    } catch (e) {
      await selesai('gagal', { galat: `Unggah video gagal: ${e.message}`, respons: e.respons });
      return { status: 'gagal', galat: `Unggah video gagal: ${e.message}` };
    }
  }

  let hasil;
  try {
    const json = await call(EP.chatKirim, {
      accessToken: token, shopId: Number(shopId), batasMs: 20000,
      bodyMentah: `{"to_id":${c.pembeli_user_id},"message_type":"${jenis}","content":${konten}}`,
    });
    hasil = json.response || {};
  } catch (e) {
    const status = e.belumPasti ? 'belum_pasti' : 'gagal';
    await selesai(status, { galat: e.message, respons: e.respons, gambarUrl });
    await log('chat', `Kirim chat ${status}: ${e.message}`, { shopId: Number(shopId), ok: false,
      detail: { conversation_id: String(conv), kunci } });
    return { status, galat: e.message };
  }

  const messageId = hasil.message_id ? String(hasil.message_id) : null;
  if (!messageId) {
    // Shopee menjawab tanpa message_id: kemungkinan terkirim, tapi tidak bisa dibuktikan.
    await selesai('belum_pasti', { galat: 'Shopee menjawab tanpa message_id', respons: hasil, gambarUrl });
    return { status: 'belum_pasti', galat: 'Shopee menjawab tanpa message_id' };
  }
  await selesai('terkirim', { messageId, respons: hasil, gambarUrl });
  const dibuat = dariDetik(hasil.created_timestamp) || new Date();
  await q(`
    INSERT INTO chat_pesan (platform, shop_id, conversation_id, message_id, dari_pembeli, jenis, status,
      sumber, teks, media, dibuat, dikirim_oleh, item_id, order_sn)
    VALUES ($1,$2,$3,$4,false,$5,'normal','openapi',$6,$7,$8,$9,$10,$11)
    ON CONFLICT (platform, shop_id, message_id) DO UPDATE SET dikirim_oleh = EXCLUDED.dikirim_oleh`,
    [PLATFORM, String(shopId), String(conv), messageId, jenis, isi || null,
     mediaVideo ? JSON.stringify(mediaVideo) : gambarUrl ? JSON.stringify({ url: gambarUrl }) : null, dibuat, oleh,
     kartuSah?.itemId || null, kartuSah?.orderSn || null]);
  await q(`UPDATE chat_percakapan SET menunggu_sejak = NULL, terakhir_waktu = GREATEST(terakhir_waktu, $4),
                  terakhir_teks = $5, terakhir_jenis = $6, terakhir_dari_pembeli = false
            WHERE platform = $1 AND shop_id = $2 AND conversation_id = $3`,
    [PLATFORM, String(shopId), String(conv), dibuat, isi || (kartuSah || video ? `[${labelJenis(jenis)}]` : '[Gambar]'), jenis]);
  await log('chat', `Balas chat ${conv}: ${(isi || kartuSah?.label || (video ? '[video]' : '[gambar]')).slice(0, 120)}`,
    { shopId: Number(shopId), detail: { conversation_id: String(conv), message_id: messageId } });
  return { status: 'terkirim', messageId };
}

// ── Privasi ────────────────────────────────────────────────────

/**
 * Isi pesan dikosongkan setelah 90 hari (SIMPAN_PRIBADI_HARI). Username dan
 * metadata waktu tetap, supaya waktu balas dan riwayat pelanggan tetap bisa
 * dihitung.
 */
export async function bersihkanChat() {
  const hari = Math.max(Number(process.env.SIMPAN_PRIBADI_HARI) || 90, 1);
  const pesan = await q(`
    UPDATE chat_pesan SET teks = NULL, media = NULL, isi = NULL, isi_dibersihkan = now()
     WHERE isi_dibersihkan IS NULL AND dibuat < now() - make_interval(days => $1)
    RETURNING message_id`, [hari]);
  await q(`UPDATE chat_kirim SET teks = NULL, gambar_url = NULL, respons = NULL
            WHERE dibuat < now() - make_interval(days => $1)
              AND (teks IS NOT NULL OR gambar_url IS NOT NULL OR respons IS NOT NULL)`, [hari]);
  await q(`UPDATE chat_percakapan SET terakhir_teks = NULL
            WHERE terakhir_teks IS NOT NULL AND terakhir_waktu < now() - make_interval(days => $1)`, [hari]);
  return { pesan: pesan.length, hari };
}
