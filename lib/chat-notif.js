import webpush from 'web-push';
import { q, one, ensureSchema } from './db';
import { bolehRute } from './auth';
import { PLATFORM, labelJenis } from './chat';

/**
 * Notifikasi chat lewat Web Push. Isi pesan dienkripsi untuk browser
 * penerima; layanan push (Google, Mozilla, Apple) tidak bisa membacanya.
 * Isi push tidak disimpan di database.
 */

const SUBJEK = () => process.env.APP_URL || 'mailto:admin@localhost';

let kunciCache = null;
export async function kunciVapid() {
  if (kunciCache) return kunciCache;
  if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) {
    kunciCache = { publik: process.env.VAPID_PUBLIC_KEY, privat: process.env.VAPID_PRIVATE_KEY };
    return kunciCache;
  }
  let r = await one(`SELECT publik, privat FROM push_vapid WHERE id = 1`);
  if (!r) {
    const k = webpush.generateVAPIDKeys();
    // Dua server yang membuat bersamaan: yang kalah memakai kunci pemenang.
    await q(`INSERT INTO push_vapid (id, publik, privat) VALUES (1, $1, $2) ON CONFLICT (id) DO NOTHING`,
      [k.publicKey, k.privateKey]);
    r = await one(`SELECT publik, privat FROM push_vapid WHERE id = 1`);
  }
  kunciCache = r;
  return r;
}

const AMAN = /^https:\/\/[^\s]+$/;
const B64URL = /^[A-Za-z0-9_-]+={0,2}$/;

export function langgananSah(l) {
  return l && AMAN.test(String(l.endpoint || '')) && String(l.endpoint).length <= 1000
    && B64URL.test(String(l.keys?.p256dh || '')) && B64URL.test(String(l.keys?.auth || ''));
}

export async function simpanLangganan(l, sesi, perangkat) {
  await q(`
    INSERT INTO push_langganan (endpoint, p256dh, auth, pengguna_id, nama, perangkat)
    VALUES ($1, $2, $3, $4, $5, $6)
    ON CONFLICT (endpoint) DO UPDATE SET p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth,
      pengguna_id = EXCLUDED.pengguna_id, nama = EXCLUDED.nama, perangkat = EXCLUDED.perangkat, gagal = 0`,
    [l.endpoint, l.keys.p256dh, l.keys.auth, Number(sesi?.id) || 0, sesi?.nama || null,
     String(perangkat || '').slice(0, 120) || null]);
}

/** Hanya pemilik langganan yang boleh menghapusnya. */
export async function hapusLangganan(endpoint, sesi) {
  await q(`DELETE FROM push_langganan WHERE endpoint = $1 AND pengguna_id = $2`, [String(endpoint || ''), Number(sesi?.id) || 0]);
}

export async function terdaftar(endpoint, sesi) {
  return !!(await one(`SELECT 1 AS ada FROM push_langganan WHERE endpoint = $1 AND pengguna_id = $2`,
    [String(endpoint || ''), Number(sesi?.id) || 0]));
}

/**
 * Langganan yang pemiliknya masih boleh membuka /chat. Izin dibaca dari
 * database setiap kali, supaya akun yang dinonaktifkan atau dicabut aksesnya
 * langsung berhenti menerima isi chat. Akun master (id 0) selalu boleh.
 */
async function penerima(penggunaId = null) {
  await ensureSchema();
  const rows = await q(`
    SELECT l.*, u.aktif, r.rute
      FROM push_langganan l
      LEFT JOIN users u ON u.id = l.pengguna_id
      LEFT JOIN roles r ON r.id = u.role_id
     ${penggunaId != null ? 'WHERE l.pengguna_id = $1' : ''}`, penggunaId != null ? [penggunaId] : []);
  return rows.filter((l) => Number(l.pengguna_id) === 0 || (l.aktif && bolehRute({ rute: l.rute || [] }, '/chat')));
}

async function kirimKe(daftar, data) {
  const k = await kunciVapid();
  const isi = JSON.stringify(data);
  let terkirim = 0;
  await Promise.all(daftar.map(async (l) => {
    try {
      await webpush.sendNotification({ endpoint: l.endpoint, keys: { p256dh: l.p256dh, auth: l.auth } }, isi, {
        vapidDetails: { subject: SUBJEK(), publicKey: k.publik, privateKey: k.privat },
        TTL: 3600, urgency: 'high', timeout: 10000,
      });
      terkirim++;
      await q(`UPDATE push_langganan SET terakhir_kirim = now(), gagal = 0 WHERE endpoint = $1`, [l.endpoint]);
    } catch (e) {
      // 404/410: langganan sudah dicabut di browser. Selain itu hitung, buang setelah 10 kali beruntun.
      if (e?.statusCode === 404 || e?.statusCode === 410) {
        await q(`DELETE FROM push_langganan WHERE endpoint = $1`, [l.endpoint]);
      } else {
        await q(`UPDATE push_langganan SET gagal = gagal + 1 WHERE endpoint = $1`, [l.endpoint]);
        await q(`DELETE FROM push_langganan WHERE endpoint = $1 AND gagal >= 10`, [l.endpoint]);
        console.error(`[notif] gagal kirim (HTTP ${e?.statusCode || '-'})`);
      }
    }
  }));
  return { terkirim, total: daftar.length };
}

const potong = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/** Satu notifikasi per percakapan; `pesan` = pesan pembeli yang baru tersimpan, urut lama ke baru. */
export async function notifPesanPembeli(shopId, conv, pesan, platform = PLATFORM) {
  if (!pesan.length) return;
  const daftar = await penerima();
  if (!daftar.length) return;
  const info = await one(`
    SELECT c.pembeli_username, t.nama AS toko
      FROM chat_percakapan c
      LEFT JOIN toko_semua t ON t.platform = c.platform AND t.shop_id = c.shop_id
     WHERE c.platform = $1 AND c.shop_id = $2 AND c.conversation_id = $3`, [platform, String(shopId), String(conv)]);
  const akhir = pesan[pesan.length - 1];
  const teks = akhir.teks ? String(akhir.teks).replace(/\s+/g, ' ').trim() : `[${labelJenis(akhir.jenis)}]`;
  const nama = info?.pembeli_username || 'Pembeli';
  await kirimKe(daftar, {
    judul: pesan.length > 1 ? `${nama} (${pesan.length} pesan baru)` : nama,
    isi: potong(`${info?.toko ? `${info.toko} · ` : ''}${teks}`, 160),
    url: `/chat?c=${shopId}:${conv}`,
    tag: `chat-${shopId}-${conv}`,
  });
}

export async function notifUji(sesi) {
  const daftar = await penerima(Number(sesi?.id) || 0);
  return kirimKe(daftar, {
    judul: 'Notifikasi Segawe Seller Center aktif', isi: 'Pesan baru dari pembeli akan muncul seperti ini.',
    url: '/chat', tag: 'chat-uji',
  });
}
