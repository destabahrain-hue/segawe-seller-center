import { NextResponse } from 'next/server';
import { ensureSchema, q, one } from '@/lib/db';
import { call, tidur } from '@/lib/shopee';
import { EP, JEDA_MS } from '@/lib/endpoints';
import { tokenHidup, tokoAktif } from '@/lib/tokens';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

/**
 * ── Bentuk nyata get_comment dari toko sungguhan ──
 *
 * Rute ini TIDAK MENGUBAH APA PUN — tidak menyimpan ulasan, tidak membalas.
 *
 * lib/ulasan.js ditulis dari dokumentasi Shopee, dan dokumentasi itu
 * meninggalkan empat hal yang hanya bisa dijawab toko sungguhan:
 *
 *   A. Nama field apa saja yang benar-benar dikirim, dan balasan penjual
 *      datang sebagai `comment_reply` (tabel parameter) atau `cmt_reply`
 *      (contoh JSON)?
 *   B. URUTAN: terbaru dulu atau terlama dulu? Ini menentukan apakah
 *      sapuan yang terpotong kehilangan ulasan lama atau ulasan TERBARU.
 *   C. Di ulasan ke berapa Shopee berhenti (dokumentasi menyebut 500 di
 *      satu tempat dan 1.000 di tempat lain), dan seperti apa bentuk
 *      berhentinya — more:false, kursor yang tidak maju, atau halaman
 *      yang berulang?
 *   D. Apakah page_size 100 aman, atau memulangkan nol diam-diam seperti
 *      get_return_list?
 *
 * Pakai:
 *   /api/diagnosa-ulasan                    → toko aktif pertama
 *   /api/diagnosa-ulasan?toko=95236895      → G HUNTER (ulasannya banyak)
 *   /api/diagnosa-ulasan?toko=..&halaman=25 → tembus lebih dalam (maks 30)
 *   /api/diagnosa-ulasan?toko=..&item=123   → uji satu produk tertentu
 */

const tglBaca = (detik) => {
  const n = Number(detik);
  if (!Number.isFinite(n) || n <= 0) return null;
  const d = new Date(n * 1000);
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 16).replace('T', ' ');
};

/** Username tidak ikut ditampilkan — yang perlu diketahui hanya ada/tidaknya. */
const samarkan = (c) => {
  if (!c || typeof c !== 'object') return c;
  const { buyer_username: u, ...sisa } = c;
  return { ...sisa, buyer_username: u ? '(ada — disamarkan di sini)' : u };
};

async function ambil(shopId, token, params) {
  try {
    const json = await call(EP.ulasanList, {
      accessToken: token, shopId, params, kosongBoleh: ['cursor'],
    });
    const r = json.response || {};
    return {
      ok: true,
      baris: Array.isArray(r.item_comment_list) ? r.item_comment_list : [],
      more: r.more ?? null,
      next_cursor: r.next_cursor ?? null,
      kunci_response: Object.keys(r),
    };
  } catch (e) {
    return { ok: false, error: e.message, kode: e.shopeeCode || null, jenis: e.kind || null,
             baris: [], more: null, next_cursor: null };
  }
}

const ringkasHalaman = (h) => ({
  ok: h.ok, error: h.error, kode: h.kode,
  jumlah: h.baris.length, more: h.more, next_cursor: h.next_cursor,
  waktu_pertama: tglBaca(h.baris[0]?.create_time),
  waktu_terakhir: tglBaca(h.baris[h.baris.length - 1]?.create_time),
});

/** Tiap bagian dibungkus sendiri: satu yang gagal tidak boleh menghapus
 *  hasil bagian lain justru saat paling dibutuhkan. */
async function bagian(fn) {
  try { return await fn(); }
  catch (e) { return { galat_bagian: e.message }; }
}

export async function GET(req) {
  const u = new URL(req.url);
  const hasil = { catatan: 'Rute baca-saja. Tidak ada yang disimpan atau diubah.' };

  try {
    await ensureSchema();
    const semua = (await tokoAktif()).filter((t) => (t.platform || 'shopee') === 'shopee');
    const minta = u.searchParams.get('toko');
    const toko = minta ? semua.find((t) => String(t.shop_id) === String(minta)) : semua[0];
    if (!toko) {
      return NextResponse.json({ ok: false, error: minta
        ? `Toko ${minta} tidak ditemukan di antara toko Shopee aktif`
        : 'Belum ada toko Shopee aktif',
        toko_tersedia: semua.map((t) => ({ shop_id: String(t.shop_id), nama: t.shop_name })) },
        { status: 400 });
    }
    const shopId = Number(toko.shop_id);
    const token = await tokenHidup(shopId);
    const maksHalaman = Math.min(Math.max(Number(u.searchParams.get('halaman')) || 4, 1), 30);
    hasil.toko = { shop_id: String(shopId), nama: toko.shop_name };

    // ── A. Halaman pertama: field apa saja yang benar-benar dikirim ──
    const pertama = await ambil(shopId, token, { cursor: '', page_size: 20 });
    hasil.A_halaman_pertama = await bagian(async () => {
      const b = pertama.baris;
      const hitung = (fn) => b.filter(fn).length;
      return {
        ...ringkasHalaman(pertama),
        kunci_response: pertama.kunci_response,
        kunci_baris_pertama: b[0] ? Object.keys(b[0]) : [],
        contoh_baris: samarkan(b[0] || null),
        contoh_berbalasan: samarkan(b.find((c) => c.comment_reply || c.cmt_reply) || null),
        tipe_comment_id: b[0] ? typeof b[0].comment_id : null,
        dari_halaman_ini: {
          punya_comment_reply: hitung((c) => c.comment_reply),
          punya_cmt_reply: hitung((c) => c.cmt_reply),
          punya_media: hitung((c) => c.media),
          punya_gambar: hitung((c) => c.media?.image_url_list?.length),
          punya_model_id_list: hitung((c) => Array.isArray(c.model_id_list) && c.model_id_list.length),
          punya_order_sn: hitung((c) => c.order_sn),
          komentar_kosong: hitung((c) => !(c.comment || '').trim()),
          sebaran_bintang: [1, 2, 3, 4, 5].map((n) => `${n}★ ${hitung((c) => Number(c.rating_star) === n)}`),
        },
      };
    });

    // ── B & C. Tembus halaman demi halaman: urutan dan titik berhenti ──
    hasil.BC_tembus = await bagian(async () => {
      const terlihat = new Set();
      const jejak = [];
      let cursor = '', berhenti = `pagar uji ${maksHalaman} halaman — naikkan ?halaman= untuk lebih dalam`;
      let awal = null, akhir = null;
      for (let i = 1; i <= maksHalaman; i++) {
        const h = await ambil(shopId, token, { cursor, page_size: 50 });
        let baru = 0;
        for (const c of h.baris) {
          const id = String(c.comment_id);
          if (terlihat.has(id)) continue;
          terlihat.add(id); baru++;
          const t = Number(c.create_time) || 0;
          if (t > 0) { if (awal === null) awal = t; akhir = t; }
        }
        jejak.push({ halaman: i, cursor_dikirim: cursor, ...ringkasHalaman(h), id_baru: baru });
        if (!h.ok) { berhenti = `galat: ${h.error}`; break; }
        if (!h.more) { berhenti = 'more:false — tuntas'; break; }
        const lanjut = h.next_cursor === null ? '' : String(h.next_cursor);
        if (!baru) { berhenti = 'more:true tapi halaman tanpa comment_id baru — TERPOTONG'; break; }
        if (!lanjut || lanjut === cursor) { berhenti = 'more:true tapi next_cursor tidak maju — TERPOTONG'; break; }
        cursor = lanjut;
        await tidur(JEDA_MS);
      }
      return {
        total_ulasan_unik: terlihat.size,
        berhenti_karena: berhenti,
        urutan: awal && akhir && awal !== akhir
          ? (awal > akhir ? 'TERBARU DULU' : 'TERLAMA DULU — sapuan terpotong kehilangan ulasan terbaru')
          : 'belum bisa disimpulkan (kurang dari dua waktu berbeda)',
        waktu_baris_pertama: tglBaca(awal),
        waktu_baris_terakhir: tglBaca(akhir),
        jejak,
      };
    });

    // ── D. page_size 100: aman atau memulangkan nol diam-diam? ──
    await tidur(JEDA_MS);
    hasil.D_page_size_100 = await bagian(async () => {
      const h = await ambil(shopId, token, { cursor: '', page_size: 100 });
      return { ...ringkasHalaman(h),
        kesimpulan: !h.ok ? 'ditolak'
          : h.baris.length === 0 && pertama.baris.length > 0
            ? 'NOL BARIS TANPA GALAT padahal page_size 20 berisi — jangan pakai 100'
            : 'berisi' };
    });

    // ── E. Sapuan satu produk ──
    await tidur(JEDA_MS);
    hasil.E_satu_produk = await bagian(async () => {
      const item = Number(u.searchParams.get('item')) || Number(pertama.baris[0]?.item_id) || 0;
      if (!item) return { dilewati: 'tidak ada item_id untuk diuji' };
      const h = await ambil(shopId, token, { cursor: '', page_size: 50, item_id: item });
      return { item_id: String(item), ...ringkasHalaman(h),
        semua_baris_milik_item_ini: h.baris.every((c) => Number(c.item_id) === item) };
    });

    // ── F. Keadaan di database sendiri ──
    hasil.F_database = await bagian(async () => ({
      ulasan_tersimpan_toko_ini: (await one(
        `SELECT COUNT(*)::int AS n, MIN(dibuat) AS terlama, MAX(dibuat) AS terbaru
           FROM ulasan WHERE shop_id = $1`, [shopId])),
      sapuan_toko: await one(
        `SELECT last_run, ketemu, halaman, terpotong, urutan, last_note, galat
           FROM ulasan_sapuan WHERE shop_id = $1 AND item_id = 0`, [shopId]),
      sapuan_produk: await one(
        `SELECT COUNT(*)::int AS disapu,
                COUNT(*) FILTER (WHERE terpotong)::int AS terpotong,
                COUNT(*) FILTER (WHERE galat IS NOT NULL)::int AS galat
           FROM ulasan_sapuan WHERE shop_id = $1 AND item_id <> 0`, [shopId]),
      produk_di_katalog: (await one(
        `SELECT COUNT(*)::int AS n FROM products WHERE shop_id = $1`, [shopId]))?.n,
      jadwal: await q(
        `SELECT nama, last_run, last_note FROM jadwal WHERE nama IN ('ulasan', 'ulasan_manual')`),
    }));

    return NextResponse.json({ ok: true, ...hasil });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e.message, ...hasil }, { status: 500 });
  }
}
