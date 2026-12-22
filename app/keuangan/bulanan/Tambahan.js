import { Panel, KotakAngka, KartuDampak } from '../../Gurita';
import { Kesimpulan, Arah } from '../../Analitik';
import Simulasi from './Simulasi';
import { laporanKeuangan } from '@/lib/keuangan';
import { potonganBulan } from '@/lib/laporan-bulanan';
import { bahanLabaRugi, insightLabaRugi } from '@/lib/laba-rugi';
import { rp, rpRingkas, num, pct, tgl } from '@/lib/fmt';

const NAMA_BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const labelBulan = (iso) => { const d = new Date(iso); return `${NAMA_BULAN[d.getUTCMonth()]} ${d.getUTCFullYear()}`; };
const kurung = (n) => (n < 0 ? `(${rp(-n)})` : rp(n));

/**
 * Tambahan Laba Rugi di Laporan Bulanan: tabel resmi dengan pilihan basis,
 * tercatat vs realistis, simulasi, harian, pembanding bulan lalu, dan insight.
 * Blok lama di atasnya tidak diubah.
 */
export default async function TambahanLabaRugi({ dipilih, L, pot, leng, basis, sp }) {
  const B = await bahanLabaRugi({ dari: dipilih.dari, sampai: dipilih.sampai, L, pot });
  const d = new Date(dipilih.dari);
  const lalu = {
    dari: new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 1, 1)).toISOString().slice(0, 10),
    sampai: dipilih.dari,
  };
  const Llalu = await laporanKeuangan({ ...lalu, mode: 'bulan' });
  const potLalu = await potonganBulan(lalu.dari, lalu.sampai);

  const t = L.total;
  const cair = basis !== 'semua';
  const pendapatan = cair ? t.penjualan + pot.total : B.semua.pendapatan;
  const potongan = cair ? pot.total : B.semua.potongan;
  const hpp = cair ? t.hpp : B.semua.hpp;
  const bersihMp = pendapatan - potongan;
  const labaKotor = bersihMp - hpp;
  const labaUsaha = labaKotor - t.iklan - t.totalOpex;
  const masukLain = (B.pemasukan['Penjualan offline'] || 0) + (B.pemasukan['Pendapatan lain'] || 0);
  const pr = (x) => (pendapatan ? pct((x / pendapatan) * 100) : '—');

  const rinci = cair ? pot.rinci : [
    ['Potongan asli Shopee (sudah cair)', B.semua.potongan - B.semua.potonganTaksir],
    ['Potongan taksiran (belum cair dan TikTok)', B.semua.potonganTaksir],
  ].filter(([, v]) => v > 0);

  const ringkasBulan = (LL, pp) => {
    const pd = LL.total.penjualan + pp.total;
    return { pendapatan: pd, pesanan: LL.total.pesanan, pot: pd ? (pp.total / pd) * 100 : 0, margin: pd ? (LL.total.nett / pd) * 100 : 0 };
  };
  const ini = ringkasBulan(L, pot), sebelum = ringkasBulan(Llalu, potLalu);

  const R = B.realistis;
  const pendapatanCair = t.penjualan + pot.total;
  const labaRealistis = t.nett - R.total;
  const insight = insightLabaRugi({
    pPot: pendapatanCair ? (pot.total / pendapatanCair) * 100 : 0,
    pIklan: pendapatanCair ? (t.iklan / pendapatanCair) * 100 : 0,
    pOpex: pendapatanCair ? (t.totalOpex / pendapatanCair) * 100 : 0,
    pLaba: pendapatanCair ? (t.nett / pendapatanCair) * 100 : 0,
    skor: leng.skor, porsiTanpaHpp: R.porsiTanpaHpp,
  });

  let jp = 0, jb = 0;
  const kumulatif = B.harian.map((h) => { jp += h.pendapatan; jb += h.biaya; return { label: tgl(h.tgl), v: jp, b: jb }; });
  const awalSim = pendapatanCair ? {
    hpp: Math.round((t.hpp / pendapatanCair) * 1000) / 10, potongan: Math.round((pot.total / pendapatanCair) * 1000) / 10,
    iklan: Math.round((t.iklan / pendapatanCair) * 1000) / 10, opex: Math.round((t.totalOpex / pendapatanCair) * 1000) / 10,
  } : { hpp: 0, potongan: 0, iklan: 0, opex: 0 };
  const tautBasis = (b) => {
    const p = new URLSearchParams({ ...(sp?.bulan ? { bulan: sp.bulan } : {}), ...(b === 'semua' ? { basis: 'semua' } : {}) });
    const s = p.toString();
    return `/keuangan/bulanan${s ? `?${s}` : ''}#laba-rugi`;
  };

  return (<>
    {insight.length > 0 && (
      <Panel judul="Insight dan langkah berikutnya" meta="dari angka terburuk bulan ini">
        <div className="g-dampak-grup">
          {insight.map((x, i) => (
            <KartuDampak key={x.judul} dampak={i === 0 ? 'tinggi' : 'sedang'} judul={x.judul}
                         isi={<>{x.isi} <a href={x.href}>{x.langkah}</a></>} />
          ))}
        </div>
      </Panel>
    )}

    <Panel id="laba-rugi" judul={`Laporan laba rugi ${labelBulan(dipilih.dari)}`}
           meta={<span className="filter-vals tanpa-cetak" style={{ flex: 'none' }}>
             <a className="chip" aria-pressed={cair} href={tautBasis('cair')}>Sudah cair</a>
             <a className="chip" aria-pressed={!cair} href={tautBasis('semua')}>Semua transaksi</a>
           </span>}>
      <div className="table-wrap">
        <table className="g-tabel ak-tabel" style={{ minWidth: 460 }}>
          <thead><tr><th>Pos</th><th className="k">Rupiah</th><th className="k">% pendapatan</th></tr></thead>
          <tbody>
            <tr className="ak-total"><td>Pendapatan{cair ? ' (pesanan cair)' : ` (${num(B.semua.pesanan)} pesanan dibuat)`}</td><td className="k">{rp(pendapatan)}</td><td className="k">100%</td></tr>
            <tr className="ak-kepala"><td colSpan={3}>Potongan platform</td></tr>
            {rinci.map(([n, v]) => <tr key={n}><td className="ak-isi">{n}</td><td className="k">{kurung(-v)}</td><td className="k">{pr(v)}</td></tr>)}
            <tr className="ak-sub"><td>Pendapatan bersih</td><td className="k">{rp(bersihMp)}</td><td className="k">{pr(bersihMp)}</td></tr>
            <tr><td className="ak-isi">HPP{!cair && B.semua.hppTaksir > 0 ? ' (termasuk taksiran untuk SKU tanpa HPP)' : ''}</td><td className="k">{kurung(-hpp)}</td><td className="k">{pr(hpp)}</td></tr>
            <tr className="ak-sub"><td>Laba kotor</td><td className="k">{kurung(labaKotor)}</td><td className="k">{pr(labaKotor)}</td></tr>
            <tr><td className="ak-isi">Iklan</td><td className="k">{kurung(-t.iklan)}</td><td className="k">{pr(t.iklan)}</td></tr>
            <tr><td className="ak-isi">Beban operasional</td><td className="k">{kurung(-t.totalOpex)}</td><td className="k">{pr(t.totalOpex)}</td></tr>
            <tr className="ak-total"><td>Laba bersih marketplace</td><td className="k">{kurung(labaUsaha)}</td><td className="k">{pr(labaUsaha)}</td></tr>
            {masukLain > 0 && (<>
              <tr><td className="ak-isi">Pemasukan di luar marketplace</td><td className="k">{rp(masukLain)}</td><td className="k" /></tr>
              <tr className="ak-total"><td>Laba bersih termasuk pemasukan lain</td><td className="k">{kurung(labaUsaha + masukLain)}</td><td className="k" /></tr>
            </>)}
          </tbody>
        </table>
      </div>
      <p className="g-ket">{cair
        ? 'Basis sudah cair: pesanan yang dananya cair bulan ini, angka yang sama dengan blok di atas.'
        : 'Basis semua transaksi: pesanan yang dibuat bulan ini dan tidak batal. Potongan yang belum cair dan TikTok memakai tarif terukur.'}
        {' '}Iklan dan beban operasional sama di kedua basis. Pemasukan di luar marketplace dari halaman Pemasukan; penjualan offline tidak ber-HPP.</p>
    </Panel>

    <div className="g-baris-panel">
      <Panel className="g-sempit" judul="Margin tercatat vs realistis" meta="basis sudah cair">
        <div className="g-kotak-grup" style={{ gridTemplateColumns: '1fr 1fr' }}>
          <KotakAngka label="Tercatat" nilai={pendapatanCair ? pct((t.nett / pendapatanCair) * 100) : '—'} sub={rpRingkas(t.nett)} />
          <KotakAngka label="Realistis" nilai={pendapatanCair ? pct((labaRealistis / pendapatanCair) * 100) : '—'} sub={rpRingkas(labaRealistis)}
                      warna={labaRealistis < t.nett ? 'var(--warn)' : undefined} />
        </div>
        <div className="g-daftar" style={{ gap: 6, marginTop: 10 }}>
          <div className="g-baris-atas"><span>HPP yang belum terisi ({pct(R.porsiTanpaHpp * 100)} penjualan)</span><b className="num">{rpRingkas(R.hppTersembunyi)}</b></div>
          <div className="g-baris-atas"><span>Iklan hari yang belum tercatat ({R.hariIklan}/{R.hariLewat} hari ada)</span><b className="num">{rpRingkas(R.iklanTersembunyi)}</b></div>
          <div className="g-baris-atas"><span>Beban operasional{R.sumberOpex ? ` (pakai ${labelBulan(R.sumberOpex)})` : ''}</span><b className="num">{rpRingkas(R.opexTersembunyi)}</b></div>
        </div>
        <Kesimpulan>{R.total > 0 ? `Sekitar ${rpRingkas(R.total)} biaya belum masuk laporan karena data belum lengkap.` : 'Tidak ada celah data yang terdeteksi; margin tercatat sudah realistis.'}</Kesimpulan>
      </Panel>
      <Panel className="g-lebar" judul="Simulasi laba" meta="tidak mengubah laporan">
        {pendapatanCair ? <Simulasi pendapatan={pendapatanCair} awal={awalSim} />
          : <p className="g-kosong">Belum ada pesanan cair bulan ini untuk disimulasikan.</p>}
      </Panel>
    </div>

    <div className="g-baris-panel">
      <Panel className="g-lebar" judul="Pendapatan vs biaya per hari" meta="kumulatif · tanggal pesanan">
        {kumulatif.length > 1 ? (<>
          <GarisDua titik={kumulatif} />
          <div className="ul-legenda">
            <span><i style={{ background: 'var(--brand)', width: 14, height: 3 }} />pendapatan kumulatif</span>
            <span><i style={{ background: 'var(--neg)', width: 14, height: 3 }} />biaya kumulatif</span>
          </div>
          <Kesimpulan>
            Sampai {kumulatif[kumulatif.length - 1].label}: pendapatan {rpRingkas(jp)}, biaya {rpRingkas(jb)} (potongan, HPP, iklan, opex dibagi rata per hari);
            {jp > jb ? ` sisa ${rpRingkas(jp - jb)}.` : ` kurang ${rpRingkas(jb - jp)}.`}
          </Kesimpulan>
        </>) : <p className="g-kosong">Belum cukup hari berjalan untuk digambar.</p>}
      </Panel>
      <Panel className="g-sempit" judul={`Dibanding ${labelBulan(lalu.dari)}`} meta="basis sudah cair">
        <div className="g-daftar" style={{ gap: 8 }}>
          <div className="g-baris-atas"><span>Pendapatan</span><b className="num">{rpRingkas(ini.pendapatan)} <Arah nilai={sebelum.pendapatan ? ((ini.pendapatan - sebelum.pendapatan) / sebelum.pendapatan) * 100 : null} /></b></div>
          <div className="g-baris-atas"><span>Pesanan</span><b className="num">{num(ini.pesanan)} <Arah nilai={sebelum.pesanan ? ((ini.pesanan - sebelum.pesanan) / sebelum.pesanan) * 100 : null} /></b></div>
          <div className="g-baris-atas"><span>Potongan</span><b className="num">{pct(ini.pot)} <Arah nilai={ini.pot - sebelum.pot} balik satuan="poin" /></b></div>
          <div className="g-baris-atas"><span>Margin bersih</span><b className="num">{pct(ini.margin)} <Arah nilai={ini.margin - sebelum.margin} satuan="poin" /></b></div>
        </div>
        <p className="g-ket">{labelBulan(lalu.dari)}: pendapatan {rpRingkas(sebelum.pendapatan)}, potongan {pct(sebelum.pot)}, margin {pct(sebelum.margin)}.</p>
      </Panel>
    </div>
  </>);
}

/** Dua garis kumulatif: pendapatan (v) dan biaya (b). */
function GarisDua({ titik }) {
  const W = 600, H = 170;
  const maks = Math.max(...titik.map((t) => Math.max(t.v, t.b)), 1);
  const x = (i) => (i / Math.max(titik.length - 1, 1)) * W;
  const y = (v) => H - 8 - (v / maks) * (H - 24);
  const akhir = titik[titik.length - 1];
  return (
    <svg role="img" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" style={{ width: '100%', height: H }}
         aria-label={`Pendapatan kumulatif ${rpRingkas(akhir.v)}, biaya kumulatif ${rpRingkas(akhir.b)}`}>
      <polyline points={titik.map((t, i) => `${x(i)},${y(t.v)}`).join(' ')} fill="none" stroke="var(--brand)" strokeWidth="2.5" vectorEffect="non-scaling-stroke" />
      <polyline points={titik.map((t, i) => `${x(i)},${y(t.b)}`).join(' ')} fill="none" stroke="var(--neg)" strokeWidth="2" strokeDasharray="6 4" vectorEffect="non-scaling-stroke" />
      {titik.map((t, i) => (
        <rect key={i} x={x(i) - 4} y={0} width={8} height={H} fill="transparent">
          <title>{`${t.label}: pendapatan ${rpRingkas(t.v)}, biaya ${rpRingkas(t.b)}`}</title>
        </rect>
      ))}
    </svg>
  );
}
