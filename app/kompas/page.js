import Shell from '../Shell';
import RangePicker from '../RangePicker';
import { Galat } from '../UI';
import { KepalaHalaman, Panel, Pil } from '../Gurita';
import { ensureSchema, q } from '@/lib/db';
import { barisAnalitik } from '@/lib/analitik';
import { hitungDOS } from '@/lib/dos';
import { tugasTerbuka } from '../Analitik';
import SkorKesehatan from './SkorKesehatan';
import { rentang, sebelumnya } from '@/lib/rentang';
import { kompas, kuadran } from '@/lib/tambahan';
import { rpRingkas, pct, namaPendek } from '@/lib/fmt';
import { peranSekarang, bolehUang } from '@/lib/auth';

export const dynamic = 'force-dynamic';

const RENTANG = [['30h', '30 hari'], ['bulan-lalu', 'Bulan lalu'], ['90h', '90 hari'], ['custom', 'Kustom']];
const NADA = { andalan: 'baik', tumbuh: 'info', waspada: 'sedang', tinjau: 'tinggi' };
const URUT = ['andalan', 'tumbuh', 'waspada', 'tinjau'];

/**
 * Kompas Bisnis: setiap toko dan produk ditempatkan di empat kuadran menurut
 * dua pertanyaan, "sedang naik atau turun?" (GMV vs periode sebelumnya
 * dengan panjang sama) dan "besar atau kecil?" (porsi GMV). Tiap kuadran
 * membawa satu saran tindakan.
 */
export default async function Kompas({ searchParams }) {
  const kode = RENTANG.some(([k]) => k === searchParams?.r) ? searchParams.r : '30h';
  const r = rentang(kode, searchParams?.dari || null, searchParams?.sampai || null);
  const lalu = sebelumnya(r);

  let d;
  try {
    await ensureSchema();
    if (!bolehUang(await peranSekarang())) {
      return (
        <Shell judul="Kompas Bisnis" rute="/kompas">
          <Galat judul="Kompas Bisnis berisi angka penjualan" pesan="Peranmu tidak diberi izin melihat angka rupiah."
                 detail="Minta pemilik akun menyalakan izin keuangan di halaman Pengguna → Peran." />
        </Shell>
      );
    }
    d = await kompas({ dari: r.dari, sampai: r.sampai, dariLalu: lalu.dari, sampaiLalu: lalu.sampai });
    // Tiga periode berurutan untuk skor dan tren; kueri berat tidak dijalankan bersamaan.
    const ujung = new Date(Math.min(Date.now(), r.sampai));
    const lalu2 = sebelumnya(lalu);
    d.p0 = await barisAnalitik({ dari: r.dari, sampai: ujung });
    d.p1 = await barisAnalitik(lalu);
    d.p2 = await barisAnalitik(lalu2);
    d.dos = await hitungDOS().catch(() => null);
    d.terbuka = await tugasTerbuka(q);
  } catch (e) {
    return (
      <Shell judul="Kompas Bisnis" rute="/kompas">
        <Galat judul="Kompas Bisnis gagal dimuat" pesan={e.message}
               detail={[e.code && `kode: ${e.code}`, e.detail, e.hint].filter(Boolean).join('\n') || null} />
      </Shell>
    );
  }

  const beri = (rows) => {
    const total = rows.reduce((a, x) => a + x.gmv, 0);
    const ambang = rows.length ? 100 / rows.length : 0;
    return rows.map((x) => {
      const tumbuh = x.gmv_lalu ? ((x.gmv - x.gmv_lalu) / x.gmv_lalu) * 100 : (x.gmv > 0 ? 100 : -100);
      const porsi = total ? (x.gmv / total) * 100 : 0;
      return { ...x, tumbuh, porsi, k: kuadran(tumbuh, porsi, ambang) };
    });
  };
  const toko = beri(d.toko);
  const produk = beri(d.produk.slice(0, 30));

  const Kuadran = ({ rows, nama }) => (
    <div className="g-kompas">
      {URUT.map((kk) => {
        const isi = rows.filter((x) => x.k.kunci === kk);
        const contoh = rows.find((x) => x.k.kunci === kk)?.k || kuadran(kk === 'andalan' || kk === 'tumbuh' ? 1 : -1,
          kk === 'andalan' || kk === 'waspada' ? 100 : 0, 50);
        return (
          <div key={kk} className={'g-kompas-sel ' + kk}>
            <div className="g-kompas-kepala">
              <Pil nada={NADA[kk]}>{contoh.label}</Pil>
              <span className="g-sub">{isi.length} {nama}</span>
            </div>
            <p className="g-ket">{contoh.saran}</p>
            <ul>
              {isi.slice(0, 6).map((x) => (
                <li key={x.shop_id || x.sku} title={x.nama}>
                  <span>{namaPendek(x.nama, 40)}{x.platform === 'tiktok' ? ' (TikTok)' : ''}</span>
                  <span className="num" style={{ color: x.tumbuh >= 0 ? 'var(--pos)' : 'var(--neg)' }}>
                    {x.tumbuh >= 0 ? '▲' : '▼'} {pct(Math.abs(Math.max(Math.min(x.tumbuh, 999), -100)), 0)}
                  </span>
                  <span className="t-mute num">{rpRingkas(x.gmv)}</span>
                </li>
              ))}
              {isi.length > 6 && <li className="t-mute">+{isi.length - 6} lainnya</li>}
              {!isi.length && <li className="t-mute">Tidak ada</li>}
            </ul>
          </div>
        );
      })}
    </div>
  );

  return (
    <Shell judul="Kompas Bisnis" rute="/kompas" judulDiHalaman>
      <div className="g-halaman">
        <KepalaHalaman atas={`${r.label} dibanding periode sebelumnya`} judul="Kompas Bisnis">
          <RangePicker aktif={kode} awal={searchParams?.dari || ''} akhir={searchParams?.sampai || ''} pilihan={RENTANG} />
        </KepalaHalaman>
        <SkorKesehatan p0={d.p0} p1={d.p1} p2={d.p2} dos={d.dos} label={r.label} terbuka={d.terbuka} kode={kode} />
        <h2 style={{ fontSize: 15, margin: '8px 0 0' }}>Peta toko dan produk</h2>

        <Panel judul="Toko" meta="naik/turun vs porsi GMV">
          <p className="g-ket">Besar = porsinya di atas rata-rata toko. GMV tanpa pesanan batal.</p>
          {toko.length ? <Kuadran rows={toko} nama="toko" /> : <p className="g-kosong">Belum ada penjualan.</p>}
        </Panel>

        <Panel judul="Produk" meta="30 produk teratas">
          <p className="g-ket">Besar = porsinya di atas rata-rata 30 produk teratas.</p>
          {produk.length ? <Kuadran rows={produk} nama="produk" /> : <p className="g-kosong">Belum ada penjualan.</p>}
        </Panel>
      </div>
    </Shell>
  );
}
