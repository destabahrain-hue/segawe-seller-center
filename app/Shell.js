import Kerangka from './Kerangka';
import { Galat } from './UI';
import { q, ensureSchema } from '@/lib/db';
import { jam } from '@/lib/fmt';
import { sesi, peranSekarang, bolehRute } from '@/lib/auth';

/** "9 toko · sinkron 4 menit lalu" untuk topbar. */
async function terakhirSinkron() {
  try {
    const r = await q(`SELECT (SELECT COUNT(*) FROM shops)::int
                            + COALESCE((SELECT COUNT(*) FROM tiktok_shops), 0)::int AS toko,
                              (SELECT MAX(last_sync_at) FROM shops) AS t`);
    const { toko, t } = r[0] || {};
    if (!t) return `${toko || 0} toko · belum pernah sinkron`;
    const menit = Math.max(Math.round((Date.now() - new Date(t).getTime()) / 60000), 0);
    const kapan = menit < 1 ? 'baru saja'
      : menit < 60 ? `${menit} menit lalu`
      : menit < 24 * 60 ? `${Math.floor(menit / 60)} jam lalu`
      : jam(t);
    return `${toko} toko · sinkron ${kapan}`;
  } catch { return 'Belum pernah sinkron'; }
}

/**
 * Kerangka semua halaman, sekaligus penjaga izin lapis kedua.
 *
 * Middleware sudah menjaga rute memakai izin dari cookie, tapi cookie bisa
 * basi kalau peran baru saja diubah. Di sini izinnya dibaca ulang dari
 * database, jadi perubahan peran berlaku seketika.
 */
export default async function Shell({ judul, kanan, rute = null, judulDiHalaman = false, children }) {
  // Migrasi membuat ulang view pesanan_v. Kueri sidebar yang jalan bersamaan
  // dengan migrasi itu bisa saling kunci (deadlock 40P01), jadi tunggu dulu.
  await ensureSchema().catch(() => {});
  const [sinkron, s, peran] = await Promise.all([
    terakhirSinkron(), Promise.resolve(sesi()), peranSekarang(),
  ]);

  const p = peran || { nama: 'Tanpa peran', rute: [], uang: false, kelola: false };
  const ditolak = rute && !bolehRute(p, rute);

  // Angka per status pesanan ada di kartu halaman Pesanan, jadi sidebar hanya butuh angka chat.
  const menunggu = bolehRute(p, '/chat')
    ? await import('@/lib/chat').then((m) => m.jumlahMenunggu()).catch(() => null) : null;
  const hitung = menunggu ? { chat: menunggu } : null;

  return (
    <Kerangka
      sidebar={{ peran: p.nama, nama: s?.nama || '', rute: p.rute, hitung }}
      topbar={{ judul, kanan: ditolak ? null : kanan, sinkron, nama: s?.nama || '', peran: p.nama,
                judulDiHalaman: judulDiHalaman && !ditolak }}>
      {ditolak ? (
        <Galat judul="Halaman ini di luar aksesmu"
               pesan={`Akunmu berperan ${p.nama}, dan peran itu tidak diberi akses ke halaman ini.`}
               detail="Minta pemilik akun menambahkan izinnya di halaman Pengguna → Peran." />
      ) : children}
    </Kerangka>
  );
}
