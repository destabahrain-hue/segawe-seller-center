import { NextResponse } from 'next/server';
import { ensureSchema } from '@/lib/db';
import { call, tidur } from '@/lib/shopee';
import { EP, JEDA_MS } from '@/lib/endpoints';
import { tokenHidup, tokoAktif } from '@/lib/tokens';
import { peranSekarang, bolehKelola } from '@/lib/auth';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;

/**
 * ── Bentuk nyata Chat API dari toko sungguhan ──
 *
 * BACA SAJA. Hanya memanggil get_unread_conversation_count,
 * get_conversation_list, dan get_message. Tidak memanggil read_conversation,
 * send_message, atau endpoint lain yang mengubah status di Shopee, dan tidak
 * menyimpan apa pun ke database.
 *
 * Pertanyaan yang dijawab rute ini:
 *   A. Izin Chat API benar-benar aktif untuk toko ini?
 *   B. Metode yang diterima: dokumentasi menulis POST, contohnya GET.
 *   C. Bentuk identitas pembeli (to_name utuh atau disensor, to_avatar).
 *   D. Paginasi daftar percakapan lewat next_timestamp_nano benar maju, dan
 *      saringan type=unread benar menyaring.
 *   E. Bentuk pesan per message_type, nilai status/source, dan apakah offset
 *      get_message benar hanya mengambil pesan yang lebih lama.
 *
 * Respons mentah ditampilkan apa adanya (berisi username dan isi chat), jadi
 * rute ini hanya untuk peran yang boleh mengelola.
 *
 * Pakai:
 *   /api/diagnosa-chat?toko=<shop_id>
 *   /api/diagnosa-chat?toko=<shop_id>&percakapan=<conversation_id>
 */

// Shopee tidak menulis batas laju Chat; tandanya hanya system_busy.
const MUNDUR_MS = [1000, 2000, 4000];

/** Satu panggilan baca, dengan mundur bertahap kalau Shopee sedang sibuk. */
async function coba(ep, opsi) {
  for (let i = 0; ; i++) {
    const mulai = Date.now();
    try {
      const { json, teks } = await call(ep, { ...opsi, denganTeks: true });
      return { ok: true, metode: opsi.metode || ep.method, ms: Date.now() - mulai,
               percobaan: i + 1, json, mentah: teks };
    } catch (e) {
      const sibuk = /system_busy|decrease the qps/i.test(`${e.shopeeCode || ''} ${e.message}`);
      if (sibuk && i < MUNDUR_MS.length) { await tidur(MUNDUR_MS[i]); continue; }
      return { ok: false, metode: opsi.metode || ep.method, ms: Date.now() - mulai,
               percobaan: i + 1, error: e.message, kode: e.shopeeCode || null,
               jenis: e.kind || null, request_id: e.requestId || null,
               respons: e.respons ?? null, mentah: e.teks || null };
    }
  }
}

/** Tanpa json, supaya keluaran tidak dobel: yang ditampilkan teks mentahnya. */
const tampil = (h) => { const { json, ...sisa } = h; return sisa; };

async function bagian(fn) {
  try { return await fn(); }
  catch (e) { return { galat_bagian: e.message }; }
}

/**
 * conversation_id dan message_id int64 bisa melewati batas aman Number.
 * Kalau Shopee mengirimnya sebagai angka (bukan string seperti di dokumentasi),
 * JSON.parse sudah merusaknya, jadi nilainya diambil dari teks mentah.
 */
function idMentah(teks, kunci) {
  const re = new RegExp(`"${kunci}"\\s*:\\s*"?(\\d+)"?`, 'g');
  return [...String(teks || '').matchAll(re)].map((m) => m[1]);
}

const tglNano = (n) => {
  const s = String(n ?? '');
  if (!/^\d+$/.test(s)) return null;
  // last_message_timestamp nanodetik (19 digit); created_timestamp bisa detik.
  const ms = s.length >= 16 ? Number(s.slice(0, 13)) : s.length > 10 ? Number(s) : Number(s) * 1000;
  const d = new Date(ms);
  return Number.isNaN(d.getTime()) ? null : d.toISOString().replace('T', ' ').slice(0, 19);
};

const hitung = (arr, fn) => arr.reduce((m, x) => {
  const k = String(fn(x) ?? '(kosong)'); m[k] = (m[k] || 0) + 1; return m;
}, {});

/**
 * Panggil versi GET dulu, lalu POST. Keduanya baca saja, jadi aman dicoba
 * berdua; hasilnya menentukan `method` yang benar di lib/endpoints.js.
 */
async function duaMetode(ep, { shopId, token, params, bodyMentah }) {
  const get = await coba(ep, { accessToken: token, shopId, metode: 'GET', params });
  await tidur(JEDA_MS);
  const post = await coba(ep, { accessToken: token, shopId, metode: 'POST',
                                bodyMentah: bodyMentah ?? JSON.stringify(params) });
  return { get, post, pakai: get.ok ? get : post.ok ? post : null };
}

export async function GET(req) {
  const u = new URL(req.url);
  const hasil = { catatan: 'Rute baca-saja. Tidak ada yang disimpan, ditandai dibaca, atau dikirim.' };

  try {
    const peran = await peranSekarang();
    if (!peran || !bolehKelola(peran)) {
      return NextResponse.json({ ok: false, error: 'Rute ini menampilkan isi chat mentah; hanya untuk peran yang boleh mengelola' },
        { status: 403 });
    }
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
    hasil.toko = { shop_id: String(shopId), nama: toko.shop_name };

    // ── A & B. Jumlah percakapan belum dibaca, sekaligus uji izin dan metode ──
    const belum = await duaMetode(EP.chatBelumBaca, { shopId, token, params: {} });
    hasil.A_belum_dibaca = {
      GET: tampil(belum.get), POST: tampil(belum.post),
      total_unread_count: belum.pakai?.json?.response?.total_unread_count ?? null,
    };
    await tidur(JEDA_MS);

    // ── C. Daftar percakapan halaman pertama. page_size TIDAK dikirim: pakai bawaan 25 ──
    const awal = { direction: 'older', type: 'all' };
    const daftar = await duaMetode(EP.chatDaftar, { shopId, token, params: awal });
    const metodeOk = daftar.get.ok ? 'GET' : daftar.post.ok ? 'POST' : null;
    const p1 = daftar.pakai;
    const konv1 = p1?.json?.response?.conversations || [];
    const id1 = idMentah(p1?.mentah, 'conversation_id');
    hasil.C_daftar_halaman_1 = await bagian(async () => ({
      GET: tampil(daftar.get), POST: tampil(daftar.post),
      metode_yang_diterima: metodeOk || 'keduanya ditolak',
      jumlah: konv1.length,
      page_result: p1?.json?.response?.page_result ?? null,
      tipe_conversation_id: konv1[0] ? typeof konv1[0].conversation_id : null,
      conversation_id_dari_teks: id1.slice(0, 5),
      kunci_baris: konv1[0] ? Object.keys(konv1[0]) : [],
      identitas_pembeli: konv1.slice(0, 5).map((c) => ({
        to_name: c.to_name, ada_bintang_sensor: /\*/.test(String(c.to_name || '')),
        to_id: c.to_id, ada_avatar: !!c.to_avatar,
      })),
      sebaran_latest_message_type: hitung(konv1, (c) => c.latest_message_type),
      pesan_terakhir_dari_pembeli: konv1.filter((c) => String(c.latest_message_from_id) === String(c.to_id)).length,
      waktu_pertama: tglNano(konv1[0]?.last_message_timestamp),
      waktu_terakhir: tglNano(konv1[konv1.length - 1]?.last_message_timestamp),
    }));

    // ── D1. Halaman kedua lewat next_message_time_nano: maju, tanpa tumpang tindih? ──
    hasil.D1_daftar_halaman_2 = await bagian(async () => {
      const nano = p1?.json?.response?.page_result?.next_cursor?.next_message_time_nano;
      if (!metodeOk) return { dilewati: 'daftar percakapan ditolak' };
      if (!p1.json.response.page_result?.more) return { dilewati: 'more:false di halaman 1' };
      if (!nano) return { dilewati: 'next_message_time_nano kosong padahal more:true' };
      await tidur(JEDA_MS);
      const params = { ...awal, next_timestamp_nano: String(nano) };
      const h = await coba(EP.chatDaftar, metodeOk === 'GET'
        ? { accessToken: token, shopId, metode: 'GET', params }
        : { accessToken: token, shopId, metode: 'POST',
            bodyMentah: `{"direction":"older","type":"all","next_timestamp_nano":${nano}}` });
      const konv2 = h.json?.response?.conversations || [];
      const id2 = idMentah(h.mentah, 'conversation_id');
      const tumpang = id2.filter((x) => id1.includes(x) && x !== '0');
      const akhir1 = String(konv1[konv1.length - 1]?.last_message_timestamp ?? '');
      const awal2 = String(konv2[0]?.last_message_timestamp ?? '');
      return {
        ...tampil(h), next_timestamp_nano_dikirim: String(nano),
        jumlah: konv2.length, tumpang_tindih_dengan_halaman_1: tumpang.length,
        lebih_lama_dari_halaman_1: akhir1 && awal2 ? BigInt(awal2) <= BigInt(akhir1) : null,
        kesimpulan: !h.ok ? 'ditolak'
          : konv2.length === 0 ? 'NOL BARIS padahal more:true — periksa'
          : tumpang.length === konv2.length ? 'HALAMAN SAMA — parameter kursor diabaikan'
          : 'maju',
      };
    });

    // ── D2. type=unread: benar menyaring? ──
    hasil.D2_saringan_unread = await bagian(async () => {
      if (!metodeOk) return { dilewati: 'daftar percakapan ditolak' };
      await tidur(JEDA_MS);
      const params = { direction: 'older', type: 'unread' };
      const h = await coba(EP.chatDaftar, metodeOk === 'GET'
        ? { accessToken: token, shopId, metode: 'GET', params }
        : { accessToken: token, shopId, metode: 'POST', bodyMentah: JSON.stringify(params) });
      const k = h.json?.response?.conversations || [];
      const nolBelum = k.filter((c) => !(Number(c.unread_count) > 0)).length;
      return {
        ok: h.ok, error: h.error, kode: h.kode, jumlah: k.length,
        baris_dengan_unread_count_nol: nolBelum,
        total_unread_count_dari_A: hasil.A_belum_dibaca.total_unread_count,
        kesimpulan: !h.ok ? 'ditolak'
          : k.length && nolBelum === k.length ? 'SARINGAN DIABAIKAN — semua baris unread_count 0'
          : nolBelum ? `sebagian (${nolBelum}) baris unread_count 0 — periksa`
          : 'menyaring',
      };
    });

    // ── E. Isi satu percakapan ──
    const pilihan = u.searchParams.get('percakapan');
    const target = /^\d+$/.test(pilihan || '') ? pilihan : id1.find((x) => x !== '0') || null;
    let pesan1 = null;
    hasil.E_pesan_halaman_1 = await bagian(async () => {
      if (!target) return { dilewati: 'tidak ada conversation_id untuk diuji' };
      await tidur(JEDA_MS);
      const d = await duaMetode(EP.chatPesan, { shopId, token,
        params: { conversation_id: target },
        bodyMentah: `{"conversation_id":${target}}` });
      pesan1 = d.pakai;
      const m = pesan1?.json?.response?.messages || [];
      const tokoKirim = (x) => String(x.from_shop_id) === String(shopId);
      return {
        conversation_id: target, GET: tampil(d.get), POST: tampil(d.post),
        metode_yang_diterima: d.get.ok ? 'GET' : d.post.ok ? 'POST' : 'keduanya ditolak',
        jumlah: m.length,
        page_result: pesan1?.json?.response?.page_result ?? null,
        tipe_message_id: m[0] ? typeof m[0].message_id : null,
        kunci_pesan: m[0] ? Object.keys(m[0]) : [],
        dari_toko: m.filter(tokoKirim).length, dari_pembeli: m.filter((x) => !tokoKirim(x)).length,
        sebaran_message_type: hitung(m, (x) => x.message_type),
        sebaran_status: hitung(m, (x) => x.status),
        sebaran_source: hitung(m, (x) => x.source),
        contoh_per_jenis: Object.values(m.reduce((a, x) => {
          a[x.message_type] ??= { message_type: x.message_type, status: x.status, source: x.source,
            content: x.content, source_content: x.source_content ?? null };
          return a;
        }, {})),
        urutan: m.length > 1 ? (String(m[0].created_timestamp) >= String(m[m.length - 1].created_timestamp)
          ? 'terbaru dulu' : 'terlama dulu') : 'belum bisa disimpulkan',
        waktu_pertama: tglNano(m[0]?.created_timestamp),
        waktu_terakhir: tglNano(m[m.length - 1]?.created_timestamp),
      };
    });

    // ── E2. offset = next_offset: hanya pesan yang lebih lama? ──
    hasil.E2_pesan_halaman_2 = await bagian(async () => {
      if (!pesan1?.ok) return { dilewati: 'halaman 1 pesan gagal' };
      const next = pesan1.json.response?.page_result?.next_offset;
      if (!next || String(next) === '0') return { dilewati: `next_offset kosong (${next ?? 'null'}) — percakapan mungkin pendek` };
      await tidur(JEDA_MS);
      const h = await coba(EP.chatPesan, pesan1.metode === 'GET'
        ? { accessToken: token, shopId, metode: 'GET', params: { conversation_id: target, offset: String(next) } }
        : { accessToken: token, shopId, metode: 'POST',
            bodyMentah: `{"conversation_id":${target},"offset":"${next}"}` });
      const m1 = idMentah(pesan1.mentah, 'message_id');
      const m2 = idMentah(h.mentah, 'message_id');
      const pesan2 = h.json?.response?.messages || [];
      const lama1 = (pesan1.json.response.messages || []).map((x) => String(x.created_timestamp)).sort()[0];
      const baru2 = pesan2.map((x) => String(x.created_timestamp)).sort().pop();
      return {
        ...tampil(h), offset_dikirim: String(next), jumlah: pesan2.length,
        tumpang_tindih: m2.filter((x) => m1.includes(x)).length,
        semua_lebih_lama: lama1 && baru2 ? baru2 <= lama1 : null,
        kesimpulan: !h.ok ? 'ditolak'
          : pesan2.length === 0 ? 'NOL BARIS — periksa apakah memang habis'
          : m2.every((x) => m1.includes(x)) ? 'HALAMAN SAMA — offset diabaikan'
          : 'maju',
      };
    });

    return NextResponse.json({ ok: true, ...hasil });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e.message, ...hasil }, { status: 500 });
  }
}
