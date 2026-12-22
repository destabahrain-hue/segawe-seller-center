import { Panel, BarisBatang } from '../Gurita';
import { GarisHarian, Kolom, Kesimpulan, PetaPanas } from '../Analitik';
import { jumlah, perTanggal, perJam, jamEmas, perHariMinggu, ritmeBulanan, kelompok, arah } from '@/lib/analitik-hitung';
import { rpRingkas, num, pct } from '@/lib/fmt';

const HARI = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu'];
const RENTANG_HARGA = [[0, 50e3, '< Rp 50 rb'], [50e3, 100e3, 'Rp 50–100 rb'], [100e3, 250e3, 'Rp 100–250 rb'],
                       [250e3, 500e3, 'Rp 250–500 rb'], [500e3, Infinity, '≥ Rp 500 rb']];
const tglPendek = (d) => new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', timeZone: 'Asia/Jakarta' })
  .format(new Date(`${d}T12:00:00+07:00`));

/** Blok tambahan Insight (ANALITIK.md nomor 12). Peta wilayah ada di halaman Penjualan per Lokasi. */
export default function BlokTambahan({ rows, dari, sampai }) {
  const J = jumlah(rows);
  if (!J.pesananSemua) return null;
  const harian = perTanggal(rows, dari, sampai);
  const jam = perJam(rows);
  const emas = jamEmas(jam);
  const dow = perHariMinggu(harian);
  const ritme = ritmeBulanan(harian).sepertiga;
  const gajian = ritme[0].pcsHari ? arah(ritme[2].pcsHari, ritme[0].pcsHari) : null;
  const mp = ['shopee', 'tiktok'].map((m) => ({ m, J: jumlah(rows.filter((r) => r.mp === m)) })).filter((x) => x.J.omzet);
  const sah = rows.filter((r) => !r.batal);
  const harga = RENTANG_HARGA.map(([a, b, label]) => {
    const rs = sah.filter((r) => { const h = r.nilai / r.qty; return h >= a && h < b; });
    return { label, pcs: rs.reduce((s, r) => s + r.qty, 0), omzet: rs.reduce((s, r) => s + r.nilai, 0) };
  });
  const hargaMaks = Math.max(...harga.map((h) => h.pcs), 1);
  const hargaTop = [...harga].sort((a, b) => b.pcs - a.pcs)[0];
  const pembeli = [...kelompok(rows.filter((r) => r.pembeli_id), (r) => r.mp + r.shop_id + r.pembeli_id).values()].map((rs) => {
    const j = jumlah(rs);
    return { nama: rs[0].pembeli || `pembeli ${rs[0].pembeli_id.slice(0, 6)}`, toko: rs[0].toko, ...j };
  });
  const teratas = [...pembeli].sort((a, b) => b.omzet - a.omzet).slice(0, 8);
  const seringBatal = pembeli.filter((p) => p.batal >= 2).sort((a, b) => b.batal - a.batal).slice(0, 8);
  const minggu = [...new Set(harian.map((h) => Math.floor((new Date(`${h.tgl}T12:00:00+07:00`) - dari) / (7 * 86400e3))))];
  const sel = new Map(harian.map((h) => [`${Math.floor((new Date(`${h.tgl}T12:00:00+07:00`) - dari) / (7 * 86400e3))}|${(new Date(`${h.tgl}T12:00:00+07:00`).getUTCDay() + 6) % 7}`, h]));
  const dowAda = dow.filter((d) => d.muncul);
  const dowTop = dowAda.reduce((a, d) => (d.pcsHari > a.pcsHari ? d : a), dowAda[0]);

  return (
    <>
      <Panel judul="Tren Harian" meta="garis = omzet bersih · batang = pesanan batal · putus-putus = rata-rata">
        <GarisHarian titik={harian.map((h) => ({ label: tglPendek(h.tgl), v: h.omzet }))} label="Omzet bersih harian"
                     batang={harian.map((h) => h.batal)} labelBatang="batal" format={rpRingkas} />
        <Kesimpulan>Omzet kotor {rpRingkas(J.kotor)}, bersih {rpRingkas(J.omzet)}; {num(J.pesanan)} pesanan sah dan {num(J.batal)} batal dalam {harian.length} hari.</Kesimpulan>
      </Panel>

      <div className="g-baris-panel">
        <Panel className="g-lebar" judul="Jam Belanja" meta="pcs per jam · biru tua = jam emas">
          <Kolom data={jam.map((x) => ({ label: String(x.jam).padStart(2, '0'), v: x.pcs }))} tanda={emas} label="Pcs per jam" />
          <Kesimpulan>Jam emas {emas.map((j) => `${String(j).padStart(2, '0')}.00`).join(', ')}.</Kesimpulan>
        </Panel>
        <Panel className="g-sempit" judul="Ritme Mingguan dan Efek Gajian">
          <div className="g-daftar" style={{ gap: 6 }}>
            {dow.map((d) => (
              <div key={d.dow} className="g-baris-atas"><span>{HARI[d.dow - 1]}</span><b>{num(Math.round(d.pcsHari))} pcs/hari</b></div>
            ))}
          </div>
          <Kesimpulan>
            {dowTop ? `Hari terbaik ${HARI[dowTop.dow - 1]}. ` : ''}
            {gajian === null ? '' : `Tanggal 21–31 ${gajian >= 0 ? 'lebih ramai' : 'lebih sepi'} ${pct(Math.abs(gajian))} dari tanggal 1–10.`}
          </Kesimpulan>
        </Panel>
      </div>

      <div className="g-baris-panel">
        <Panel className="g-sempit" judul="Porsi Marketplace dan Potongannya">
          <div className="g-daftar">
            {mp.map((x) => <BarisBatang key={x.m} nama={x.m === 'tiktok' ? 'TikTok' : 'Shopee'} nilai={pct((x.J.omzet / Math.max(J.omzet, 1)) * 100)}
                                        persen={(x.J.omzet / Math.max(J.omzet, 1)) * 100}
                                        sub={`${rpRingkas(x.J.omzet)} · potongan ${pct(x.J.persenPotongan)}${x.m === 'tiktok' ? ' (taksiran)' : ''}`} />)}
          </div>
        </Panel>
        <Panel className="g-lebar" judul="Rentang Harga Terlaris" meta="harga per pcs">
          <div className="g-daftar">
            {harga.map((h) => <BarisBatang key={h.label} nama={h.label} nilai={`${num(h.pcs)} pcs`} persen={(h.pcs / hargaMaks) * 100} sub={rpRingkas(h.omzet)} />)}
          </div>
          <Kesimpulan>Pembeli paling banyak mengambil barang di rentang {hargaTop.label.toLowerCase()}.</Kesimpulan>
        </Panel>
      </div>

      <Panel judul="Kalender Pembatalan" meta="% batal per hari">
        <PetaPanas judulBaris="Minggu" baris={minggu.map((i) => ({ kunci: i, label: `Mg ${i + 1}` }))}
                   kolom={['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'].map((h, i) => ({ kunci: i, label: h }))}
                   nilai={(b, kk) => { const h = sel.get(`${b.kunci}|${kk.kunci}`); return h ? Math.round(h.tingkatBatal) : 0; }}
                   format={(v) => `${v}%`} />
      </Panel>

      <div className="g-baris-panel">
        <Panel className="g-lebar" judul="Pembeli Teratas" meta="menurut omzet periode ini">
          <div className="g-daftar" style={{ gap: 6 }}>
            {teratas.map((p) => (
              <div key={p.nama + p.toko} className="g-baris-atas"><span className="g-baris-nama">{p.nama} <span className="t-mute">· {p.toko}</span></span>
                <b>{rpRingkas(p.omzet)} · {num(p.pesanan)} pesanan</b></div>
            ))}
          </div>
        </Panel>
        <Panel className="g-sempit" judul="Pembeli Paling Sering Batal">
          {seringBatal.length ? (
            <div className="g-daftar" style={{ gap: 6 }}>
              {seringBatal.map((p) => <div key={p.nama + p.toko} className="g-baris-atas"><span className="g-baris-nama" title={p.toko}>{p.nama}</span><b>{p.batal} dari {p.pesananSemua}</b></div>)}
            </div>
          ) : <p className="g-kosong">Tidak ada pembeli dengan dua pembatalan atau lebih.</p>}
        </Panel>
      </div>
    </>
  );
}
