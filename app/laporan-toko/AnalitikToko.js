import { Panel, KotakAngka, Pil } from '../Gurita';
import { Kesimpulan, Tindakan, Arah, PetaPanas, DataKurang } from '../Analitik';
import UnduhCsv from '../UnduhCsv';
import { jumlah, ringkasPer, arah, perJam, jamEmas, perTanggal, perHariMinggu, ritmeBulanan, kuartilTertimbang } from '@/lib/analitik-hitung';
import { rpRingkas, num, pct, namaPendek } from '@/lib/fmt';

const HARI = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu'];
const jj = (j) => `${String(j).padStart(2, '0')}.00`;

/** Ukuran profil kekuatan; skor = nilai toko ÷ nilai toko terbaik × 100. */
const PROFIL = [
  ['Nilai pesanan', (t) => t.rataPesanan, false],
  ['Margin bersih', (t) => t.marginSisa, false],
  ['Pertumbuhan', (t) => t.tumbuh ?? 0, false],
  ['Batal rendah', (t) => t.tingkatBatal, true],
  ['Retur rendah', (t) => t.tingkatRetur, true],
  ['Ragam produk', (t) => t.ragam, false],
];

/**
 * Blok baru Penjualan per Toko (ANALITIK.md nomor 5), Shopee + TikTok, untuk
 * periode yang sama dengan pilihan periode di halaman Laporan Toko.
 */
export default function AnalitikToko({ rows, rowsLalu, k, terbuka }) {
  const J = jumlah(rows);
  if (!J.pesananSemua) return <Panel><p className="g-kosong">Belum ada penjualan di periode ini.</p></Panel>;
  const L = jumlah(rowsLalu);
  const lalu = new Map(ringkasPer(rowsLalu, (r) => r.kunciToko).map((t) => [t.kunci, t]));
  const toko = ringkasPer(rows, (r) => r.kunciToko, (rs) => {
    const sah = rs.filter((r) => !r.batal);
    const jam = perJam(rs);
    const harian = perTanggal(rs, k.r.dari, k.ujung);
    const dow = perHariMinggu(harian).filter((d) => d.muncul > 0).sort((a, b) => b.pcsHari - a.pcsHari)[0];
    const ritme = ritmeBulanan(harian).sepertiga;
    const produk = ringkasPer(sah, (r) => r.produk, (x) => ({ nama: x[0].nama }))[0];
    return {
      nama: rs[0].toko, mp: rs[0].mp, emas: jamEmas(jam), jam,
      dow: dow?.dow, gajian: ritme[0].pcsHari ? arah(ritme[2].pcsHari, ritme[0].pcsHari) : null,
      terlaris: produk, ragam: new Set(sah.map((r) => r.produk)).size,
      kuartil: kuartilTertimbang(sah.map((r) => [r.nilai / r.qty, r.qty])),
    };
  });
  for (const t of toko) {
    t.omzetLalu = lalu.get(t.kunci)?.omzet || 0;
    t.tumbuh = arah(t.omzet, t.omzetLalu);
    t.porsi = J.omzet ? (t.omzet / J.omzet) * 100 : 0;
  }
  const tumbuhN = toko.filter((t) => (t.tumbuh ?? 0) > 0).length;
  const volumeTinggi = new Set([...toko].sort((a, b) => b.pesanan - a.pesanan).slice(0, 3).map((t) => t.kunci));
  for (const t of toko) {
    t.skor = PROFIL.map(([label, f, rendah]) => {
      const vals = toko.map(f).filter((v) => Number.isFinite(v));
      const v = f(t);
      if (!Number.isFinite(v) || !vals.length) return { label, skor: null };
      const terbaik = rendah ? Math.min(...vals) : Math.max(...vals);
      const terburuk = rendah ? Math.max(...vals) : Math.min(...vals);
      const s = terbaik === terburuk ? 100 : ((v - terburuk) / (terbaik - terburuk)) * 100;
      return { label, skor: Math.round(Math.max(0, Math.min(100, s))) };
    });
    t.skorTotal = Math.round(t.skor.reduce((s, x) => s + (x.skor ?? 0), 0) / PROFIL.length);
    const urut = [...t.skor].filter((x) => x.skor !== null).sort((a, b) => b.skor - a.skor);
    t.kekuatan = urut[0]?.label;
    t.lemah = urut[urut.length - 1]?.label;
  }
  const terbesar = toko[0];
  const sedikit = toko.filter((t) => t.pesananSemua < 20);

  const BANDING = [['Omzet', 'omzet', false, rpRingkas], ['Nilai/pesanan', 'rataPesanan', false, rpRingkas],
    ['Sisa/pesanan', 'sisaPesanan', false, rpRingkas], ['Potongan', 'persenPotongan', true, pct],
    ['Batal', 'tingkatBatal', true, pct], ['Retur', 'tingkatRetur', true, pct], ['Tumbuh', 'tumbuh', false, (v) => (v === null ? '—' : pct(v))]];
  const bintang = Object.fromEntries(BANDING.map(([, key, rendah]) => {
    const vals = toko.filter((t) => t.pesananSemua >= 20).map((t) => t[key]).filter((v) => Number.isFinite(v));
    return [key, vals.length ? (rendah ? Math.min(...vals) : Math.max(...vals)) : null];
  }));

  const tindakan = [];
  const lemah = [...toko].filter((t) => t.pesananSemua >= 20).sort((a, b) => a.skorTotal - b.skorTotal)[0];
  if (lemah) tindakan.push({ kunci: `toko-lemah:${lemah.kunci}:${k.kode}`, judul: `Benahi ${lemah.nama}: ${lemah.lemah?.toLowerCase()}`,
    isi: `Skor kekuatan terendah di antara toko aktif.`, sekarang: `${lemah.skorTotal}/100`, target: '≥ 60/100' });
  if (terbesar.porsi >= 40) tindakan.push({ kunci: `toko-konsentrasi:${k.kode}`, judul: 'Kurangi ketergantungan pada satu toko',
    isi: `${terbesar.nama} memegang ${pct(terbesar.porsi)} omzet.`, sekarang: pct(terbesar.porsi), target: '< 40%' });
  const turun = toko.filter((t) => (t.tumbuh ?? 0) <= -20 && t.omzetLalu > 0).sort((a, b) => a.tumbuh - b.tumbuh)[0];
  if (turun) tindakan.push({ kunci: `toko-turun:${turun.kunci}:${k.kode}`, judul: `Cari sebab omzet ${turun.nama} turun`,
    isi: 'Bandingkan iklan, stok produk terlaris, dan ulasan dengan periode sebelumnya.', sekarang: pct(turun.tumbuh), target: '≥ 0%' });

  const kolomCsv = [['nama', 'Toko'], ['omzet', 'Omzet'], ['pesanan', 'Pesanan'], ['rataPesanan', 'Nilai/pesanan'], ['sisaPesanan', 'Sisa/pesanan'],
    ['persenPotongan', '% potongan'], ['tingkatBatal', '% batal'], ['tingkatRetur', '% retur'], ['tumbuh', 'Tumbuh %'], ['skorTotal', 'Skor']];

  return (
    <>
      {sedikit.length > 0 && <DataKurang>Data sedikit untuk {sedikit.map((t) => t.nama).join(', ')} (kurang dari 20 pesanan); skornya dibaca hati-hati dan tidak diberi bintang.</DataKurang>}
      <div className="g-kotak-grup" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(180px,1fr))' }}>
        <KotakAngka label="Total omzet" nilai={rpRingkas(J.omzet)} sub={<Arah nilai={arah(J.omzet, L.omzet)} />} />
        <KotakAngka label="Pesanan" nilai={num(J.pesanan)} sub={<Arah nilai={arah(J.pesanan, L.pesanan)} />} />
        <KotakAngka label="Potongan" nilai={rpRingkas(J.potongan)} sub={pct(J.persenPotongan)} />
        <KotakAngka label="Omzet bersih" nilai={rpRingkas(J.omzet - J.potongan)} sub="setelah potongan marketplace" />
        <KotakAngka label="Toko tumbuh" nilai={`${tumbuhN} / ${toko.length}`} />
        <KotakAngka label="Konsentrasi" nilai={pct(terbesar.porsi)} sub={terbesar.nama}
                    pil={terbesar.porsi >= 40 ? 'Tinggi' : null} nadaPil="sedang" />
      </div>

      <div className="a-kartu-grup">
        {toko.map((t) => (
          <div key={t.kunci} className="g-kotak">
            <div className="g-kotak-atas"><b style={{ fontSize: 13.5 }}>{t.nama}</b><Arah nilai={t.tumbuh} /></div>
            <div className="g-nilai num">{rpRingkas(t.omzet)}</div>
            <div className="g-sub">{pct(t.porsi)} portofolio · bersih {rpRingkas(t.omzet - t.potongan)} · potongan {pct(t.persenPotongan)}</div>
            <div className="g-sub">{rpRingkas(t.rataPesanan)}/pesanan · batal {pct(t.tingkatBatal)} · retur {pct(t.tingkatRetur)}</div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
              {volumeTinggi.has(t.kunci) && <Pil nada="info">Volume tinggi</Pil>}
              {t.kuartil && <Pil nada="b-mute">{rpRingkas(t.kuartil.q1)}–{rpRingkas(t.kuartil.q3)}</Pil>}
              {t.emas[0] !== undefined && <Pil nada="b-mute">puncak {jj(t.emas[0])}</Pil>}
            </div>
          </div>
        ))}
      </div>

      <Panel judul="Profil Kekuatan Toko" meta="0–100 terhadap toko terbaik di tiap ukuran">
        <div className="table-wrap">
          <table className="g-tabel" style={{ minWidth: 680 }}>
            <thead><tr><th>Toko</th>{PROFIL.map(([l]) => <th key={l} className="k">{l}</th>)}<th className="k">Skor</th></tr></thead>
            <tbody>
              {[...toko].sort((a, b) => b.skorTotal - a.skorTotal).map((t) => (
                <tr key={t.kunci}>
                  <td>{t.nama}</td>
                  {t.skor.map((s) => <td key={s.label} className="k">{s.skor === null ? '—' : s.skor}</td>)}
                  <td className="k"><b>{t.pesananSemua < 20 ? '—' : t.skorTotal}</b></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      <div className="g-baris-panel">
        <Panel className="g-lebar" judul="Jam Belanja per Toko" meta="pcs per blok 3 jam, WIB">
          <PetaPanas judulBaris="Toko" baris={toko.map((t) => ({ kunci: t.kunci, label: namaPendek(t.nama, 22), judul: t.nama, jam: t.jam }))}
                     kolom={[0, 3, 6, 9, 12, 15, 18, 21].map((j) => ({ kunci: j, label: String(j).padStart(2, '0') }))}
                     nilai={(b, kk) => b.jam.slice(kk.kunci, kk.kunci + 3).reduce((s, x) => s + x.pcs, 0)} format={num} />
        </Panel>
        <Panel className="g-sempit" judul="Hari Terbaik dan Efek Gajian">
          <div className="g-daftar" style={{ gap: 6 }}>
            {toko.map((t) => (
              <div key={t.kunci} className="g-baris-atas"><span className="g-baris-nama">{t.nama}</span>
                <b>{t.dow ? HARI[t.dow - 1] : '—'} · {t.gajian === null ? '—' : `${t.gajian >= 0 ? '+' : ''}${pct(t.gajian, 0)}`}</b></div>
            ))}
          </div>
          <Kesimpulan>Angka kedua: pcs/hari tanggal 21–31 dibanding tanggal 1–10.</Kesimpulan>
        </Panel>
      </div>

      <Panel judul="Laporan Toko" meta="produk terlaris, ekonomi per pesanan, kekuatan, dan langkah berikutnya">
        <div className="a-kartu-grup">
          {toko.filter((t) => t.pesananSemua >= 5).map((t) => (
            <div key={t.kunci} className="g-daftar" style={{ gap: 4 }}>
              <b>{t.nama}</b>
              <span className="g-sub">Terlaris: {t.terlaris ? namaPendek(t.terlaris.nama, 50) : '—'}</span>
              <span className="g-sub">Per pesanan: nilai {rpRingkas(t.rataPesanan)}, potongan {rpRingkas(t.pesanan ? t.potongan / t.pesanan : 0)}, HPP {rpRingkas(t.pesanan ? t.hpp / t.pesanan : 0)}, sisa {rpRingkas(t.sisaPesanan)}</span>
              <span className="g-sub">Pembeli: {t.pcsPesanan.toLocaleString('id-ID', { maximumFractionDigits: 1 })} pcs per pesanan, belanja terbanyak jam {t.emas.map(jj).join(', ') || '—'}{t.kuartil ? `, rentang harga ${rpRingkas(t.kuartil.q1)}–${rpRingkas(t.kuartil.q3)}` : ''}.</span>
              <span className="g-sub">Kekuatan: <b>{t.kekuatan || '—'}</b> · perlu dibenahi: <b>{t.lemah || '—'}</b></span>
            </div>
          ))}
        </div>
      </Panel>

      <Panel judul="Yang Harus Dilakukan"><Tindakan daftar={tindakan} sumber="penjualan-toko" terbuka={terbuka} /></Panel>

      <Panel judul="Perbandingan Antar-Toko" meta={<UnduhCsv nama={`toko-${k.kode}`} kolom={kolomCsv}
             baris={toko.map((t) => Object.fromEntries(kolomCsv.map(([kk]) => [kk, typeof t[kk] === 'number' ? Math.round(t[kk] * 10) / 10 : t[kk]])))} />}>
        <div className="table-wrap">
          <table className="g-tabel" style={{ minWidth: 720 }}>
            <thead><tr><th>Toko</th>{BANDING.map(([l]) => <th key={l} className="k">{l}</th>)}</tr></thead>
            <tbody>
              {toko.map((t) => (
                <tr key={t.kunci}><td>{t.nama}</td>
                  {BANDING.map(([l, key, , f]) => (
                    <td key={l} className="k">{f(t[key])}{t.pesananSemua >= 20 && bintang[key] !== null && t[key] === bintang[key]
                      ? <span title="terbaik" aria-label="terbaik" style={{ color: 'var(--warn-bar)', marginLeft: 4 }}>★</span> : null}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </>
  );
}
