import Kerangka from './Kerangka';
import { Galat } from './UI';
import { q, ensureSchema } from '@/lib/db';
import { jam } from '@/lib/fmt';
import { sesi, peranSekarang, bolehRute } from '@/lib/auth';

/**
 * Jumlah pesanan per status untuk sidebar.
 *
 * Satu kueri untuk SEMUA status sekaligus, bukan satu per status —
 * Shell dipakai di setiap halaman, jadi biayanya harus sekecil mungkin.
 * Kegagalannya sengaja ditelan: angka di sidebar adalah pemanis, dan
 * tidak boleh menjatuhkan seluruh halaman kalau kueri ini bermasalah.
 */
let cacheHitung = { pada: 0, nilai: null };

async function hitungPesanan(boleh) {
  if (!boleh) return null;

  /**
   * Hasilnya ditahan 20 detik.
   *
   * Kuerinya menyapu seluruh tabel pesanan — terukur 16 md pada 45 ribu
   * baris. Itu murah sekali, tapi dibayar di SETIAP pemuatan halaman,
   * termasuk halaman yang tidak ada hubungannya dengan pesanan. Menahannya
   * sebentar membuat angkanya tetap terasa hidup tanpa menyapu tabel
   * berulang kali saat orang berpindah-pindah halaman.
   */
  if (cacheHitung.nilai && Date.now() - cacheHitung.pada < 20000) return cacheHitung.nilai;

  try {
    const { STATUS } = await import('@/lib/orders');
    const bagian = STATUS
      .map((x) => `COUNT(*) FILTER (WHERE ${x.cond})::int AS ${x.key}`)
      .join(',\n             ');
    // pesanan_v = Shopee + TikTok, supaya angka di menu sama dengan chip
    // di halaman Pesanan yang kini menggabungkan keduanya.
    const r = await q(`SELECT ${bagian} FROM pesanan_v o`);
    cacheHitung = { pada: Date.now(), nilai: r[0] || null };
    return cacheHitung.nilai;
  } catch { return null; }
}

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

  // Hanya dihitung untuk yang memang boleh membuka halamannya.
  const [hitungPsn, menunggu] = await Promise.all([
    hitungPesanan(bolehRute(p, '/pesanan')),
    bolehRute(p, '/chat') ? import('@/lib/chat').then((m) => m.jumlahMenunggu()).catch(() => null) : null,
  ]);
  const hitung = hitungPsn || menunggu ? { ...(hitungPsn || {}), chat: menunggu } : null;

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
