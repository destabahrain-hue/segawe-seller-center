/**
 * ── TikTok Ads (Marketing API): biaya GMV Max otomatis ──
 *
 * Aplikasi TikTok API for Business, TERPISAH dari TikTok Shop. Hanya baca.
 * Dasar dokumen resmi (v1.3), semua dibaca 16 Des 2026:
 *  - Otorisasi: https://business-api.tiktok.com/portal/docs/marketing-api-authorization/v1.3
 *      TikTok mengembalikan ke redirect URL dengan ?auth_code=...&code=...&state=...
 *  - Token:     https://business-api.tiktok.com/portal/docs/obtain-a-long-term-access-token/v1.3
 *      POST /oauth2/access_token/ {app_id, secret, auth_code} → data.access_token,
 *      data.advertiser_ids, data.scope. Token TIDAK kedaluwarsa (kecuali dicabut).
 *      auth_code berlaku 1 jam dan sekali pakai.
 *  - Akun:      https://business-api.tiktok.com/portal/docs/get-authorized-ad-accounts/v1.3
 *      GET /oauth2/advertiser/get/?app_id&secret (header Access-Token)
 *  - Toko:      https://business-api.tiktok.com/portal/docs/get-tiktok-shops-for-gmv-max-campaigns/v1.3
 *  - Laporan:   https://business-api.tiktok.com/portal/docs/run-a-gmv-max-campaign-report/v1.3
 *      GET /gmv_max/report/get/ advertiser_id, store_ids (maks 1), start_date, end_date
 *      (zona waktu AKUN IKLAN), dimensions ["advertiser_id","stat_time_day"]
 *      (maks 30 hari), metrics cost/net_cost/orders/gross_revenue/roi.
 *      Latensi data bisa sampai 24 jam → tarik ulang 7 hari tiap hari.
 *  - Pembanding: /report/integrated/get/ report_type TT_SHOP ("To-be-deprecated
 *      GMV max ads reports", dokumen menyarankan /gmv_max/report/get/) dan BASIC.
 *  - Batas laju: code 40100 = throttled; batas per menit → tunggu 5 menit.
 *
 * RAHASIA: TIKTOK_ADS_SECRET dan access_token tidak pernah ditulis ke log,
 * activity_log, atau layar. URL permintaan juga tidak dicatat, karena
 * /oauth2/advertiser/get/ membawa secret di query (sesuai dokumen).
 */
import { q, one, log } from './db';
import {
  pastikanJalurBaca, queryAds, KODE_BATAS, JEDA_COBA, buatState, rentangTarik, daftarHari,
  uraiGmvMaxHarian, zonaSamaWib, usulToko,
} from './tiktok-ads-murni';

const BASIS = 'https://business-api.tiktok.com/open_api/v1.3';
export const URL_IZIN = 'https://business-api.tiktok.com/portal/auth';
export const METRIK_GMV = ['cost', 'net_cost', 'orders', 'cost_per_order', 'gross_revenue', 'roi'];

export function kunciAds() {
  return {
    appId: (process.env.TIKTOK_ADS_APP_ID || '').trim(),
    secret: (process.env.TIKTOK_ADS_SECRET || '').trim(),
  };
}
export function adsSiap() {
  const k = kunciAds();
  return !!(k.appId && k.secret);
}
function pastiKunci() {
  const k = kunciAds();
  const kurang = [!k.appId && 'TIKTOK_ADS_APP_ID', !k.secret && 'TIKTOK_ADS_SECRET'].filter(Boolean);
  if (kurang.length) {
    const e = new Error(`${kurang.join(' dan ')} belum diisi di environment Railway.`);
    e.belumDiatur = true;
    throw e;
  }
  return k;
}

/** Harus SAMA PERSIS dengan Redirect URL yang terdaftar di aplikasi TikTok. */
export function redirectAds() {
  return (process.env.TIKTOK_ADS_REDIRECT_URI
    || `${(process.env.APP_URL || '').replace(/\/+$/, '')}/api/tiktok-ads/callback`).trim();
}

const tidur = (ms) => new Promise((r) => setTimeout(r, ms));
let terakhir = 0;
const JEDA_MS = Number(process.env.TIKTOK_ADS_JEDA_MS) || 150;   // Basic: 10 QPS per endpoint

/**
 * Satu pintu ke Marketing API. Menolak jalur di luar JALUR_IZIN sebelum
 * mengirim. Coba ulang mundur untuk 40100 / HTTP 429 / 5xx / galat jaringan.
 */
export async function panggilAds(path, { method = 'GET', token, params, body, detik = 30 } = {}) {
  pastikanJalurBaca(path, method);
  let galatAkhir;
  for (let coba = 0; coba <= JEDA_COBA.length; coba++) {
    const tunggu = terakhir + JEDA_MS - Date.now();
    if (tunggu > 0) await tidur(tunggu);
    terakhir = Date.now();

    const url = `${BASIS}${path}${params ? `?${queryAds(params)}` : ''}`;
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers['Access-Token'] = token;
    let res, teks;
    try {
      res = await fetch(url, {
        method, headers, body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(detik * 1000), cache: 'no-store',
      });
      teks = await res.text();
    } catch (e) {
      galatAkhir = new Error(`Tidak bisa menghubungi TikTok Ads (${path}): ${e.cause?.code || e.name || e.message}`);
      if (coba < JEDA_COBA.length) { await tidur(JEDA_COBA[coba]); continue; }
      throw galatAkhir;
    }
    let json;
    try { json = JSON.parse(teks); } catch {
      galatAkhir = new Error(`Balasan TikTok Ads bukan JSON (HTTP ${res.status}) di ${path}`);
      if ((res.status === 429 || res.status >= 500) && coba < JEDA_COBA.length) { await tidur(JEDA_COBA[coba]); continue; }
      throw galatAkhir;
    }
    const kode = Number(json.code);
    if (kode === 0) return json;
    const sementara = kode === KODE_BATAS || res.status === 429 || res.status >= 500;
    galatAkhir = Object.assign(new Error(`TikTok Ads ${json.code}: ${json.message || 'galat'} (${path})`),
      { kode, kenaBatas: kode === KODE_BATAS, balasan: json });
    if (sementara && coba < JEDA_COBA.length) { await tidur(JEDA_COBA[coba]); continue; }
    if (galatAkhir.kenaBatas) galatAkhir.message += ' — batas laju TikTok; coba lagi 5 menit lagi.';
    throw galatAkhir;
  }
  throw galatAkhir;
}

// ── otorisasi ──────────────────────────────────────────────────────────
export function urlOtorisasi({ pengguna = null } = {}) {
  const { appId, secret } = pastiKunci();
  const state = buatState(secret, { pengguna });
  const u = new URLSearchParams({ app_id: appId, state, redirect_uri: redirectAds() });
  return `${URL_IZIN}?${u.toString()}`;
}

/** Tukar auth_code → token, simpan token + akun iklan + info akun. */
export async function selesaikanOtorisasiAds(authCode, { pengguna = null } = {}) {
  const { appId, secret } = pastiKunci();
  const t = await panggilAds('/oauth2/access_token/', {
    method: 'POST', body: { app_id: appId, secret, auth_code: authCode },
  });
  const token = t.data?.access_token;
  if (!token) throw new Error('TikTok tidak mengembalikan access_token.');
  const idDariToken = (t.data?.advertiser_ids || []).map(String);
  const auth = await one(`
    INSERT INTO tiktok_ads_auth (access_token, scope, advertiser_ids, terhubung_oleh)
    VALUES ($1, $2, $3, $4) RETURNING id`,
    [token, JSON.stringify(t.data?.scope || []), JSON.stringify(idDariToken), pengguna]);

  const akun = await panggilAds('/oauth2/advertiser/get/', {
    token, params: { app_id: appId, secret },
  });
  const daftar = (akun.data?.list || []).map((a) => ({
    id: String(a.advertiser_id), nama: a.advertiser_name || null,
  }));
  for (const id of idDariToken) if (!daftar.some((a) => a.id === id)) daftar.push({ id, nama: null });

  const info = await infoAkun(token, daftar.map((a) => a.id)).catch(() => new Map());
  for (const a of daftar) {
    const i = info.get(a.id) || {};
    await q(`
      INSERT INTO tiktok_ads_advertisers (advertiser_id, advertiser_name, auth_id, mata_uang, zona_waktu, aktif, diubah_at)
      VALUES ($1, $2, $3, $4, $5, true, now())
      ON CONFLICT (advertiser_id) DO UPDATE SET
        advertiser_name = COALESCE(EXCLUDED.advertiser_name, tiktok_ads_advertisers.advertiser_name),
        auth_id = EXCLUDED.auth_id,
        mata_uang = COALESCE(EXCLUDED.mata_uang, tiktok_ads_advertisers.mata_uang),
        zona_waktu = COALESCE(EXCLUDED.zona_waktu, tiktok_ads_advertisers.zona_waktu),
        aktif = true, diubah_at = now()`,
      [a.id, i.name || a.nama, auth.id, i.currency || null, i.timezone || i.display_timezone || null]);
  }
  await log('tiktok_ads', `TikTok Ads terhubung: ${daftar.length} akun iklan`, { detail: { akun: daftar.map((a) => a.id) } });
  // Langsung muat daftar toko GMV Max supaya pemetaan siap dipilih.
  const toko = await segarkanTokoGmvMax().catch((e) => ({ galat: e.message }));
  return { akun: daftar, toko };
}

async function infoAkun(token, ids) {
  const peta = new Map();
  for (let i = 0; i < ids.length; i += 100) {
    const j = await panggilAds('/advertiser/info/', {
      token,
      params: { advertiser_ids: ids.slice(i, i + 100), fields: ['advertiser_id', 'name', 'currency', 'timezone', 'display_timezone'] },
    });
    for (const a of j.data?.list || []) peta.set(String(a.advertiser_id), a);
  }
  return peta;
}

async function akunDenganToken() {
  return q(`
    SELECT a.advertiser_id, a.advertiser_name, a.mata_uang, a.zona_waktu, t.access_token
      FROM tiktok_ads_advertisers a
      JOIN tiktok_ads_auth t ON t.id = a.auth_id AND t.aktif
     WHERE a.aktif
     ORDER BY a.advertiser_name NULLS LAST, a.advertiser_id`);
}

/** Muat ulang daftar toko GMV Max tiap akun iklan; isi usulan pemetaan otomatis. */
export async function segarkanTokoGmvMax() {
  pastiKunci();
  const akun = await akunDenganToken();
  const tokoNsc = await q(`SELECT shop_id, shop_name FROM tiktok_shops`);
  let n = 0; const galat = [];
  for (const a of akun) {
    try {
      const j = await panggilAds('/gmv_max/store/list/', { token: a.access_token, params: { advertiser_id: a.advertiser_id } });
      for (const s of j.data?.store_list || []) {
        const usul = usulToko(s, tokoNsc);
        await q(`
          INSERT INTO tiktok_ads_peta (advertiser_id, store_id, store_name, gmv_max_tersedia, shop_id, dipetakan_at, diubah_at)
          VALUES ($1, $2, $3, $4, $5, CASE WHEN $5::text IS NULL THEN NULL ELSE now() END, now())
          ON CONFLICT (advertiser_id, store_id) DO UPDATE SET
            store_name = EXCLUDED.store_name,
            gmv_max_tersedia = EXCLUDED.gmv_max_tersedia,
            -- Pemetaan yang sudah dipilih orang tidak ditimpa usulan otomatis.
            shop_id = COALESCE(tiktok_ads_peta.shop_id, EXCLUDED.shop_id),
            dipetakan_at = COALESCE(tiktok_ads_peta.dipetakan_at, EXCLUDED.dipetakan_at),
            diubah_at = now()`,
          [a.advertiser_id, String(s.store_id), s.store_name || null,
           typeof s.is_gmv_max_available === 'boolean' ? s.is_gmv_max_available : null, usul]);
        n++;
      }
    } catch (e) { galat.push(`${a.advertiser_name || a.advertiser_id}: ${e.message}`); }
  }
  return { toko: n, galat };
}

/** Simpan pemetaan; shopId kosong = lepaskan (tidak disinkron). */
export async function simpanPeta(advertiserId, storeId, shopId) {
  const s = shopId ? String(shopId) : null;
  if (s && !(await one(`SELECT 1 FROM tiktok_shops WHERE shop_id = $1`, [s]))) {
    throw new Error('Toko Segawe tidak dikenal.');
  }
  const r = await one(`
    UPDATE tiktok_ads_peta SET shop_id = $3, dipetakan_at = now(), diubah_at = now()
     WHERE advertiser_id = $1 AND store_id = $2 RETURNING advertiser_id`,
    [String(advertiserId), String(storeId), s]);
  if (!r) throw new Error('Pasangan akun iklan + toko GMV Max tidak ditemukan. Muat ulang daftar toko dulu.');
}

// ── sinkron biaya harian ───────────────────────────────────────────────
export async function laporanGmvMax(token, advertiserId, storeId, dari, sampai) {
  return panggilAds('/gmv_max/report/get/', {
    token,
    params: {
      advertiser_id: advertiserId, store_ids: [String(storeId)],
      start_date: dari, end_date: sampai,
      dimensions: ['advertiser_id', 'stat_time_day'], metrics: METRIK_GMV,
      page: 1, page_size: 1000,
    },
  });
}

/**
 * Tarik ulang `hari` hari terakhir + hari ini (WIB) untuk semua pemetaan
 * yang sudah punya toko NSC, lalu tulis ke tiktok_ad_spend per toko per hari.
 * Toko yang salah satu pemetaannya gagal TIDAK ditulis (jangan setengah).
 */
export async function sinkronIklanTiktok({ hari = 7, sumber = 'penjadwal' } = {}) {
  pastiKunci();
  const { dari, sampai } = rentangTarik(hari);
  const semuaHari = daftarHari(dari, sampai);
  const peta = await q(`
    SELECT p.advertiser_id, p.store_id, p.store_name, p.shop_id,
           a.advertiser_name, a.mata_uang, a.zona_waktu, t.access_token
      FROM tiktok_ads_peta p
      JOIN tiktok_ads_advertisers a ON a.advertiser_id = p.advertiser_id AND a.aktif
      JOIN tiktok_ads_auth t ON t.id = a.auth_id AND t.aktif
     WHERE p.shop_id IS NOT NULL`);
  const hasil = { dari, sampai, peta: peta.length, toko: 0, baris: 0, galat: [], peringatan: [] };
  if (!peta.length) {
    hasil.peringatan.push('Belum ada akun iklan yang dipetakan ke toko Segawe.');
    return hasil;
  }

  const gagalToko = new Set();
  for (const p of peta) {
    const label = `${p.advertiser_name || p.advertiser_id} / ${p.store_name || p.store_id}`;
    if (p.mata_uang && p.mata_uang !== 'IDR') {
      hasil.galat.push(`${label}: mata uang akun ${p.mata_uang}, bukan IDR — tidak ditulis.`);
      gagalToko.add(p.shop_id); continue;
    }
    if (p.zona_waktu && !zonaSamaWib(p.zona_waktu)) {
      hasil.peringatan.push(`${label}: zona waktu akun ${p.zona_waktu} (bukan UTC+7), batas hari bisa bergeser dari WIB.`);
    }
    try {
      const j = await laporanGmvMax(p.access_token, p.advertiser_id, p.store_id, dari, sampai);
      const harian = uraiGmvMaxHarian(j);
      for (const d of semuaHari) {
        const m = harian.get(d) || { cost: 0, net_cost: 0, gross_revenue: 0, orders: 0, roi: null };
        await q(`
          INSERT INTO tiktok_ads_harian (advertiser_id, store_id, day, cost, net_cost, gross_revenue, orders, roi, ditarik_at)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8, now())
          ON CONFLICT (advertiser_id, store_id, day) DO UPDATE SET
            cost = EXCLUDED.cost, net_cost = EXCLUDED.net_cost, gross_revenue = EXCLUDED.gross_revenue,
            orders = EXCLUDED.orders, roi = EXCLUDED.roi, ditarik_at = now()`,
          [p.advertiser_id, p.store_id, d, m.cost, m.net_cost, m.gross_revenue, m.orders, m.roi]);
      }
    } catch (e) {
      hasil.galat.push(`${label}: ${e.message}`);
      gagalToko.add(p.shop_id);
    }
  }

  const tokoOk = [...new Set(peta.map((p) => p.shop_id))].filter((s) => !gagalToko.has(s));
  for (const shopId of tokoOk) {
    const rows = await q(`
      SELECT h.day::text AS day, SUM(h.cost) AS cost
        FROM tiktok_ads_harian h
        JOIN tiktok_ads_peta p ON p.advertiser_id = h.advertiser_id AND p.store_id = h.store_id
       WHERE p.shop_id = $1 AND h.day >= $2::date AND h.day <= $3::date
       GROUP BY h.day`, [shopId, dari, sampai]);
    for (const r of rows) {
      await simpanIklanApi(shopId, r.day, Number(r.cost) || 0);
      hasil.baris++;
    }
    hasil.toko++;
  }
  await log('tiktok_ads',
    `Sinkron biaya GMV Max ${dari}…${sampai}: ${hasil.toko} toko, ${hasil.baris} hari`
      + (hasil.galat.length ? `, ${hasil.galat.length} gagal — ${hasil.galat[0]}` : ''),
    { ok: !hasil.galat.length, sumber, detail: { galat: hasil.galat, peringatan: hasil.peringatan } });
  return hasil;
}

/**
 * Tulis angka API. Angka API lama hari itu ditimpa. Kalau hari itu
 * sebelumnya diisi manual, angka manualnya dipindah ke biaya_manual (tidak
 * hilang) dan catatannya dibiarkan.
 */
export async function simpanIklanApi(shopId, hari, biaya) {
  await q(`
    INSERT INTO tiktok_ad_spend (shop_id, day, biaya, catatan, sumber, biaya_manual, api_ditarik_at, diubah_at)
    VALUES ($1, $2, $3, NULL, 'api', NULL, now(), now())
    ON CONFLICT (shop_id, day) DO UPDATE SET
      biaya_manual = CASE WHEN tiktok_ad_spend.sumber = 'manual'
                          THEN COALESCE(tiktok_ad_spend.biaya_manual, tiktok_ad_spend.biaya)
                          ELSE tiktok_ad_spend.biaya_manual END,
      biaya = EXCLUDED.biaya,
      sumber = 'api',
      api_ditarik_at = now(),
      diubah_at = now()`,
    [String(shopId), hari, biaya]);
}

// ── tampilan ───────────────────────────────────────────────────────────
export async function statusAds() {
  const [auth, akun, peta, jadwal] = await Promise.all([
    one(`SELECT COUNT(*) FILTER (WHERE aktif)::int AS aktif, MAX(terhubung_at) AS terakhir FROM tiktok_ads_auth`),
    q(`SELECT advertiser_id, advertiser_name, mata_uang, zona_waktu FROM tiktok_ads_advertisers WHERE aktif
        ORDER BY advertiser_name NULLS LAST`),
    q(`SELECT p.advertiser_id, p.store_id, p.store_name, p.gmv_max_tersedia, p.shop_id, p.dipetakan_at,
              a.advertiser_name
         FROM tiktok_ads_peta p LEFT JOIN tiktok_ads_advertisers a ON a.advertiser_id = p.advertiser_id
        ORDER BY a.advertiser_name NULLS LAST, p.store_name NULLS LAST`),
    one(`SELECT last_run, last_note FROM jadwal WHERE nama = 'tiktok_ads_harian'`).catch(() => null),
  ]);
  return {
    siap: adsSiap(), redirect: redirectAds(), auth, akun, peta,
    akunBukanWib: akun.filter((a) => a.zona_waktu && !zonaSamaWib(a.zona_waktu)),
    jadwal,
  };
}
