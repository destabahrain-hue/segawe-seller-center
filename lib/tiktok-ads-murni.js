/**
 * ── TikTok Ads (Marketing API): aturan murni ──
 *
 * Tanpa jaringan dan tanpa database, supaya bisa diuji dengan `npm run uji`.
 * Semua bentuk permintaan/balasan di sini diambil dari dokumentasi resmi
 * TikTok API for Business v1.3 (lihat lib/tiktok-ads.js untuk tautannya).
 */
import crypto from 'node:crypto';

/**
 * ── READ-ONLY ──
 * Satu-satunya jalur API yang boleh dipanggil NSC. Semuanya baca, kecuali
 * tukar auth_code jadi token (POST, wajib menurut dokumen). Tidak ada satu
 * pun endpoint create/update/pause/delete/budget/bid di sini, dan
 * panggilAds() menolak jalur lain SEBELUM permintaan dikirim.
 */
export const JALUR_IZIN = Object.freeze({
  '/oauth2/access_token/': 'POST',
  '/oauth2/advertiser/get/': 'GET',
  '/advertiser/info/': 'GET',
  '/gmv_max/store/list/': 'GET',
  '/gmv_max/report/get/': 'GET',
  '/report/integrated/get/': 'GET',
});

export class JalurDitolak extends Error {
  constructor(path, method) {
    super(`Segawe menolak memanggil ${method} ${path}: integrasi TikTok Ads hanya baca.`);
    this.name = 'JalurDitolak';
  }
}

export function pastikanJalurBaca(path, method = 'GET') {
  const m = String(method || 'GET').toUpperCase();
  if (JALUR_IZIN[path] !== m) throw new JalurDitolak(path, m);
  return true;
}

/**
 * Parameter GET: larik/objek dikirim sebagai JSON (contoh resmi:
 * store_ids=["{{store_id}}"], metrics=["cost",...]).
 */
export function queryAds(params = {}) {
  const u = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null) continue;
    u.set(k, typeof v === 'object' ? JSON.stringify(v) : String(v));
  }
  return u.toString();
}

/** Kode batas laju TikTok API for Business ("your request was throttled"). */
export const KODE_BATAS = 40100;

/** Jeda coba ulang (ms) saat kena batas laju atau galat server sementara. */
export const JEDA_COBA = [2000, 5000, 15000];

// ── state OAuth bertanda tangan ────────────────────────────────────────
const AWALAN_STATE = 'nscads1';
/** auth_code berlaku satu jam (dokumen), jadi state juga cukup satu jam. */
export const UMUR_STATE_MS = 60 * 60 * 1000;

function hmac(rahasia, isi) {
  return crypto.createHmac('sha256', String(rahasia)).update(isi).digest('base64url');
}

export function buatState(rahasia, { kini = Date.now(), pengguna = null } = {}) {
  if (!rahasia) throw new Error('TIKTOK_ADS_SECRET belum diisi.');
  const isi = Buffer.from(JSON.stringify({
    n: crypto.randomBytes(12).toString('base64url'), t: kini, u: pengguna,
  })).toString('base64url');
  return `${AWALAN_STATE}.${isi}.${hmac(rahasia, isi)}`;
}

/** Apakah state ini milik alur Marketing API? */
export function stateMarketing(state) {
  return typeof state === 'string' && state.startsWith(AWALAN_STATE + '.');
}

/** Lempar Error kalau state palsu/kedaluwarsa; kembalikan isinya kalau sah. */
export function periksaState(state, rahasia, { kini = Date.now() } = {}) {
  if (!rahasia) throw new Error('TIKTOK_ADS_SECRET belum diisi.');
  if (!stateMarketing(state)) throw new Error('State tidak dikenal.');
  const [, isi, tanda] = state.split('.');
  if (!isi || !tanda) throw new Error('State rusak.');
  const benar = hmac(rahasia, isi);
  const a = Buffer.from(tanda); const b = Buffer.from(benar);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) throw new Error('Tanda tangan state tidak cocok.');
  let data;
  try { data = JSON.parse(Buffer.from(isi, 'base64url').toString()); } catch { throw new Error('State rusak.'); }
  if (!Number.isFinite(data?.t) || kini - data.t > UMUR_STATE_MS || data.t - kini > 60_000) {
    throw new Error('State kedaluwarsa (lebih dari 1 jam). Klik Hubungkan TikTok Ads lagi.');
  }
  return data;
}

// ── tanggal WIB ────────────────────────────────────────────────────────
export function ymdWib(ms = Date.now()) {
  return new Date(ms + 7 * 3600 * 1000).toISOString().slice(0, 10);
}

/** Daftar YYYY-MM-DD dari `dari` sampai `sampai` (inklusif), urut naik. */
export function daftarHari(dari, sampai) {
  const out = [];
  let d = new Date(`${dari}T00:00:00Z`);
  const akhir = new Date(`${sampai}T00:00:00Z`);
  while (d <= akhir && out.length < 400) {
    out.push(d.toISOString().slice(0, 10));
    d = new Date(d.getTime() + 86400e3);
  }
  return out;
}

/** Rentang tarik: `hari` hari terakhir sebelum hari ini + hari ini (WIB). */
export function rentangTarik(hari = 7, kini = Date.now()) {
  const sampai = ymdWib(kini);
  const dari = ymdWib(kini - hari * 86400e3);
  return { dari, sampai };
}

/**
 * Selisih zona waktu akun iklan terhadap UTC, dalam jam, atau null kalau
 * tidak bisa dibaca. "Etc/GMT-7" dan "Asia/Jakarta" sama-sama +7.
 */
export function offsetZona(tz, kini = Date.now()) {
  if (!tz) return null;
  try {
    const teks = new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'shortOffset' })
      .formatToParts(new Date(kini)).find((p) => p.type === 'timeZoneName')?.value || '';
    if (teks === 'GMT') return 0;
    const m = teks.match(/^GMT([+-])(\d{1,2})(?::(\d{2}))?$/);
    if (!m) return null;
    const j = Number(m[2]) + (m[3] ? Number(m[3]) / 60 : 0);
    return m[1] === '-' ? -j : j;
  } catch { return null; }
}

export function zonaSamaWib(tz) {
  return offsetZona(tz) === 7;
}

// ── angka & balasan ────────────────────────────────────────────────────
/** Nilai uang dari API bisa string ("9387.58"), angka, kosong, atau "-". */
export function angka(v) {
  if (v === null || v === undefined) return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const s = String(v).trim().replace(/,/g, '');
  if (!s || s === '-') return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function r2(n) { return Math.round(n * 100) / 100; }

/**
 * Balasan /gmv_max/report/get/ dengan dimensions ["advertiser_id","stat_time_day"]
 * (contoh resmi "Metrics in GMV Max Campaign reports") → Map hari → angka.
 * stat_time_day bisa "2025-07-03" atau "2025-07-03 00:00:00"; diambil 10 huruf.
 * Baris dengan hari yang sama dijumlah.
 */
export function uraiGmvMaxHarian(json) {
  if (!json || typeof json !== 'object') throw new Error('Balasan GMV Max bukan JSON.');
  if (Number(json.code) !== 0) throw new Error(`TikTok ${json.code}: ${json.message || 'galat'}`);
  const hasil = new Map();
  for (const b of json.data?.list || []) {
    const hari = String(b?.dimensions?.stat_time_day || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(hari)) continue;
    const m = b.metrics || {};
    const lama = hasil.get(hari) || { cost: 0, net_cost: 0, gross_revenue: 0, orders: 0 };
    lama.cost = r2(lama.cost + (angka(m.cost) || 0));
    lama.net_cost = r2(lama.net_cost + (angka(m.net_cost) || 0));
    lama.gross_revenue = r2(lama.gross_revenue + (angka(m.gross_revenue) || 0));
    lama.orders += angka(m.orders) || 0;
    hasil.set(hari, lama);
  }
  for (const v of hasil.values()) v.roi = v.cost > 0 ? r2(v.gross_revenue / v.cost) : null;
  return hasil;
}

/** Balasan /report/integrated/get/ (spend per stat_time_day) → Map hari → spend. */
export function uraiIntegratedHarian(json, metrik = 'spend') {
  const hasil = new Map();
  if (!json || Number(json.code) !== 0) return hasil;
  for (const b of json.data?.list || []) {
    const hari = String(b?.dimensions?.stat_time_day || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(hari)) continue;
    hasil.set(hari, r2((hasil.get(hari) || 0) + (angka(b.metrics?.[metrik]) || 0)));
  }
  return hasil;
}

/** Usul pemetaan toko GMV Max → toko NSC: store_id sama, atau nama sama. */
export function usulToko(store, tokoNsc) {
  const id = String(store?.store_id || '');
  const persis = tokoNsc.find((t) => String(t.shop_id) === id);
  if (persis) return persis.shop_id;
  const nama = String(store?.store_name || '').trim().toLowerCase();
  if (!nama) return null;
  const sama = tokoNsc.filter((t) => String(t.shop_name || '').trim().toLowerCase() === nama);
  return sama.length === 1 ? sama[0].shop_id : null;
}
