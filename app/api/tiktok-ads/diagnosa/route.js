// app/api/tiktok-ads/diagnosa/route.js
//
// Bukti sebelum dipakai: memanggil kandidat endpoint laporan TikTok Ads untuk
// 7 hari terakhir (WIB) dan menampilkan balasan MENTAHNYA, plus tabel
// pembanding per hari. Wajib login, hanya master/pengelola.
//
//   1. /oauth2/advertiser/get/         akun iklan yang mengizinkan aplikasi
//   2. /advertiser/info/               mata uang + zona waktu akun
//   3. /gmv_max/store/list/            toko GMV Max per akun
//   4. /gmv_max/report/get/            KANDIDAT UTAMA: cost/gross_revenue/roi per hari per toko
//   5. /report/integrated/get/ TT_SHOP pembanding (laporan GMV max ads lama, "to-be-deprecated")
//   6. /report/integrated/get/ BASIC   pembanding: apakah GMV Max ikut di spend biasa?
//
// Parameter: ?advertiser_id=... (satu akun saja), ?hari=7 (1–30).

import { ensureSchema, q } from '@/lib/db';
import { sesi } from '@/lib/auth';
import { panggilAds, kunciAds, adsSiap, redirectAds } from '@/lib/tiktok-ads';
import { ymdWib, daftarHari, uraiGmvMaxHarian, uraiIntegratedHarian, zonaSamaWib } from '@/lib/tiktok-ads-murni';
import { halaman, aman, rupiah } from '@/lib/tiktok-ads-html';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 120;

function json(v) { try { return JSON.stringify(v, null, 2); } catch { return String(v); } }

export async function GET(req) {
  const s = sesi();
  if (!s || !(s.master || s.kelola)) {
    return halaman('Tidak diizinkan', `<div class="kotak"><h1 class="gagal">Tidak diizinkan</h1>
      <p>Diagnosa TikTok Ads hanya untuk akun master atau pengelola.</p></div>`, 403);
  }
  const p = req.nextUrl.searchParams;
  const n = Math.min(Math.max(Number(p.get('hari')) || 7, 1), 30);
  const sampai = ymdWib();
  const dari = ymdWib(Date.now() - (n - 1) * 86400e3);
  const hari = daftarHari(dari, sampai);
  const bagian = [];

  bagian.push(`<div class="kotak"><h1>Diagnosa TikTok Ads (Marketing API)</h1>
    <p>Rentang ${aman(dari)} … ${aman(sampai)} (hari ini menurut WIB, ${n} hari). Hanya endpoint baca. Token dan secret tidak ditampilkan.</p>
    <table>
      <tr><th>TIKTOK_ADS_APP_ID / SECRET</th><td>${adsSiap() ? '<span class="ok">terisi</span>' : '<span class="gagal">belum diisi</span>'}</td></tr>
      <tr><th>Redirect URL</th><td><code>${aman(redirectAds())}</code></td></tr>
    </table>
    <p style="margin-top:10px"><a href="/tiktok#tiktok-ads">Kembali ke halaman TikTok Shop</a></p></div>`);

  if (!adsSiap()) {
    bagian.push(`<div class="kotak"><p class="gagal">Isi TIKTOK_ADS_APP_ID dan TIKTOK_ADS_SECRET di Railway dulu.</p></div>`);
    return halaman('Diagnosa TikTok Ads', bagian.join(''), 503);
  }
  await ensureSchema();
  const filter = p.get('advertiser_id');
  const akun = await q(`
    SELECT a.advertiser_id, a.advertiser_name, a.auth_id, t.access_token
      FROM tiktok_ads_advertisers a JOIN tiktok_ads_auth t ON t.id = a.auth_id AND t.aktif
     WHERE a.aktif AND ($1::text IS NULL OR a.advertiser_id = $1)
     ORDER BY a.advertiser_name NULLS LAST LIMIT 10`, [filter || null]);
  if (!akun.length) {
    bagian.push(`<div class="kotak"><p class="waspada">Belum ada akun iklan tersimpan. Klik <b>Hubungkan TikTok Ads</b> di halaman TikTok Shop dulu.</p></div>`);
    return halaman('Diagnosa TikTok Ads', bagian.join(''));
  }

  const { appId, secret } = kunciAds();
  const jejak = [];
  const coba = async (judul, path, opsi, paramTampil) => {
    try {
      const r = await panggilAds(path, opsi);
      jejak.push({ judul, path, params: paramTampil ?? opsi.params, ok: true, balasan: r });
      return r;
    } catch (e) {
      jejak.push({ judul, path, params: paramTampil ?? opsi.params, ok: false, galat: e.message, balasan: e.balasan || null });
      return null;
    }
  };

  // 1. akun yang diizinkan, per token
  const tokenUnik = [...new Map(akun.map((a) => [a.auth_id, a.access_token])).entries()];
  for (const [authId, token] of tokenUnik) {
    await coba(`Akun iklan yang diizinkan (token #${authId})`, '/oauth2/advertiser/get/',
      { token, params: { app_id: appId, secret } }, { app_id: appId, secret: '•••' });
  }

  const ringkas = [];
  for (const a of akun) {
    const label = a.advertiser_name || a.advertiser_id;
    const info = await coba(`Info akun ${label}`, '/advertiser/info/', {
      token: a.access_token,
      params: { advertiser_ids: [a.advertiser_id], fields: ['advertiser_id', 'name', 'currency', 'timezone', 'display_timezone'] },
    });
    const i = info?.data?.list?.[0] || {};
    const toko = await coba(`Toko GMV Max ${label}`, '/gmv_max/store/list/',
      { token: a.access_token, params: { advertiser_id: a.advertiser_id } });
    const daftarToko = toko?.data?.store_list || [];

    const gmvPerHari = new Map(hari.map((d) => [d, 0]));
    const omzetPerHari = new Map(hari.map((d) => [d, 0]));
    for (const st of daftarToko.slice(0, 10)) {
      const r = await coba(`GMV Max report ${label} / ${st.store_name || st.store_id}`, '/gmv_max/report/get/', {
        token: a.access_token,
        params: {
          advertiser_id: a.advertiser_id, store_ids: [String(st.store_id)], start_date: dari, end_date: sampai,
          dimensions: ['advertiser_id', 'stat_time_day'], metrics: ['cost', 'net_cost', 'orders', 'cost_per_order', 'gross_revenue', 'roi'],
          page: 1, page_size: 1000,
        },
      });
      if (r) {
        try {
          for (const [d, m] of uraiGmvMaxHarian(r)) {
            if (gmvPerHari.has(d)) { gmvPerHari.set(d, gmvPerHari.get(d) + m.cost); omzetPerHari.set(d, omzetPerHari.get(d) + m.gross_revenue); }
          }
        } catch { /* galat sudah tampil di balasan mentah */ }
      }
    }

    const ttShop = await coba(`Integrated TT_SHOP ${label}`, '/report/integrated/get/', {
      token: a.access_token,
      params: {
        advertiser_id: a.advertiser_id, service_type: 'AUCTION', report_type: 'TT_SHOP', data_level: 'AUCTION_ADVERTISER',
        dimensions: ['advertiser_id', 'country_code', 'stat_time_day'], metrics: ['spend', 'billed_cost'],
        start_date: dari, end_date: sampai, page: 1, page_size: 1000,
      },
    });
    const basic = await coba(`Integrated BASIC ${label}`, '/report/integrated/get/', {
      token: a.access_token,
      params: {
        advertiser_id: a.advertiser_id, service_type: 'AUCTION', report_type: 'BASIC', data_level: 'AUCTION_ADVERTISER',
        dimensions: ['advertiser_id', 'stat_time_day'], metrics: ['spend'],
        start_date: dari, end_date: sampai, page: 1, page_size: 1000,
      },
    });
    ringkas.push({
      label, id: a.advertiser_id, zona: i.timezone || i.display_timezone, uang: i.currency, toko: daftarToko,
      gmv: gmvPerHari, omzet: omzetPerHari,
      tt: ttShop ? uraiIntegratedHarian(ttShop, 'spend') : null,
      basic: basic ? uraiIntegratedHarian(basic, 'spend') : null,
    });
  }

  for (const r of ringkas) {
    const sel = (m, d) => (m ? rupiah(m.get(d) || 0) : '<span class="gagal">gagal</span>');
    bagian.push(`<div class="kotak"><h2>${aman(r.label)} <code>${aman(r.id)}</code></h2>
      <p>Mata uang <b>${aman(r.uang || '—')}</b>, zona waktu <b>${aman(r.zona || '—')}</b>
      ${r.zona ? (zonaSamaWib(r.zona) ? '<span class="ok">(sama dengan WIB)</span>' : '<span class="waspada">(BUKAN UTC+7 — batas hari beda dengan WIB)</span>') : ''}.
      Toko GMV Max: ${r.toko.map((t) => `${aman(t.store_name || '—')} <code>${aman(t.store_id)}</code>${t.is_gmv_max_available === false ? ' (GMV Max tidak tersedia)' : ''}`).join(', ') || '—'}</p>
      <table><tr><th>Hari</th><th>GMV Max cost<br><small>/gmv_max/report/get/</small></th><th>GMV Max omzet</th>
        <th>TT_SHOP spend<br><small>integrated, lama</small></th><th>BASIC spend<br><small>integrated</small></th></tr>
      ${hari.map((d) => `<tr><td>${d}</td><td>${rupiah(r.gmv.get(d))}</td><td>${rupiah(r.omzet.get(d))}</td><td>${sel(r.tt, d)}</td><td>${sel(r.basic, d)}</td></tr>`).join('')}
      </table>
      <div class="catatan">Kalau kolom BASIC jauh lebih kecil dari GMV Max cost, berarti campaign GMV Max tidak ikut di laporan BASIC.
      Sinkron Segawe memakai kolom <b>GMV Max cost</b>. Data GMV Max bisa terlambat sampai 24 jam, jadi hari ini dan kemarin masih bisa berubah.</div>
    </div>`);
  }

  bagian.push(`<div class="kotak"><h2>Balasan mentah</h2>${jejak.map((j) => `<details${j.ok ? '' : ' open'}>
    <summary>${j.ok ? '<span class="ok">OK</span>' : '<span class="gagal">GAGAL</span>'} ${aman(j.judul)} — <code>${aman(j.path)}</code></summary>
    <p>Parameter:</p><pre>${aman(json(j.params))}</pre>
    ${j.galat ? `<p class="gagal">${aman(j.galat)}</p>` : ''}
    <p>Balasan:</p><pre>${aman(json(j.balasan))}</pre></details>`).join('')}</div>`);

  return halaman('Diagnosa TikTok Ads', bagian.join(''));
}
