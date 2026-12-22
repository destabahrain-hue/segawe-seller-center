import { q, log } from './db';
import { call, tidur } from './shopee';
import { EP, JEDA_MS } from './endpoints';
import { tokenHidup } from './tokens';
import { sidikPembeli } from './pembeli';

/**
 * ── Ulasan produk: menarik komentar pembeli dari Shopee ──
 *
 * Sumbernya v2.product.get_comment. Parameter dan bentuk balasan disalin
 * dari halaman dokumentasi Shopee (24 Nov 2026), bukan tebakan:
 *
 *   params  : cursor (WAJIB, permintaan pertama string kosong), page_size
 *             (WAJIB, 1–100), item_id (opsional), comment_id (opsional)
 *   balasan : response.item_comment_list[] { comment_id, comment,
 *             buyer_username, order_sn, item_id, rating_star, editable,
 *             hidden, create_time, model_id_list[], media { image_url_list[],
 *             video_url_list[] }, comment_reply { reply, hidden, create_time } }
 *             + response.more + response.next_cursor
 *
 * ── TIGA HAL YANG MEMBENTUK MODUL INI ──
 *
 * 1. `cursor` wajib dikirim walau kosong. lib/shopee.js membuang parameter
 *    bernilai '' kecuali disebut di kosongBoleh — tanpa itu Shopee menolak
 *    dengan "cursor is a required field" padahal kita merasa sudah mengirim.
 *
 * 2. SHOPEE MEMOTONG HASIL. Dokumentasinya sendiri menulis "get up to 1000
 *    comments" di satu tempat dan "only respond 500 comments at most" di
 *    tempat lain, dan `more` TETAP true saat batas itu tercapai. Toko yang
 *    ulasannya ribuan tidak akan pernah habis lewat satu sapuan toko.
 *    Karena itu ada DUA tingkat sapuan:
 *      - sapuan TOKO (tanpa item_id) tiap jam;
 *      - kalau sapuan toko terpotong, sapuan PER PRODUK (dengan item_id)
 *        bergilir, supaya riwayat tiap produk ikut terambil.
 *    Produk yang ulasannya sendiri melewati batas tetap terpotong — itu
 *    ditandai dan ditampilkan apa adanya di halaman, tidak disembunyikan.
 *
 * 3. URUTAN BALASAN TIDAK DIDOKUMENTASIKAN. Kalau Shopee memulangkan
 *    terlama-dulu, sapuan toko yang terpotong tidak pernah sampai ke ulasan
 *    terbaru. Urutannya dideteksi dari data (create_time baris pertama vs
 *    terakhir) dan disimpan; toko yang ternyata terlama-dulu disapu per
 *    produk tiap hari, bukan tiap minggu.
 *
 * Nama field balasan penjual tidak konsisten di dokumentasi: tabel
 * parameternya menulis `comment_reply`, contoh JSON-nya menulis `cmt_reply`.
 * Keduanya dibaca.
 *
 * buyer_username TIDAK disimpan. Yang disimpan hanya sidik pembeli (sama
 * dengan pesanan), supaya ulasan tetap bisa dikaitkan ke pelanggan tanpa
 * menambah satu tempat lagi yang menyimpan data pribadi.
 */

/** Dokumentasi mengizinkan sampai 100, tapi get_return_list pernah
 *  memulangkan nol baris diam-diam pada 100. 50 terbukti aman di sana. */
const UKURAN = 50;
/** Pagar per sapuan: 25 x 50 = 1.250 baris, di atas batas Shopee sendiri. */
const MAKS_HALAMAN = 25;
/** Sapuan toko diulang paling cepat sejam sekali. */
const JEDA_TOKO_MENIT = 55;

const wkt = (detik) => (Number(detik) > 0 ? new Date(Number(detik) * 1000).toISOString() : null);
const daftar = (x) => (Array.isArray(x) ? x : []);

/** Simpan satu ulasan. Balasan mentah ikut disimpan TANPA username.
 *  Memulangkan true kalau ulasannya BARU (belum pernah tersimpan) —
 *  sapuan toko dan sapuan produk membaca ulasan yang sama, jadi jumlah
 *  baris yang dibaca bukan jumlah ulasan yang bertambah. */
async function simpanUlasan(shopId, c) {
  const balas = c.comment_reply || c.cmt_reply || null;
  const media = c.media || {};
  const { buyer_username: username, ...tanpaNama } = c;
  const [r] = await q(`
    INSERT INTO ulasan (
      shop_id, comment_id, item_id, order_sn, rating, komentar, pembeli_id,
      model_ids, gambar, video, editable, tersembunyi, dibuat,
      balasan, balasan_waktu, balasan_tersembunyi, mentah, fetched_at)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9::jsonb,$10::jsonb,$11,$12,$13,
            $14,$15,$16,$17::jsonb, now())
    ON CONFLICT (shop_id, comment_id) DO UPDATE SET
      item_id = COALESCE(EXCLUDED.item_id, ulasan.item_id),
      order_sn = COALESCE(EXCLUDED.order_sn, ulasan.order_sn),
      rating = EXCLUDED.rating,
      komentar = EXCLUDED.komentar,
      pembeli_id = COALESCE(ulasan.pembeli_id, EXCLUDED.pembeli_id),
      model_ids = EXCLUDED.model_ids,
      gambar = EXCLUDED.gambar,
      video = EXCLUDED.video,
      editable = EXCLUDED.editable,
      tersembunyi = EXCLUDED.tersembunyi,
      dibuat = COALESCE(EXCLUDED.dibuat, ulasan.dibuat),
      -- COALESCE: balasan yang baru dikirim dari NSC tidak boleh terhapus
      -- oleh sapuan yang datanya dari Shopee belum ikut diperbarui.
      balasan = COALESCE(EXCLUDED.balasan, ulasan.balasan),
      balasan_waktu = COALESCE(EXCLUDED.balasan_waktu, ulasan.balasan_waktu),
      balasan_tersembunyi = COALESCE(EXCLUDED.balasan_tersembunyi, ulasan.balasan_tersembunyi),
      mentah = EXCLUDED.mentah,
      fetched_at = now()
    RETURNING (xmax = 0) AS baru`,
    [
      shopId, String(c.comment_id),
      Number(c.item_id) > 0 ? Number(c.item_id) : null,
      c.order_sn || null,
      Number.isFinite(Number(c.rating_star)) ? Number(c.rating_star) : null,
      (c.comment || '').trim() || null,
      sidikPembeli(shopId, username),
      JSON.stringify(daftar(c.model_id_list).map((x) => String(x))),
      JSON.stringify(daftar(media.image_url_list)),
      JSON.stringify(daftar(media.video_url_list)),
      c.editable || null,
      c.hidden ?? null,
      wkt(c.create_time),
      (balas?.reply || '').trim() || null,
      wkt(balas?.create_time),
      balas ? (balas.hidden ?? null) : null,
      JSON.stringify(tanpaNama),
    ]);
  return !!r?.baru;
}

/** Satu halaman. `cursor` kosong tetap dikirim — lihat catatan di kepala. */
async function tarikHalaman(shopId, token, itemId, cursor) {
  const json = await call(EP.ulasanList, {
    accessToken: token, shopId,
    params: { cursor, page_size: UKURAN, item_id: itemId || undefined },
    kosongBoleh: ['cursor'],
  });
  const r = json.response || {};
  return {
    baris: daftar(r.item_comment_list),
    more: !!r.more,
    lanjut: r.next_cursor === undefined || r.next_cursor === null ? '' : String(r.next_cursor),
  };
}

/**
 * Sapu satu unit: seluruh toko (itemId = 0) atau satu produk.
 *
 * Berhenti karena salah satu dari empat hal, dan tiga di antaranya berarti
 * TERPOTONG (masih ada ulasan yang tidak terambil):
 *   - more:false                        → tuntas
 *   - more:true tapi kursor tidak maju  → terpotong (batas Shopee)
 *   - halaman tanpa comment_id baru     → terpotong (Shopee memutar halaman)
 *   - pagar MAKS_HALAMAN                → terpotong
 */
async function sapuUnit(shopId, token, itemId) {
  const terlihat = new Set();
  let cursor = '', halaman = 0, tersimpan = 0, ulasanBaru = 0, gagalSimpan = 0;
  let terpotong = false, pertama = null, terakhir = null;

  while (true) {
    if (halaman >= MAKS_HALAMAN) { terpotong = true; break; }
    const { baris, more, lanjut } = await tarikHalaman(shopId, token, itemId, cursor);
    halaman++;

    let baru = 0;
    for (const c of baris) {
      if (c?.comment_id === undefined || c?.comment_id === null) continue;
      const id = String(c.comment_id);
      if (terlihat.has(id)) continue;
      terlihat.add(id);
      baru++;
      const t = Number(c.create_time) || 0;
      if (t > 0) { if (pertama === null) pertama = t; terakhir = t; }
      try { if (await simpanUlasan(shopId, c)) ulasanBaru++; tersimpan++; }
      catch { gagalSimpan++; }   // satu baris gagal tidak menghentikan sisanya
    }

    if (!more) break;
    if (!baru || !lanjut || lanjut === cursor) { terpotong = true; break; }
    cursor = lanjut;
    await tidur(JEDA_MS);
  }

  // Urutan hanya bisa disimpulkan kalau ada dua waktu yang berbeda.
  const urutan = pertama && terakhir && pertama !== terakhir
    ? (pertama > terakhir ? 'baru_dulu' : 'lama_dulu') : null;

  const catatan = `${tersimpan} ulasan, ${halaman} halaman`
    + (terpotong ? ' — TERPOTONG batas Shopee, masih ada yang tidak terambil' : '')
    + (gagalSimpan ? `, ${gagalSimpan} gagal disimpan` : '');

  await q(`
    INSERT INTO ulasan_sapuan (shop_id, item_id, last_run, ketemu, halaman, terpotong, urutan, last_note, galat)
    VALUES ($1,$2, now(), $3,$4,$5,$6,$7, NULL)
    ON CONFLICT (shop_id, item_id) DO UPDATE SET
      last_run = now(), ketemu = EXCLUDED.ketemu, halaman = EXCLUDED.halaman,
      terpotong = EXCLUDED.terpotong,
      urutan = COALESCE(EXCLUDED.urutan, ulasan_sapuan.urutan),
      last_note = EXCLUDED.last_note, galat = NULL`,
    [shopId, itemId || 0, tersimpan, halaman, terpotong, urutan, catatan]);

  return { tersimpan, ulasanBaru, halaman, terpotong, gagalSimpan };
}

/** Catat kegagalan satu unit TANPA menghapus hasil sapuan sebelumnya, dan
 *  tetap menggeser last_run supaya unit rusak tidak memblokir antrean. */
async function catatGagal(shopId, itemId, pesan) {
  await q(`
    INSERT INTO ulasan_sapuan (shop_id, item_id, last_run, galat)
    VALUES ($1,$2, now(), $3)
    ON CONFLICT (shop_id, item_id) DO UPDATE SET last_run = now(), galat = EXCLUDED.galat`,
    [shopId, itemId || 0, String(pesan).slice(0, 400)]).catch(() => {});
}

/** Toko Shopee aktif yang sapuan tokonya sudah jatuh tempo. */
async function tokoJatuhTempo(paksa) {
  return q(`
    SELECT s.shop_id, s.shop_name
      FROM shops s
      LEFT JOIN ulasan_sapuan u ON u.shop_id = s.shop_id AND u.item_id = 0
     WHERE s.status = 'active' AND COALESCE(s.platform, 'shopee') = 'shopee'
       AND ($1::boolean OR u.last_run IS NULL
            OR u.last_run < now() - make_interval(mins => $2))
     ORDER BY u.last_run NULLS FIRST, s.shop_id`, [!!paksa, JEDA_TOKO_MENIT]);
}

/**
 * Produk yang perlu disapu sendiri-sendiri.
 *
 * Hanya untuk toko yang sapuan tokonya TERPOTONG — toko yang ulasannya
 * muat dalam satu sapuan sudah lengkap, menyapu produknya satu per satu
 * cuma menghabiskan jatah panggilan.
 *
 * Selang ulangnya 7 hari, kecuali toko yang Shopee-nya memulangkan
 * terlama-dulu: di sana ulasan baru tidak pernah tertangkap sapuan toko,
 * jadi produknya diulang tiap hari.
 */
async function produkJatuhTempo(batas) {
  return q(`
    SELECT p.shop_id, p.item_id
      FROM products p
      JOIN shops s ON s.shop_id = p.shop_id AND s.status = 'active'
                  AND COALESCE(s.platform, 'shopee') = 'shopee'
      JOIN ulasan_sapuan t ON t.shop_id = p.shop_id AND t.item_id = 0 AND t.terpotong
      LEFT JOIN ulasan_sapuan u ON u.shop_id = p.shop_id AND u.item_id = p.item_id
     WHERE u.last_run IS NULL
        OR u.last_run < now() - (CASE WHEN t.urutan = 'lama_dulu'
                                      THEN interval '1 day' ELSE interval '7 days' END)
     ORDER BY u.last_run NULLS FIRST, p.shop_id, p.item_id
     LIMIT $1`, [batas]);
}

/**
 * Satu putaran penarikan, dibatasi waktu.
 *
 * Dipakai dua pemanggil: penjadwal (anggaran pendek, karena /api/cron
 * dipanggil dengan batas 55 detik) dan tombol di halaman (anggaran panjang,
 * berjalan di latar). Kehabisan waktu bukan kegagalan — unit yang belum
 * tersentuh tetap jatuh tempo dan diambil putaran berikutnya.
 *
 * Batas laju: begitu Shopee menolak karena terlalu sering, putaran
 * dihentikan. Mengulang saat itu juga hanya memperpanjang hukumannya.
 */
export async function sapuUlasan({ budgetMs = 15000, paksaToko = false, maksProduk = 400 } = {}) {
  const mulai = Date.now();
  const habis = () => Date.now() - mulai > budgetMs;
  const token = new Map();
  const ambilToken = async (shopId) => {
    if (!token.has(shopId)) token.set(shopId, await tokenHidup(shopId));
    return token.get(shopId);
  };

  await lepasKunciBasi();
  const hasil = { toko: 0, produk: 0, tersimpan: 0, baru: 0, terpotong: 0, gagal: [], kenaBatasLaju: false,
                  kehabisanWaktu: false };

  const kerjakan = async (shopId, itemId, nama) => {
    try {
      const r = await sapuUnit(shopId, await ambilToken(shopId), itemId);
      hasil.tersimpan += r.tersimpan;
      hasil.baru += r.ulasanBaru;
      if (r.terpotong) hasil.terpotong++;
      if (itemId) hasil.produk++; else hasil.toko++;
    } catch (e) {
      await catatGagal(shopId, itemId, e.message);
      hasil.gagal.push(`${nama}: ${e.message}`);
      if (e.kind === 'rate_limit') hasil.kenaBatasLaju = true;
    }
  };

  for (const t of await tokoJatuhTempo(paksaToko)) {
    if (habis()) { hasil.kehabisanWaktu = true; break; }
    if (hasil.kenaBatasLaju) break;
    await kerjakan(Number(t.shop_id), 0, t.shop_name || `toko ${t.shop_id}`);
    await tidur(JEDA_MS);
  }

  if (!hasil.kenaBatasLaju && !hasil.kehabisanWaktu) {
    for (const p of await produkJatuhTempo(maksProduk)) {
      if (habis()) { hasil.kehabisanWaktu = true; break; }
      if (hasil.kenaBatasLaju) break;
      await kerjakan(Number(p.shop_id), Number(p.item_id), `produk ${p.item_id}`);
      await tidur(JEDA_MS);
    }
  }

  // Hanya dicatat kalau ada yang BARU — sapuan rutin yang cuma membaca
  // ulang ulasan lama tidak perlu memenuhi log aktivitas tiap 15 menit.
  if (hasil.baru) {
    await log('ulasan', `${hasil.baru} ulasan baru `
      + `(${hasil.toko} sapuan toko, ${hasil.produk} sapuan produk)`);
  }
  return hasil;
}

/** Kalimat ringkas hasil satu putaran, untuk catatan jadwal dan layar. */
export function kalimatHasil(h) {
  return `${h.baru} ulasan baru, ${h.tersimpan - h.baru} dibaca ulang `
    + `(${h.toko} sapuan toko, ${h.produk} sapuan produk)`
    + (h.terpotong ? `; ${h.terpotong} sapuan terpotong batas Shopee` : '')
    + (h.kenaBatasLaju ? '; berhenti karena batas laju Shopee' : '')
    + (h.kehabisanWaktu ? '; waktu habis, sisanya dilanjutkan putaran berikutnya' : '')
    + (h.gagal.length ? `; ${h.gagal.length} gagal: ${h.gagal.slice(0, 3).join(' | ')}` : '');
}

/** Batas Shopee, dinyatakan lewat galat product.comment_length_invalid. */
export const MAKS_BALASAN = 500;

/** Isi sementara kolom balasan selama balasan sedang dikirim ke Shopee. */
const PENANDA = '(sedang dikirim…)';

/**
 * Lepas kunci yang tertinggal. Kalau server mati tepat di antara mengunci
 * dan menerima jawaban Shopee, penandanya menetap dan ulasan itu terlihat
 * "sudah dibalas" selamanya. Sepuluh menit jauh di atas lama satu
 * panggilan; kalau balasannya ternyata sempat sampai, sapuan berikutnya
 * mengisi teks aslinya dari Shopee.
 */
async function lepasKunciBasi() {
  await q(`UPDATE ulasan SET balasan = NULL, balasan_oleh = NULL, balasan_waktu = NULL
            WHERE balasan = $1 AND balasan_waktu < now() - interval '10 minutes'`, [PENANDA])
    .catch(() => {});
}

/**
 * Balas satu ulasan.
 *
 * TIDAK BISA DIBATALKAN. Balasan tampil publik di halaman produk, hanya
 * boleh satu per ulasan, dan Shopee tidak menyediakan endpoint untuk
 * mengubah atau menghapusnya. Karena itu pengamannya berlapis:
 *
 *   1. Ulasannya harus ada di tabel kita dan BELUM berbalasan.
 *   2. Barisnya dikunci lebih dulu lewat UPDATE bersyarat — dua orang yang
 *      menekan Kirim bersamaan tidak akan sama-sama sampai ke Shopee.
 *   3. Kalau Shopee menolak, kuncinya dilepas supaya bisa dicoba lagi.
 *      Kalau Shopee bilang sudah pernah dibalas, kuncinya TIDAK dilepas:
 *      ulasan itu memang sudah berbalasan, dan sapuan berikutnya yang
 *      akan mengisi teks aslinya.
 *
 * Satu ulasan per panggilan walau Shopee menerima sampai 100 — satu
 * kegagalan tidak boleh ikut mengaburkan nasib 99 lainnya.
 */
export async function balasUlasan({ shopId, commentId, teks, oleh = null }) {
  const isi = String(teks ?? '').trim();
  if (!isi) throw new Error('Balasan masih kosong');
  if ([...isi].length > MAKS_BALASAN) {
    throw new Error(`Balasan ${[...isi].length} huruf — batas Shopee ${MAKS_BALASAN}`);
  }
  // Shopee meminta comment_id sebagai ANGKA, sementara kita menyimpannya
  // sebagai teks. Angka di luar rentang aman akan berubah diam-diam saat
  // dijadikan Number dan balasannya nyasar ke ulasan lain.
  const idAngka = Number(commentId);
  if (!/^\d+$/.test(String(commentId)) || !Number.isSafeInteger(idAngka)) {
    throw new Error(`comment_id ${commentId} tidak bisa dikirim sebagai angka`);
  }

  await lepasKunciBasi();
  const [kunci] = await q(`
    UPDATE ulasan SET balasan = $3, balasan_oleh = $4, balasan_waktu = now()
     WHERE shop_id = $1 AND comment_id = $2 AND balasan IS NULL
    RETURNING comment_id`, [shopId, String(commentId), PENANDA, oleh]);
  if (!kunci) {
    const [ada] = await q(`SELECT balasan FROM ulasan WHERE shop_id = $1 AND comment_id = $2`,
      [shopId, String(commentId)]);
    throw new Error(ada ? 'Ulasan ini sudah dibalas' : 'Ulasan tidak ditemukan — tarik ulasan dulu');
  }

  const lepas = () => q(`
    UPDATE ulasan SET balasan = NULL, balasan_oleh = NULL, balasan_waktu = NULL
     WHERE shop_id = $1 AND comment_id = $2 AND balasan = $3`,
    [shopId, String(commentId), PENANDA]).catch(() => {});
  const sudahDibalas = (kode, pesan) => /duplicate_request|replied this comment already/i
    .test(`${kode || ''} ${pesan || ''}`);

  let hasil;
  try {
    const json = await call(EP.ulasanBalas, {
      accessToken: await tokenHidup(shopId), shopId,
      body: { comment_list: [{ comment_id: idAngka, comment: isi }] },
    });
    hasil = json.response || {};
  } catch (e) {
    if (sudahDibalas(e.shopeeCode, e.message)) {
      await q(`UPDATE ulasan SET balasan = $3, balasan_oleh = NULL
                WHERE shop_id = $1 AND comment_id = $2`,
        [shopId, String(commentId), '(sudah dibalas di Shopee — teksnya menyusul saat ulasan ditarik lagi)']);
      throw new Error('Ulasan ini ternyata sudah dibalas di Shopee. Balasanmu TIDAK terkirim.');
    }
    await lepas();
    throw e;
  }

  // Panggilan "berhasil" belum tentu balasannya diterima: kegagalan per
  // ulasan ditaruh Shopee di result_list[].fail_error.
  const baris = (Array.isArray(hasil.result_list) ? hasil.result_list : [])
    .find((x) => String(x.comment_id) === String(commentId));
  if (!baris) {
    await lepas();
    throw new Error('Shopee tidak mengonfirmasi balasan ini (result_list kosong). '
      + 'Periksa di Seller Centre sebelum mengirim ulang.');
  }
  if (baris.fail_error) {
    if (sudahDibalas(baris.fail_error, baris.fail_message)) {
      await q(`UPDATE ulasan SET balasan = $3, balasan_oleh = NULL
                WHERE shop_id = $1 AND comment_id = $2`,
        [shopId, String(commentId), '(sudah dibalas di Shopee — teksnya menyusul saat ulasan ditarik lagi)']);
      throw new Error('Ulasan ini ternyata sudah dibalas di Shopee. Balasanmu TIDAK terkirim.');
    }
    await lepas();
    throw new Error(`Shopee menolak: ${baris.fail_message || baris.fail_error}`);
  }

  await q(`
    UPDATE ulasan SET balasan = $3, balasan_waktu = now(), balasan_tersembunyi = false,
                      balasan_oleh = $4
     WHERE shop_id = $1 AND comment_id = $2`, [shopId, String(commentId), isi, oleh]);
  await log('ulasan', `Balas ulasan ${commentId}: ${isi.slice(0, 120)}`,
    { shopId, detail: { comment_id: String(commentId), balasan: isi } });
  return { ok: true, peringatan: Array.isArray(hasil.warning) ? hasil.warning : [] };
}

/** Keadaan penarikan, untuk kartu di atas halaman. */
export async function statusSapuan() {
  const [r] = await q(`
    WITH toko AS (
      SELECT s.shop_id, u.last_run, u.terpotong, u.urutan, u.galat
        FROM shops s
        LEFT JOIN ulasan_sapuan u ON u.shop_id = s.shop_id AND u.item_id = 0
       WHERE s.status = 'active' AND COALESCE(s.platform, 'shopee') = 'shopee'),
    antre AS (
      SELECT COUNT(*) FILTER (WHERE u.last_run IS NULL)::int AS belum,
             COUNT(*)::int AS semua
        FROM products p
        JOIN toko t ON t.shop_id = p.shop_id AND t.terpotong
        LEFT JOIN ulasan_sapuan u ON u.shop_id = p.shop_id AND u.item_id = p.item_id)
    SELECT (SELECT COUNT(*)::int FROM toko) AS toko,
           (SELECT COUNT(*)::int FROM toko WHERE last_run IS NULL) AS toko_belum,
           (SELECT COUNT(*)::int FROM toko WHERE terpotong) AS toko_terpotong,
           (SELECT COUNT(*)::int FROM toko WHERE urutan = 'lama_dulu') AS toko_lama_dulu,
           (SELECT COUNT(*)::int FROM toko WHERE galat IS NOT NULL) AS toko_galat,
           (SELECT MAX(last_run) FROM toko) AS terakhir,
           (SELECT semua FROM antre) AS produk_antre,
           (SELECT belum FROM antre) AS produk_belum,
           (SELECT COUNT(*)::int FROM ulasan_sapuan WHERE item_id <> 0 AND terpotong) AS produk_terpotong`);
  return r || {};
}
