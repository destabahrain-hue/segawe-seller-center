import Shell from '../Shell';
import { Galat } from '../UI';
import { KepalaHalaman } from '../Gurita';
import Kalkulator from './Kalkulator';
import { ensureSchema, q } from '@/lib/db';
import { tarifPlatform } from '@/lib/report';
import { tarifTiktok } from '@/lib/gabung';
import { peranSekarang, bolehUang } from '@/lib/auth';
import { hariJakarta } from '@/lib/fmt';

export const dynamic = 'force-dynamic';

/**
 * Kalkulator Harga. Potongan marketplace diisi dari tarif yang DIUKUR
 * (Shopee: omzet − dana cair 180 hari; TikTok: statement 90 hari), HPP dari
 * Master SKU per hari ini. Semua angka bisa diubah; tidak ada yang disimpan.
 */
export default async function KalkulatorHarga() {
  let d;
  try {
    await ensureSchema();
    if (!bolehUang(await peranSekarang())) {
      return (
        <Shell judul="Kalkulator Harga" rute="/kalkulator-harga">
          <Galat judul="Kalkulator Harga memakai HPP" pesan="Peranmu tidak diberi izin melihat angka rupiah."
                 detail="Minta pemilik akun menyalakan izin keuangan di halaman Pengguna → Peran." />
        </Shell>
      );
    }
    const hari = hariJakarta();
    const [sp, tt, sku] = await Promise.all([
      tarifPlatform().catch(() => null),
      tarifTiktok().catch(() => null),
      q(`SELECT m.id, m.code, m.name, m.kind,
                CASE WHEN m.kind = 'paket'
                     THEN (SELECT COALESCE(SUM(c.qty * hpp_pada(c.child_id, $1::date)), 0)
                             FROM master_sku_component c WHERE c.parent_id = m.id)
                     ELSE hpp_pada(m.id, $1::date) END AS hpp
           FROM master_sku m ORDER BY m.code`, [hari]).catch(() => []),
    ]);
    d = {
      tarif: {
        shopee: sp ? { nilai: (sp.global ?? sp.cadangan) * 100, asal: sp.global !== null ? `diukur dari ${sp.sampel.toLocaleString('id-ID')} pesanan cair` : 'perkiraan cadangan' } : null,
        tiktok: tt ? { nilai: tt.tarif(null) * 100, asal: tt.asal(null) === 'cadangan' ? 'perkiraan cadangan' : 'diukur dari statement 90 hari' } : null,
      },
      sku: sku.map((s) => ({ id: String(s.id), kode: s.code, nama: s.name, hpp: Number(s.hpp) || 0 })),
    };
  } catch (e) {
    return (
      <Shell judul="Kalkulator Harga" rute="/kalkulator-harga">
        <Galat judul="Kalkulator Harga gagal dimuat" pesan={e.message} />
      </Shell>
    );
  }

  return (
    <Shell judul="Kalkulator Harga" rute="/kalkulator-harga" judulDiHalaman>
      <div className="g-halaman">
        <KepalaHalaman atas="Hitung sebelum memasang harga atau promo" judul="Kalkulator Harga" />
        <Kalkulator tarif={d.tarif} sku={d.sku} />
      </div>
    </Shell>
  );
}
