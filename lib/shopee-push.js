import crypto from 'node:crypto';
import { one } from './db';
import { tarikKarenaPush } from './chat';

/**
 * Push Shopee (Live Push). Shopee memberi waktu 2 detik dan mengulang kiriman
 * yang sama, jadi rute hanya memeriksa tanda tangan lalu menjadwalkan tarikan;
 * semua kerja database terjadi setelah jawaban 200 terkirim.
 *
 * Tanda tangan (terbukti lewat verifikasi Console 9 Des 2026): header
 * Authorization = hex HMAC-SHA256(push partner key, "<callback url>|<body>").
 * Kunci live dan kunci Test Push berbeda di Console, jadi keduanya diterima.
 */
const KODE_WEBCHAT = 10;

const kunciPush = () => [['push', process.env.SHOPEE_PUSH_KEY], ['push_uji', process.env.SHOPEE_PUSH_KEY_UJI]]
  .filter(([, v]) => v).map(([n, v]) => [n, v.trim()]);
export const pushDiatur = () => kunciPush().length > 0;

export function alamatPush(req) {
  if (process.env.SHOPEE_PUSH_URL) return process.env.SHOPEE_PUSH_URL.trim();
  const proto = req.headers.get('x-forwarded-proto') || 'https';
  const host = req.headers.get('x-forwarded-host') || req.headers.get('host');
  return `${proto}://${host}${req.nextUrl.pathname}`;
}

/** Memulangkan kunci mana yang cocok; kalau tidak cocok, bentuk header (tanpa isinya) untuk log. */
export function periksaTanda(req, body) {
  const tanda = String(req.headers.get('authorization') || '').trim().toLowerCase();
  if (!tanda) return { sah: false, bentuk: 'header Authorization kosong' };
  const pesan = `${alamatPush(req)}|${body}`;
  for (const [nama, k] of kunciPush()) {
    const hitung = Buffer.from(crypto.createHmac('sha256', k).update(pesan).digest('hex'));
    const t = Buffer.from(tanda);
    if (hitung.length === t.length && crypto.timingSafeEqual(hitung, t)) return { sah: true, varian: nama };
  }
  const jenis = /^[0-9a-f]+$/.test(tanda) ? 'hex' : 'bukan hex';
  return { sah: false, bentuk: `${tanda.length} karakter ${jenis}, alamat ${alamatPush(req)}` };
}

// Push datang beruntun (satu per pesan); satu tarikan per toko per 2 detik cukup.
const antre = new Map();
const JEDA_MS = 2000;

function jadwalkan(shopId, conv) {
  let a = antre.get(shopId);
  if (!a) { a = { convs: new Set(), timer: null, jalan: false, lagi: false }; antre.set(shopId, a); }
  if (conv) a.convs.add(conv);
  if (a.jalan) { a.lagi = true; return; }
  if (!a.timer) a.timer = setTimeout(() => jalankan(shopId), JEDA_MS);
}

async function jalankan(shopId) {
  const a = antre.get(shopId);
  a.timer = null; a.jalan = true; a.lagi = false;
  const convs = [...a.convs];
  a.convs.clear();
  try {
    const toko = await one(`SELECT 1 FROM shops WHERE shop_id::text = $1 AND status = 'active'
                              AND COALESCE(platform, 'shopee') = 'shopee'`, [shopId]);
    if (!toko) console.warn(`[push] webchat toko ${shopId} tidak terdaftar/aktif, diabaikan`);
    else {
      const h = await tarikKarenaPush(shopId, convs);
      console.log(`[push] webchat toko ${shopId}: ${h.dimuat} percakapan dimuat`);
    }
  } catch (e) {
    console.error(`[push] webchat toko ${shopId} gagal: ${e.message}`);
  } finally {
    a.jalan = false;
    if (a.lagi || a.convs.size) a.timer = setTimeout(() => jalankan(shopId), JEDA_MS);
    else antre.delete(shopId);
  }
}

/** Memulangkan alasan singkat untuk log; tidak pernah melempar. */
export function terimaPush(isi) {
  if (Number(isi?.code) !== KODE_WEBCHAT) return `code ${isi?.code} tidak ditangani`;
  const shopId = String(isi.shop_id ?? '');
  if (!/^\d+$/.test(shopId)) return 'shop_id kosong';
  const k = isi.data?.content || {};
  // business_type 11 = chat affiliate dengan seller, bukan pembeli.
  if (Number(k.business_type) === 11) return 'chat affiliate, diabaikan';
  const conv = k.conversation_id != null ? String(k.conversation_id) : null;
  jadwalkan(shopId, conv && /^\d+$/.test(conv) ? conv : null);
  return `webchat ${isi.data?.type || '?'} dijadwalkan`;
}
