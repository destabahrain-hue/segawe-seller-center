import { Panel, KotakAngka, Pil } from '../../Gurita';
import { GarisHarian, Kolom, Kesimpulan, Tindakan, Arah, DataKurang } from '../../Analitik';
import UnduhCsv from '../../UnduhCsv';
import { jumlah, perTanggal, perJam, jamEmas, jendelaTerbaik, perSegmen, perHariMinggu, ritmeBulanan,
         simpanganRelatif, arah } from '@/lib/analitik-hitung';
import { kelompokBatal } from '@/lib/insight';
import { rp, rpRingkas, num, pct } from '@/lib/fmt';

const HARI = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu'];
const jj = (j) => `${String(j).padStart(2, '0')}.00`;
const tglPendek = (d) => new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', timeZone: 'Asia/Jakarta' })
  .format(new Date(`${d}T12:00:00+07:00`));

/**
 * Blok baru Penjualan per Waktu (ANALITIK.md nomor 1), Shopee + TikTok.
 * Jam belanja di sini memakai waktu pesanan DIBUAT, sama untuk dua marketplace.
 */
export default function AnalitikWaktu({ rows, rowsLalu, k, terbuka }) {
  const J = jumlah(rows);
  const L = jumlah(rowsLalu);
  if (!J.pesananSemua) {
    return <Panel><p className="g-kosong">Belum ada penjualan di periode ini. Pilih rentang lain atau tekan Sinkron.</p></Panel>;
  }
  const harian = perTanggal(rows, k.r.dari, k.ujung);
  const jam = perJam(rows);
  const emas = jamEmas(jam);
  const jendela = jendelaTerbaik(jam);
  const segmen = perSegmen(jam);
  const dow = perHariMinggu(harian);
  const ritme = ritmeBulanan(harian);
  const rataHari = J.omzet / harian.length;
  const diAtas = harian.filter((h) => h.omzet > rataHari).length;
  const cv = simpanganRelatif(harian.map((h) => h.omzet));
  const puncak = harian.reduce((a, h) => (h.omzet > a.omzet ? h : a), harian[0]);
  const lemah = harian.reduce((a, h) => (h.omzet < a.omzet ? h : a), harian[0]);
  const dowAda = dow.filter((d) => d.muncul > 0);
  const dowTerbaik = dowAda.reduce((a, d) => (d.pcsHari > a.pcsHari ? d : a), dowAda[0]);
  const akhir = ritme.sepertiga[2], awal = ritme.sepertiga[0];
  const efekAkhir = awal.pcsHari ? arah(akhir.pcsHari, awal.pcsHari) : null;
  const kelompok = kelompokBatal(rows.filter((r) => r.batal).reduce((acc, r) => {
    const a = r.alasan || (r.mp === 'tiktok' ? null : 'Tanpa alasan');
    const kunci = a || 'TikTok (alasan belum tersedia)';
    const x = acc.find((y) => y.alasan === kunci);
    if (x) { x.jumlah += 1; x.nilai += r.nilai; } else acc.push({ alasan: kunci, jumlah: 1, nilai: r.nilai });
    return acc;
  }, []));
  const segTerpadat = [...segmen].sort((a, b) => b.kepadatan - a.kepadatan)[0];
  const sedikit = harian.length < 7;

  const tindakan = [];
  if (emas.length) tindakan.push({ kunci: `waktu-iklan:${k.kode}:${emas.join('-')}`,
    judul: `Naikkan anggaran iklan di jam ${emas.map(jj).join(', ')}`,
    isi: `Jam emas periode ini. Jendela 3 jam terbaik ${jj(jendela.mulai)}–${jj((jendela.mulai + 3) % 24)}.`,
    sekarang: `${pct((emas.reduce((s, j) => s + jam[j].pcs, 0) / Math.max(J.pcs, 1)) * 100)} pcs di jam emas`,
    target: 'ROAS iklan di jam emas di atas rata-rata harian' });
  if (dowTerbaik) tindakan.push({ kunci: `waktu-flash:${k.kode}:${dowTerbaik.dow}`,
    judul: `Jadwalkan flash sale di hari ${HARI[dowTerbaik.dow - 1]}`,
    isi: `Hari terbaik yang adil: ${num(Math.round(dowTerbaik.pcsHari))} pcs per kemunculan.`,
    sekarang: `${num(Math.round(dowTerbaik.pcsHari))} pcs/hari`, target: `${num(Math.round(dowTerbaik.pcsHari * 1.15))} pcs/hari` });
  if (J.tingkatBatal >= 10) tindakan.push({ kunci: `waktu-batal:${k.kode}`,
    judul: 'Turunkan tingkat batal', isi: `Alasan terbanyak: ${kelompok[0]?.alasan || '—'}.`,
    sekarang: pct(J.tingkatBatal), target: '≤ 10%' });

  const tabel = harian.map((h) => ({
    tgl: h.tgl, omzet: Math.round(h.omzet), kotor: Math.round(h.kotor), pesanan: h.pesanan, pcs: h.pcs,
    rata: Math.round(h.rataPesanan), batal: h.tingkatBatal.toFixed(1), retur: h.retur,
  }));

  return (
    <>
      {sedikit && <DataKurang>Data sedikit: rentang kurang dari 7 hari, jadi hari terbaik dan ritme bulanan belum bisa dibaca.</DataKurang>}
      <div className="g-kotak-grup" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(190px,1fr))' }}>
        <KotakAngka label="Jam tersibuk" nilai={emas.length ? jj(emas[0]) : '—'} sub={`${num(jam[emas[0]]?.pcs || 0)} pcs`} />
        <KotakAngka label="Jendela 3 jam terbaik" nilai={`${jj(jendela.mulai)}–${jj((jendela.mulai + 3) % 24)}`}
                    sub={`${pct((jendela.pcs / Math.max(J.pcs, 1)) * 100)} dari semua pcs`} />
        <KotakAngka label="Hari terbaik (adil)" nilai={sedikit ? '—' : HARI[dowTerbaik.dow - 1]}
                    sub={sedikit ? 'butuh minimal 7 hari' : `${num(Math.round(dowTerbaik.pcsHari))} pcs per ${HARI[dowTerbaik.dow - 1]}`} />
        <KotakAngka label="Omzet harian tertinggi" nilai={rpRingkas(puncak.omzet)} sub={tglPendek(puncak.tgl)} />
        <KotakAngka label="Efek akhir bulan" nilai={efekAkhir === null ? '—' : `${efekAkhir >= 0 ? '+' : ''}${pct(efekAkhir)}`}
                    sub="pcs/hari tgl 21–31 vs tgl 1–10" />
      </div>

      <div className="g-kotak-grup" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(190px,1fr))' }}>
        <KotakAngka label="Omzet bersih" nilai={rpRingkas(J.omzet)} sub={<Arah nilai={arah(J.omzet, L.omzet)} />} />
        <KotakAngka label="Omzet kotor" nilai={rpRingkas(J.kotor)} sub={`termasuk batal ${rpRingkas(J.batalNilai)}`} />
        <KotakAngka label="Rata-rata per hari" nilai={rpRingkas(rataHari)} sub={`${harian.length} hari`} />
        <KotakAngka label="Rata-rata per pesanan" nilai={rpRingkas(J.rataPesanan)} sub={<Arah nilai={arah(J.rataPesanan, L.rataPesanan)} />} />
        <KotakAngka label="Tingkat batal" nilai={pct(J.tingkatBatal)}
                    pil={J.tingkatBatal <= 10 ? 'Aman' : J.tingkatBatal <= 15 ? 'Pantau' : 'Tinggi'}
                    nadaPil={J.tingkatBatal <= 10 ? 'aman' : J.tingkatBatal <= 15 ? 'sedang' : 'tinggi'}
                    sub={<Arah nilai={arah(J.tingkatBatal, L.tingkatBatal)} balik />} />
        <KotakAngka label="Hari di atas rata-rata" nilai={`${diAtas} / ${harian.length}`} />
        <KotakAngka label="Kestabilan harian" nilai={`±${pct(cv, 0)}`}
                    pil={cv < 25 ? 'Stabil' : 'Naik-turun'} nadaPil={cv < 25 ? 'aman' : 'sedang'} sub="simpangan terhadap rata-rata" />
        <KotakAngka label="Hari terlemah" nilai={rpRingkas(lemah.omzet)} sub={tglPendek(lemah.tgl)} />
      </div>

      <Panel judul="Tren Penjualan Harian" meta="garis = omzet bersih · batang merah = pesanan batal · putus-putus = rata-rata">
        <GarisHarian titik={harian.map((h) => ({ label: tglPendek(h.tgl), v: h.omzet }))} label="Omzet bersih"
                     batang={harian.map((h) => h.batal)} labelBatang="batal" format={rpRingkas} />
        <Kesimpulan>
          Omzet bersih rata-rata {rpRingkas(rataHari)} per hari, {diAtas} dari {harian.length} hari di atas rata-rata.
          Puncaknya {tglPendek(puncak.tgl)} ({rpRingkas(puncak.omzet)}){cv >= 25 ? '; penjualan naik-turun cukup tajam' : '; penjualan cukup stabil'}.
        </Kesimpulan>
      </Panel>

      <div className="g-baris-panel">
        <Panel className="g-lebar" judul="Gelombang Jam Belanja" meta="pcs per jam, WIB · biru tua = jam emas">
          <Kolom data={jam.map((j) => ({ label: String(j.jam).padStart(2, '0'), v: j.pcs }))} tanda={emas} label="Pcs per jam" />
          <Kesimpulan>Jam emas: {emas.map(jj).join(', ')}. Segmen terpadat {segTerpadat.nama.toLowerCase()} ({num(Math.round(segTerpadat.kepadatan))} pcs per jam).</Kesimpulan>
        </Panel>
        <Panel className="g-sempit" judul="Segmen Waktu">
          <div className="table-wrap">
            <table className="g-tabel">
              <thead><tr><th>Segmen</th><th className="k">Pcs</th><th className="k">Pcs/jam</th></tr></thead>
              <tbody>
                {segmen.map((s) => (
                  <tr key={s.nama}>
                    <td>{s.nama} <span className="t-mute">{jj(s.dari)}–{String(s.sampai).padStart(2, '0')}.59</span></td>
                    <td className="k">{num(s.pcs)}</td>
                    <td className="k" style={s === segTerpadat ? { fontWeight: 700 } : undefined}>{num(Math.round(s.kepadatan))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      </div>

      <div className="g-baris-panel">
        <Panel className="g-lebar" judul="Hari dalam Seminggu" meta="dibagi jumlah kemunculan hari">
          <div className="table-wrap">
            <table className="g-tabel" style={{ minWidth: 420 }}>
              <thead><tr><th>Hari</th><th className="k">Muncul</th><th className="k">Pcs/hari</th><th className="k">Total pcs</th>
                <th className="k">Omzet/hari</th><th className="k">Batal</th></tr></thead>
              <tbody>
                {dow.map((d) => (
                  <tr key={d.dow}>
                    <td style={d === dowTerbaik ? { fontWeight: 700 } : undefined}>{HARI[d.dow - 1]}</td>
                    <td className="k">{d.muncul}</td>
                    <td className="k">{num(Math.round(d.pcsHari))}</td>
                    <td className="k">{num(d.pcs)}</td>
                    <td className="k">{rpRingkas(d.omzetHari)}</td>
                    <td className="k">{pct(d.tingkatBatal)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
        <Panel className="g-sempit" judul="Ritme Bulanan" meta="pcs per hari">
          <Kolom data={ritme.minggu.map((m, i) => ({ label: `Mg ${i + 1}`, v: Math.round(m.pcsHari) }))} label="Pcs per hari per minggu" format={num} />
          <div className="g-daftar" style={{ gap: 4 }}>
            {['Awal (1–10)', 'Tengah (11–20)', 'Akhir (21–31)'].map((l, i) => (
              <div key={l} className="g-baris-atas"><span>{l}</span><b>{num(Math.round(ritme.sepertiga[i].pcsHari))} pcs/hari</b></div>
            ))}
          </div>
          <Kesimpulan>
            {efekAkhir === null ? 'Belum ada data awal bulan untuk dibandingkan.'
              : efekAkhir >= 10 ? `Akhir bulan ${pct(efekAkhir)} lebih ramai dari awal bulan; siapkan stok dan iklan sebelum tanggal 21.`
              : efekAkhir <= -10 ? `Awal bulan lebih ramai (${pct(-efekAkhir)}); kemungkinan efek gajian di tanggal muda.`
              : 'Tidak ada beda berarti antara awal dan akhir bulan.'}
          </Kesimpulan>
        </Panel>
      </div>

      <div className="g-baris-panel">
        <Panel className="g-sempit" judul="Alasan Batal Ringkas" meta={`${num(J.batal)} pesanan`}>
          {kelompok.length ? (
            <div className="g-daftar" style={{ gap: 6 }}>
              {kelompok.slice(0, 5).map((a) => (
                <div key={a.alasan} className="g-baris-atas"><span className="g-baris-nama">{a.alasan}</span><b>{num(a.jumlah)}</b></div>
              ))}
            </div>
          ) : <p className="g-kosong">Tidak ada pembatalan.</p>}
        </Panel>
        <Panel className="g-lebar" judul="Tips Jadwal">
          <ul className="g-sub" style={{ margin: 0, paddingLeft: 18, fontSize: 12.5, display: 'grid', gap: 6 }}>
            <li>Naikkan anggaran iklan pada {emas.map(jj).join(', ')} dan turunkan pada dini hari bila ROAS-nya rendah.</li>
            {!sedikit && <li>Flash sale dan voucher paling berguna di hari {HARI[dowTerbaik.dow - 1]}.</li>}
            <li>Jadwalkan balasan chat dan Pack paling ramai sebelum {jj(jendela.mulai)} supaya batas kirim aman.</li>
          </ul>
        </Panel>
      </div>

      <Panel judul="Yang Harus Dilakukan">
        <Tindakan daftar={tindakan} sumber="penjualan-waktu" terbuka={terbuka} />
      </Panel>

      <Panel judul="Rincian Harian" meta={<UnduhCsv nama={`penjualan-harian-${k.kode}`} baris={tabel} kolom={[
        ['tgl', 'Tanggal'], ['omzet', 'Omzet bersih'], ['kotor', 'Omzet kotor'], ['pesanan', 'Pesanan'],
        ['pcs', 'Produk'], ['rata', 'Rata-rata/pesanan'], ['batal', '% batal'], ['retur', 'Retur']]} />}>
        <div className="table-wrap">
          <table className="g-tabel" style={{ minWidth: 640 }}>
            <thead><tr><th>Tanggal</th><th className="k">Omzet</th><th className="k">Kotor</th><th className="k">Pesanan</th>
              <th className="k">Produk</th><th className="k">Rata-rata</th><th className="k">% batal</th><th className="k">Retur</th></tr></thead>
            <tbody>
              {harian.map((h) => (
                <tr key={h.tgl}>
                  <td>{tglPendek(h.tgl)} {h.omzet > rataHari && <Pil nada="baik">di atas rata-rata</Pil>}</td>
                  <td className="k">{rp(h.omzet)}</td>
                  <td className="k t-mute">{rp(h.kotor)}</td>
                  <td className="k">{num(h.pesanan)}</td>
                  <td className="k">{num(h.pcs)}</td>
                  <td className="k">{rpRingkas(h.rataPesanan)}</td>
                  <td className="k">{h.tingkatBatal >= 20 ? <Pil nada="tinggi">{pct(h.tingkatBatal)}</Pil> : pct(h.tingkatBatal)}</td>
                  <td className="k">{num(h.retur)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </>
  );
}
