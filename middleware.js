import { NextResponse } from 'next/server';

/**
 * Rute yang boleh diakses tanpa sesi.
 *
 * /api/tiktok/callback ditambahkan karena TikTok Shop mengembalikan
 * pembeli otorisasi ke alamat itu TANPA membawa cookie sesi kita.
 * Kalau tidak dilewatkan, middleware mengalihkannya ke /login dan
 * authorization code hilang begitu saja — persis pola yang dulu
 * menimpa icon.png. Reviewer TikTok pun hanya akan melihat halaman
 * login, bukan callback.
 *
 * Perhatikan bentuk pemeriksaannya: `pathname.startsWith(p + '/')`
 * membuat SELURUH cabang di bawah alamat ini ikut bebas. Jangan
 * menaruh endpoint TikTok lain (sinkron, tarik pesanan, tukar token
 * ulang) di bawah /api/tiktok/callback/... — taruh di /api/tiktok/...
 * supaya tetap terlindungi sesi.
 */
// /api/shopee/push: Live Push Shopee datang tanpa cookie; dijaga tanda tangan Authorization di rutenya.
// /api/tiktok-ads/callback: TikTok Marketing API mengembalikan pengguna tanpa cookie sesi kita
//   (state HMAC TIKTOK_ADS_SECRET). Rute TikTok Ads lain (otorisasi, diagnosa, tarik, peta) TETAP wajib login —
//   jangan taruh rute lain di bawah .../callback/ (pemeriksaan memakai startsWith(p + '/')).
// /api/tiktok/webhook: webhook TikTok Shop (chat NEW_MESSAGE/NEW_CONVERSATION) datang tanpa cookie; dijaga
//   tanda tangan Authorization (HMAC app_key + body) di rutenya. Sengaja BUKAN di bawah /api/tiktok/callback.
const BEBAS = ['/login', '/api/login', '/api/auth/callback', '/api/tiktok/callback', '/api/tiktok-ads/callback', '/api/cron', '/api/shopee/push', '/api/tiktok/webhook'];

/**
 * Middleware berjalan di edge runtime: tidak bisa menyentuh Postgres.
 * Karena itu peran ikut dititipkan di dalam cookie bertanda tangan,
 * dan tanda tangannya diperiksa di sini memakai Web Crypto.
 */
function b64urlToBytes(s) {
  const b = s.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b + '='.repeat((4 - (b.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}
function bytesToB64url(buf) {
  let s = '';
  for (const b of new Uint8Array(buf)) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function bacaTiket(nilai, rahasia) {
  if (!nilai || !nilai.includes('.')) return null;
  const [isi, tanda] = nilai.split('.');
  const kunci = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(rahasia),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', kunci, new TextEncoder().encode(isi));
  if (bytesToB64url(sig) !== tanda) return null;
  try {
    const data = JSON.parse(new TextDecoder().decode(b64urlToBytes(isi)));
    if (!data.exp || data.exp < Date.now()) return null;
    return data;
  } catch { return null; }
}

/**
 * Izin dibaca dari tiket, bukan dari daftar tetap — peran kini dibuat
 * sendiri dan tersimpan di database. Middleware tidak bisa menyentuh
 * Postgres, jadi ini lapis pertama; Shell memeriksa ulang ke database
 * tiap halaman supaya perubahan peran langsung berlaku.
 */
function boleh(tiket, path) {
  const r = tiket?.rute || [];
  if (r.includes('*')) return true;
  return r.some((x) => (x === '/' ? path === '/' : path === x || path.startsWith(x + '/')));
}

const IKON = new Set(['/favicon.ico', '/icon.png', '/apple-icon.png']);

/**
 * ── Penahan pemindai ──
 *
 * Des 2026: pemindai otomatis ("InfraSec Scanner", "Nuclei") dari beberapa
 * IP Google Cloud menembak /login ±144 ribu kali seminggu lewat domain
 * Railway lama. Tiap tembakan dibalas halaman login ±12 KB — sekitar 1,6 GB
 * egress publik per minggu, dua pertiga dari seluruh respons NSC.
 *
 * 1. User agent pemindai yang menyebut dirinya sendiri → 403, tanpa isi.
 * 2. /login hanya untuk GET/HEAD. Form login mengirim ke /api/login, jadi
 *    POST/PUT/DELETE ke /login tidak pernah berasal dari pengguna sungguhan.
 * 3. /login dibatasi per IP: lebih dari BATAS_LOGIN kali dalam 10 menit
 *    → 429 tanpa isi. Orang yang membuka halaman login tidak akan mendekati
 *    angka itu; penghitungnya per proses dan hilang saat deploy ulang.
 */
const UA_PEMINDAI = /InfraSec Scanner|Nuclei|sqlmap|nikto|zgrab|masscan|wpscan|dirbuster|gobuster|ffuf/i;
const JENDELA_MS = 10 * 60 * 1000;
const BATAS_LOGIN = 200;   // longgar: satu kantor bisa berbagi IP, dan sesi kedaluwarsa ikut dialihkan ke /login
const hitungLogin = new Map();   // ip → { awal, n }

function ipDari(req) {
  const xf = req.headers.get('x-forwarded-for') || '';
  return (xf.split(',')[0] || req.headers.get('x-real-ip') || '').trim() || 'tanpa-ip';
}

function terlaluSering(ip) {
  const kini = Date.now();
  if (hitungLogin.size > 5000) {         // jangan sampai peta membengkak
    for (const [k, v] of hitungLogin) if (kini - v.awal > JENDELA_MS) hitungLogin.delete(k);
  }
  const c = hitungLogin.get(ip);
  if (!c || kini - c.awal > JENDELA_MS) { hitungLogin.set(ip, { awal: kini, n: 1 }); return false; }
  c.n++;
  return c.n > BATAS_LOGIN;
}

export async function middleware(req) {
  const { pathname } = req.nextUrl;

  if (UA_PEMINDAI.test(req.headers.get('user-agent') || '')) {
    return new NextResponse(null, { status: 403 });
  }
  if (pathname === '/login') {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      return new NextResponse(null, { status: 405, headers: { Allow: 'GET, HEAD' } });
    }
    if (terlaluSering(ipDari(req))) {
      return new NextResponse(null, { status: 429, headers: { 'Retry-After': '600' } });
    }
  }

  if (BEBAS.some((p) => pathname === p || pathname.startsWith(p + '/'))) return NextResponse.next();
  // Ketiga berkas ikon dilewatkan tanpa memeriksa sesi. Matcher di bawah
  // sudah mengecualikannya, tapi pemeriksaan di sini jadi jaring kedua —
  // ikon yang dialihkan ke /login akan tampil sebagai kotak kosong di tab,
  // dan penyebabnya sulit ditebak karena halamannya sendiri normal.
  if (pathname.startsWith('/_next') || IKON.has(pathname)) return NextResponse.next();

  const tiket = await bacaTiket(req.cookies.get('nsc_session')?.value,
                                process.env.APP_SESSION_TOKEN || 'dev-token');
  if (!tiket) {
    const url = req.nextUrl.clone();
    url.pathname = '/login'; url.search = '';
    return NextResponse.redirect(url);
  }

  // API selain yang bebas: cukup punya tiket sah.
  if (pathname.startsWith('/api/')) return NextResponse.next();

  if (!boleh(tiket, pathname)) {
    const url = req.nextUrl.clone();
    url.pathname = '/dilarang'; url.search = '';
    return NextResponse.rewrite(url);
  }
  return NextResponse.next();
}

/**
 * Berkas ikon dilewatkan tanpa pemeriksaan sesi.
 *
 * favicon.ico sudah dikecualikan sejak dulu, tapi icon.png dan
 * apple-icon.png belum — keduanya kena pengalihan ke /login. Akibatnya
 * ikon tidak muncul di halaman login, dan gagal diambil saat aplikasinya
 * dipasang ke layar utama atau dijadikan bookmark, karena permintaan itu
 * tidak selalu membawa cookie sesi.
 *
 * Ikon bukan data rahasia, jadi tidak ada yang bocor dengan melewatkannya.
 *
 * manifest.webmanifest dan sw.js juga dilewatkan. Keduanya diminta browser
 * SEBELUM (dan kadang tanpa) cookie sesi saat aplikasi dipasang ke layar
 * utama; kalau kena pengalihan ke /login, pemasangan PWA gagal diam-diam.
 * Isinya cuma nama, warna, dan aturan cache — tidak ada data toko.
 *
 * Callback TikTok TIDAK perlu masuk matcher — matcher hanya menentukan
 * berkas mana yang middleware-nya tidak dijalankan sama sekali, sementara
 * callback tetap perlu melewati fungsi di atas (dan dilepas lewat BEBAS).
 */
export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|icon.png|apple-icon.png|icon-192.png|icon-512.png|maskable-512.png|manifest.webmanifest|sw.js).*)'],
};
