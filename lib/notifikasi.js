import { q } from './db';
import { hitungDOS, ringkasDOS } from './dos';

/**
 * Isi lonceng di topbar. Hanya di dalam aplikasi; tidak ada kiriman keluar.
 * Hitungannya ditahan sebentar karena lonceng diminta dari setiap halaman.
 */
const tahan = new Map();
async function ditahan(kunci, ms, fn) {
  const c = tahan.get(kunci);
  if (c && Date.now() - c.pada < ms) return c.nilai;
  const nilai = await fn().catch(() => null);
  tahan.set(kunci, { pada: Date.now(), nilai });
  return nilai;
}

export async function daftarNotifikasi(boleh) {
  const [chat, kirim, retur, ulasan, stok] = await Promise.all([
    boleh('/chat') ? ditahan('chat', 20e3, async () => {
      const { jumlahMenunggu } = await import('./chat');
      return jumlahMenunggu();
    }) : null,
    boleh('/pesanan') ? ditahan('kirim', 60e3, async () => (await q(
      `SELECT COUNT(*)::int AS n FROM orders
        WHERE ship_by_date IS NOT NULL AND ship_by_date < now()
          AND status IN ('READY_TO_SHIP','RETRY_SHIP','PROCESSED')`))[0].n) : null,
    boleh('/pesanan') ? ditahan('retur', 60e3, async () => (await q(
      `SELECT COUNT(*)::int AS n FROM returns
        WHERE due_date IS NOT NULL AND due_date > now() AND due_date < now() + interval '48 hours'
          AND status NOT IN ('CLOSED','CANCELLED','JUDGING','ACCEPTED','REFUND_PAID')`))[0].n) : null,
    boleh('/produk') ? ditahan('ulasan', 60e3, async () => (await q(
      `SELECT COUNT(*)::int AS n FROM ulasan
        WHERE rating <= 2 AND balasan IS NULL AND dibuat > now() - interval '7 days'`))[0].n) : null,
    boleh('/gudang') ? ditahan('stok', 10 * 60e3, async () => {
      const r = ringkasDOS(await hitungDOS());
      return r.pesan + r.habis;
    }) : null,
  ]);
  return [
    { kunci: 'chat', n: chat, judul: 'pembeli menunggu balasan chat', href: '/chat?f=belum', nada: 'tinggi' },
    { kunci: 'kirim', n: kirim, judul: 'pesanan lewat batas kirim', href: '/pesanan?s=semua&kadaluarsa=lewat', nada: 'tinggi' },
    { kunci: 'retur', n: retur, judul: 'retur bertenggat dalam 48 jam', href: '/pesanan/retur?f=perlu', nada: 'tinggi' },
    { kunci: 'ulasan', n: ulasan, judul: 'ulasan bintang 1–2 baru belum dibalas', href: '/produk/ulasan?b=rendah&r=belum&w=7', nada: 'sedang' },
    { kunci: 'stok', n: stok, judul: 'SKU saatnya pesan stok', href: '/gudang/dos?f=pesan', nada: 'sedang' },
  ].filter((x) => x.n !== null);
}
