import Shell from '../../Shell';
import { Galat } from '../../UI';
import { KepalaHalaman, Panel, KotakAngka, KartuDampak } from '../../Gurita';
import { GarisHarian, Kesimpulan } from '../../Analitik';
import Cetak from '../../Cetak';
import { ensureSchema } from '@/lib/db';
import { daftarBulan } from '@/lib/keuangan';
import { arusKasBulan, peringatanArusKas } from '@/lib/arus-kas';
import { peranSekarang, bolehUang } from '@/lib/auth';
import { rp, rpRingkas, tgl } from '@/lib/fmt';

export const dynamic = 'force-dynamic';

const NAMA_BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const labelBulan = (iso) => { const d = new Date(iso); return `${NAMA_BULAN[d.getUTCMonth()]} ${d.getUTCFullYear()}`; };
const tanda = (n) => (n < 0 ? `(${rp(-n)})` : rp(n));

/** Arus Kas metode langsung (SELURUH-FITUR.md bagian 4). */
export default async function ArusKas({ searchParams }) {
  const pilihan = daftarBulan(12);
  const b = pilihan.find((x) => x.dari === searchParams?.bulan) || pilihan[0];
  let uang, A;
  try {
    await ensureSchema();
    uang = bolehUang(await peranSekarang());
    if (uang) A = await arusKasBulan(b.dari, b.sampai);
  } catch (e) {
    return <Shell judul="Arus Kas" rute="/keuangan"><Galat pesan={e.message} /></Shell>;
  }
  if (!uang) {
    return (
      <Shell judul="Arus Kas" rute="/keuangan">
        <Galat judul="Halaman ini berisi angka rupiah" pesan="Peranmu tidak diberi izin melihat data keuangan." />
      </Shell>
    );
  }
  const awal = A.saldoAwal ?? 0;
  const akhir = awal + A.bersih;
  const peringatan = peringatanArusKas(A);
  let jalan = 0;
  const kumulatif = A.harian.map((h) => { jalan += h.n; return { label: tgl(h.tgl), v: jalan }; });

  return (
    <Shell judul="Arus Kas" rute="/keuangan" judulDiHalaman>
      <div className="g-halaman">
        <KepalaHalaman atas="Metode langsung · dari uang yang tercatat di Segawe" judul={`Arus Kas ${labelBulan(b.dari)}`}>
          <div className="a-kendali tanpa-cetak">
            <form method="get" className="a-toko">
              <label className="sr" htmlFor="ak-bulan">Bulan</label>
              <select id="ak-bulan" name="bulan" defaultValue={b.dari}>
                {pilihan.map((x) => <option key={x.dari} value={x.dari}>{labelBulan(x.dari)}</option>)}
              </select>
              <button className="btn btn-sm">Terapkan</button>
            </form>
            <Cetak label="Unduh PDF" />
          </div>
        </KepalaHalaman>

        <div className="g-kotak-grup" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(170px,1fr))' }}>
          <KotakAngka label="Saldo awal" nilai={A.saldoAwal === null ? '—' : rpRingkas(awal)}
                      sub={A.saldoTanggal ? `foto saldo ${tgl(A.saldoTanggal)}` : 'belum ada foto saldo'} />
          <KotakAngka label="Kas masuk" nilai={rpRingkas(A.masuk)} warna="var(--pos)" />
          <KotakAngka label="Kas keluar" nilai={rpRingkas(A.keluar)} warna="var(--neg)" />
          <KotakAngka label="Saldo akhir" nilai={A.saldoAwal === null ? rpRingkas(A.bersih) : rpRingkas(akhir)}
                      sub={A.saldoAwal === null ? 'hanya arus bersih; saldo awal kosong' : `arus bersih ${rpRingkas(A.bersih)}`} />
        </div>

        {peringatan.length > 0 && (
          <div className="g-daftar" style={{ gap: 8 }}>
            {peringatan.map((p) => <KartuDampak key={p.teks} dampak={p.nada === 'tinggi' ? 'tinggi' : p.nada === 'sedang' ? 'sedang' : 'rendah'} judul={p.teks} />)}
          </div>
        )}

        <Panel judul="Laporan arus kas" meta={labelBulan(b.dari)}>
          <div className="table-wrap">
            <table className="g-tabel ak-tabel" style={{ minWidth: 480 }}>
              <tbody>
                {A.saldoAwal !== null && <tr className="ak-total"><td>Saldo awal</td><td className="k">{rp(awal)}</td></tr>}
                {A.aktivitas.map((a) => (
                  <AktivitasBaris key={a.kunci} a={a} />
                ))}
                <tr className="ak-total"><td>Kenaikan (penurunan) kas bersih</td><td className="k">{tanda(A.bersih)}</td></tr>
                {A.saldoAwal !== null && <tr className="ak-total"><td>Saldo akhir</td><td className="k">{rp(akhir)}</td></tr>}
              </tbody>
            </table>
          </div>
          <p className="g-ket">Dana cair Shopee dihitung sebelum dipotong isi saldo iklan; potongan itu dicatat sebagai kas keluar iklan.
            Pembelian stok diambil dari barang masuk Gudang yang ber-harga beli. Mutasi rekening manual tidak dijumlahkan supaya tidak dobel.</p>
        </Panel>

        {kumulatif.length > 1 && (
          <Panel judul="Kas masuk bersih kumulatif per hari" meta="marketplace dan pemasukan manual, sebelum beban bulanan">
            <GarisHarian titik={kumulatif} label="kas masuk kumulatif" format={rpRingkas} />
            <Kesimpulan>Sampai akhir periode terkumpul {rpRingkas(jalan)} dari dana cair dan pemasukan; beban operasional bulanan belum dikurangkan di garis ini.</Kesimpulan>
          </Panel>
        )}
      </div>
    </Shell>
  );
}

function AktivitasBaris({ a }) {
  return (<>
    <tr className="ak-kepala"><td colSpan={2}>{a.nama}</td></tr>
    {a.baris.map((b) => (
      <tr key={b.nama}>
        <td className="ak-isi">{b.nama}{b.sub && <span className="g-sub"> · {b.sub}</span>}</td>
        <td className="k" style={b.n < 0 ? { color: 'var(--neg)' } : undefined}>{tanda(b.n)}</td>
      </tr>
    ))}
    <tr className="ak-sub"><td>Arus kas bersih {a.nama.toLowerCase().replace('aktivitas ', '')}</td><td className="k">{tanda(a.bersih)}</td></tr>
  </>);
}
