import Shell from '../../Shell';
import { Galat } from '../../UI';
import { KepalaHalaman, Panel, KotakAngka } from '../../Gurita';
import { FormPemasukan, HapusPemasukan } from './FormPemasukan';
import { ensureSchema } from '@/lib/db';
import { daftarBulan } from '@/lib/keuangan';
import { pemasukanRentang, KATEGORI_PEMASUKAN, AKTIVITAS_PEMASUKAN } from '@/lib/pemasukan';
import { peranSekarang, bolehUang } from '@/lib/auth';
import { rp, rpRingkas, num, tgl, hariJakarta } from '@/lib/fmt';

export const dynamic = 'force-dynamic';

const NAMA_BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const labelBulan = (iso) => { const d = new Date(iso); return `${NAMA_BULAN[d.getUTCMonth()]} ${d.getUTCFullYear()}`; };

/** Pemasukan di luar marketplace (SELURUH-FITUR.md bagian 4). */
export default async function Pemasukan({ searchParams }) {
  const pilihan = daftarBulan(12);
  const b = pilihan.find((x) => x.dari === searchParams?.bulan) || pilihan[0];
  let uang, baris;
  try {
    await ensureSchema();
    uang = bolehUang(await peranSekarang());
    if (uang) baris = await pemasukanRentang(b.dari, b.sampai);
  } catch (e) {
    return <Shell judul="Pemasukan" rute="/keuangan"><Galat pesan={e.message} /></Shell>;
  }
  if (!uang) {
    return (
      <Shell judul="Pemasukan" rute="/keuangan">
        <Galat judul="Halaman ini berisi angka rupiah" pesan="Peranmu tidak diberi izin melihat data keuangan." />
      </Shell>
    );
  }
  const total = baris.reduce((s, r) => s + r.nominal, 0);
  const perKat = KATEGORI_PEMASUKAN.map((k) => ({ k, n: baris.filter((r) => r.kategori === k).reduce((s, r) => s + r.nominal, 0) }));

  return (
    <Shell judul="Pemasukan" rute="/keuangan" judulDiHalaman>
      <div className="g-halaman">
        <KepalaHalaman atas="Di luar Shopee dan TikTok · diketik tangan" judul="Pemasukan">
          <form method="get" className="a-toko">
            <label className="sr" htmlFor="pm-bulan">Bulan</label>
            <select id="pm-bulan" name="bulan" defaultValue={b.dari}>
              {pilihan.map((x) => <option key={x.dari} value={x.dari}>{labelBulan(x.dari)}</option>)}
            </select>
            <button className="btn btn-sm">Terapkan</button>
          </form>
        </KepalaHalaman>

        <div className="g-kotak-grup" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(170px,1fr))' }}>
          <KotakAngka label={`Total ${labelBulan(b.dari)}`} nilai={rpRingkas(total)} sub={`${num(baris.length)} catatan`} />
          {perKat.map((x) => <KotakAngka key={x.k} label={x.k} nilai={rpRingkas(x.n)} sub={`arus kas ${AKTIVITAS_PEMASUKAN[x.k]}`} />)}
        </div>

        <Panel judul="Catat pemasukan">
          <FormPemasukan kategori={KATEGORI_PEMASUKAN} hariIni={hariJakarta()} />
          <p className="g-ket">Masuk ke Arus Kas sesuai aktivitasnya dan ke Laporan Bulanan sebagai pendapatan di luar marketplace.
            Pinjaman dan modal masuk hanya tampil di Arus Kas (pendanaan), tidak dihitung sebagai pendapatan.</p>
        </Panel>

        <Panel judul={`Pemasukan ${labelBulan(b.dari)}`} meta={`${num(baris.length)} baris`}>
          {baris.length ? (
            <div className="table-wrap">
              <table className="g-tabel" style={{ minWidth: 620 }}>
                <thead><tr><th>Tanggal</th><th>Kategori</th><th className="k">Nominal</th><th>Sumber</th><th>Catatan</th><th>Oleh</th><th /></tr></thead>
                <tbody>
                  {baris.map((r) => (
                    <tr key={r.id}>
                      <td>{tgl(r.tanggal)}</td><td>{r.kategori}</td><td className="k">{rp(r.nominal)}</td>
                      <td>{r.sumber || '—'}</td><td className="g-sub">{r.catatan || '—'}</td><td className="g-sub">{r.oleh || '—'}</td>
                      <td><HapusPemasukan id={r.id} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <p className="g-kosong">Belum ada pemasukan di luar marketplace untuk {labelBulan(b.dari)}.</p>}
        </Panel>
      </div>
    </Shell>
  );
}
