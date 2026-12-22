import Shell from '../../Shell';
import { Galat } from '../../UI';
import { KepalaHalaman, Panel, KotakAngka, Pil } from '../../Gurita';
import { KendaliAnalitik, Kesimpulan, Tindakan, Arah, tugasTerbuka } from '../../Analitik';
import UnduhCsv from '../../UnduhCsv';
import { ensureSchema, q } from '@/lib/db';
import { barisAnalitik, bacaKendali, daftarToko } from '@/lib/analitik';
import { jumlah, ringkasPer, arah, huruf, perJam, jamEmas, kelompok } from '@/lib/analitik-hitung';
import { rentang } from '@/lib/rentang';
import { rpRingkas, num, pct, namaPendek } from '@/lib/fmt';
import { peranSekarang, bolehUang } from '@/lib/auth';

export const dynamic = 'force-dynamic';

const PATH = '/laporan-toko/per-marketplace';
const NAMA = { shopee: 'Shopee', tiktok: 'TikTok' };

/** Ukuran rapor A–D: [label, ambil nilai, ambang A/B/C, makin kecil makin baik]. */
const RAPOR = [
  ['Pertumbuhan omzet', (x) => arah(x.J.omzet, x.L.omzet), [10, 0, -10], false],
  ['Pertumbuhan pesanan', (x) => arah(x.J.pesanan, x.L.pesanan), [10, 0, -10], false],
  ['Nilai per pesanan', (x, s) => (s.rata ? (x.J.rataPesanan / s.rata) * 100 : null), [110, 95, 80], false],
  ['Potongan', (x) => x.J.persenPotongan, [15, 20, 25], true],
  ['Sisa per pesanan', (x, s) => (s.sisa ? (x.J.sisaPesanan / s.sisa) * 100 : null), [110, 95, 80], false],
  ['Tingkat batal', (x) => x.J.tingkatBatal, [8, 12, 18], true],
  ['Retur per 100 pesanan', (x) => x.J.tingkatRetur, [2, 4, 6], true],
  ['Pembeli ulang per 100 pesanan', (x) => x.ulang, [10, 6, 3], false],
];

export default async function PenjualanPerMarketplace({ searchParams }) {
  const sp = searchParams || {};
  const k = bacaKendali(sp);
  let rows, rowsLalu, toko, terbuka;
  try {
    await ensureSchema();
    if (!bolehUang(await peranSekarang())) {
      return <Shell judul="Penjualan per Marketplace" rute="/laporan-toko"><Galat judul="Halaman ini berisi omzet dan potongan" pesan="Peranmu tidak diberi izin melihat angka rupiah." /></Shell>;
    }
    rows = await barisAnalitik({ ...k.r, toko: k.toko });
    rowsLalu = await barisAnalitik({ ...k.cmp, toko: k.toko });
    [toko, terbuka] = await Promise.all([daftarToko(), tugasTerbuka(q)]);
  } catch (e) {
    return <Shell judul="Penjualan per Marketplace" rute="/laporan-toko"><Galat pesan={e.message} /></Shell>;
  }

  const total = jumlah(rows);
  const mps = ['shopee', 'tiktok'].map((m) => {
    const rs = rows.filter((r) => r.mp === m);
    const J = jumlah(rs);
    const perPembeli = new Map();
    for (const r of rs) if (!r.batal && r.pembeli_id) {
      const kk = r.shop_id + r.pembeli_id;
      if (!perPembeli.has(kk)) perPembeli.set(kk, new Set());
      perPembeli.get(kk).add(r.oid);
    }
    const ulang = J.pesanan ? ([...perPembeli.values()].filter((s) => s.size >= 2).length / J.pesanan) * 100 : 0;
    const jam = perJam(rs);
    const cod = J.pesanan ? (new Set(rs.filter((r) => !r.batal && /cod|cash on delivery/i.test(r.bayar)).map((r) => r.oid)).size / J.pesanan) * 100 : 0;
    return { mp: m, rs, J, L: jumlah(rowsLalu.filter((r) => r.mp === m)), ulang, emas: jamEmas(jam), cod,
             produk: ringkasPer(rs, (r) => r.kode || r.sku, (x) => ({ nama: x[0].nama_master || x[0].nama })).slice(0, 5) };
  }).filter((x) => x.J.pesananSemua || x.L.pesananSemua);
  const s = { rata: total.rataPesanan, sisa: total.sisaPesanan };
  for (const x of mps) {
    x.huruf = RAPOR.map(([label, f, amb, rendah]) => {
      const v = f(x, s);
      return { label, v, h: huruf(v, amb, rendah) };
    });
    const buruk = x.huruf.filter((h) => h.h === 'D' || h.h === 'C');
    x.sehat = buruk.filter((h) => h.h === 'D').length === 0 && buruk.length <= 2;
    x.alasan = buruk.length ? `Lemah di ${buruk.map((h) => h.label.toLowerCase()).join(', ')}.` : 'Semua ukuran di atas batas.';
    x.porsi = total.omzet ? (x.J.omzet / total.omzet) * 100 : 0;
  }

  // Bulan berjalan: proyeksi dari hari yang sudah lewat.
  const bulanIni = rentang('bulan-ini');
  const hariLewat = Math.max((new Date() - bulanIni.dari) / 86400e3, 1);
  const kini = new Date();
  const hariBulan = new Date(Date.UTC(kini.getUTCFullYear(), kini.getUTCMonth() + 1, 0)).getUTCDate();
  const tampilProyeksi = k.kode === 'bulan-ini' && hariLewat >= 3;

  const tindakan = [];
  for (const x of mps) {
    const terburuk = x.huruf.filter((h) => h.h === 'D')[0] || x.huruf.filter((h) => h.h === 'C')[0];
    if (terburuk) tindakan.push({ kunci: `mp-${x.mp}-${terburuk.label}:${k.kode}`, judul: `${NAMA[x.mp]}: perbaiki ${terburuk.label.toLowerCase()}`,
      isi: x.alasan, sekarang: terburuk.v === null ? '—' : `${terburuk.v.toLocaleString('id-ID', { maximumFractionDigits: 1 })}`, target: 'huruf B atau lebih baik' });
  }
  const hilang = mps.map((x) => ({ mp: x.mp, batal: x.J.batalNilai, retur: x.J.returNilai }));
  const kolomCsv = [['ukuran', 'Ukuran'], ...mps.flatMap((x) => [[`${x.mp}_kini`, `${NAMA[x.mp]} sekarang`], [`${x.mp}_lalu`, `${NAMA[x.mp]} sebelumnya`]])];
  const UKURAN = [['Omzet', 'omzet'], ['Pesanan', 'pesanan'], ['Potongan', 'potongan'], ['Omzet bersih setelah potongan', null],
    ['HPP', 'hpp'], ['Sisa setelah HPP', 'sisa'], ['Rata-rata per pesanan', 'rataPesanan'], ['Omzet batal', 'batalNilai'],
    ['% batal', 'tingkatBatal'], ['% retur', 'tingkatRetur']];
  const nilaiUk = (J, key) => (key ? J[key] : J.omzet - J.potongan);
  const barisLaporan = UKURAN.map(([label, key]) => Object.fromEntries([['ukuran', label],
    ...mps.flatMap((x) => [[`${x.mp}_kini`, Math.round(nilaiUk(x.J, key) * 10) / 10], [`${x.mp}_lalu`, Math.round(nilaiUk(x.L, key) * 10) / 10]])]));
  const fmt = (key, v) => (key && key.startsWith('tingkat') ? pct(v) : key === 'pesanan' ? num(v) : rpRingkas(v));

  return (
    <Shell judul="Penjualan per Marketplace" rute="/laporan-toko" judulDiHalaman>
      <div className="g-halaman">
        <KepalaHalaman atas={`${k.r.label} · Shopee vs TikTok · dibanding periode sebelumnya`} judul="Penjualan per Marketplace">
          <KendaliAnalitik path={PATH} sp={sp} k={k} toko={toko} tanpaMp />
        </KepalaHalaman>
        {!mps.length ? <Panel><p className="g-kosong">Belum ada penjualan di periode ini.</p></Panel> : (<>
          <div className="a-kartu-grup">
            {mps.map((x) => (
              <div key={x.mp} className={'g-dampak ' + (x.sehat ? 'g-dampak-rendah' : 'g-dampak-sedang')}>
                <div className="g-dampak-label">{NAMA[x.mp]} · putusan 10 detik</div>
                <div className="g-dampak-judul">{x.sehat ? 'Sehat' : 'Perlu perhatian'} · {pct(x.porsi)} omzet</div>
                <div className="g-dampak-isi">{x.alasan}</div>
              </div>
            ))}
          </div>

          {mps.map((x) => (
            <div key={x.mp} className="g-kotak-grup" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(170px,1fr))' }}>
              <KotakAngka label={`${NAMA[x.mp]} · omzet`} nilai={rpRingkas(x.J.omzet)} sub={<Arah nilai={arah(x.J.omzet, x.L.omzet)} />} />
              <KotakAngka label="Pesanan" nilai={num(x.J.pesanan)} sub={<Arah nilai={arah(x.J.pesanan, x.L.pesanan)} />} />
              <KotakAngka label="Potongan platform" nilai={rpRingkas(x.J.potongan)}
                          sub={`${pct(x.J.persenPotongan)}${x.mp === 'tiktok' ? ' · taksiran tarif' : ''}`} />
              <KotakAngka label="Bersih setelah potongan" nilai={rpRingkas(x.J.omzet - x.J.potongan)} />
              <KotakAngka label="Sisa setelah HPP" nilai={rpRingkas(x.J.sisa)} sub={`${pct(x.J.marginSisa)} dari omzet`} />
              <KotakAngka label="Rata-rata per pesanan" nilai={rpRingkas(x.J.rataPesanan)} />
              <KotakAngka label="Omzet batal" nilai={rpRingkas(x.J.batalNilai)} sub={pct(x.J.tingkatBatal)} />
            </div>
          ))}

          <div className="g-baris-panel">
            <Panel className="g-lebar" judul="Uang Penjualan Lari ke Mana" meta="sebelum iklan">
              <div className="g-daftar">
                {mps.map((x) => {
                  const o = x.J.omzet || 1;
                  return (
                    <div key={x.mp}>
                      <div className="g-baris-atas"><b>{NAMA[x.mp]}</b><span>{rpRingkas(x.J.omzet)}</span></div>
                      <div className="g-trek" style={{ display: 'flex', height: 12 }} role="img"
                           aria-label={`Potongan ${pct((x.J.potongan / o) * 100)}, HPP ${pct((x.J.hpp / o) * 100)}, sisa ${pct((x.J.sisa / o) * 100)}`}>
                        <i style={{ width: `${(x.J.potongan / o) * 100}%`, background: 'var(--warn-bar)', borderRadius: 0 }} />
                        <i style={{ width: `${(x.J.hpp / o) * 100}%`, background: 'var(--violet)', borderRadius: 0 }} />
                        <i style={{ width: `${Math.max(x.J.sisa / o, 0) * 100}%`, background: 'var(--pos)', borderRadius: 0 }} />
                      </div>
                      <div className="g-baris-sub">Potongan {rpRingkas(x.J.potongan)} ({rpRingkas(x.J.pesanan ? x.J.potongan / x.J.pesanan : 0)}/pesanan) · HPP {rpRingkas(x.J.hpp)} · sisa {rpRingkas(x.J.sisa)}</div>
                    </div>
                  );
                })}
              </div>
              {tampilProyeksi && (
                <Kesimpulan>Bulan berjalan: {mps.map((x) => `${NAMA[x.mp]} diproyeksikan ${rpRingkas((x.J.omzet / hariLewat) * hariBulan)}`).join('; ')} kalau laju sekarang bertahan.</Kesimpulan>
              )}
            </Panel>
            <Panel className="g-sempit" judul="Omzet yang Hilang" meta="batal dan retur">
              <div className="g-daftar" style={{ gap: 8 }}>
                {hilang.map((h) => (
                  <div key={h.mp}><div className="g-baris-atas"><b>{NAMA[h.mp]}</b><span>{rpRingkas(h.batal + h.retur)}</span></div>
                    <div className="g-baris-sub">batal {rpRingkas(h.batal)} · retur {rpRingkas(h.retur)}</div></div>
                ))}
              </div>
              <Kesimpulan>Kalau batal turun ke 10%, terselamatkan sekitar {rpRingkas(mps.reduce((s2, x) => s2 + Math.max(x.J.tingkatBatal - 10, 0) / 100 * x.J.kotor, 0))}.</Kesimpulan>
            </Panel>
          </div>

          <Panel judul="Rapor Marketplace" meta="huruf A–D per ukuran">
            <div className="table-wrap">
              <table className="g-tabel" style={{ minWidth: 460 }}>
                <thead><tr><th>Ukuran</th>{mps.map((x) => <th key={x.mp} className="k">{NAMA[x.mp]}</th>)}</tr></thead>
                <tbody>
                  {RAPOR.map(([label], i) => (
                    <tr key={label}>
                      <td>{label}</td>
                      {mps.map((x) => {
                        const h = x.huruf[i];
                        return (
                          <td key={x.mp} className="k">
                            <span className="t-mute num" style={{ marginRight: 8 }}>{h.v === null || h.v === undefined ? '—' : h.v.toLocaleString('id-ID', { maximumFractionDigits: 1 })}</span>
                            {h.h ? <span className={'a-huruf ' + h.h}>{h.h}</span> : '—'}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="g-ket">Nilai per pesanan dan sisa per pesanan dibanding rata-rata gabungan (100 = sama). Pertumbuhan dalam persen.</p>
          </Panel>

          <div className="g-baris-panel">
            <Panel className="g-lebar" judul="Kebiasaan Pembeli dan Apa Laku di Mana">
              <div className="a-kartu-grup">
                {mps.map((x) => (
                  <div key={x.mp} className="g-daftar" style={{ gap: 6 }}>
                    <b>{NAMA[x.mp]}</b>
                    <span className="g-sub">{x.J.pcsPesanan.toLocaleString('id-ID', { maximumFractionDigits: 2 })} pcs/pesanan · COD {pct(x.cod)} · jam emas {x.emas.map((j) => `${String(j).padStart(2, '0')}.00`).join(', ')} · pembeli ulang {pct(x.ulang)}</span>
                    {x.produk.map((p) => (
                      <div key={p.kunci} className="g-baris-atas"><span className="g-baris-nama" title={p.nama}>{namaPendek(p.nama, 34)}</span><b>{rpRingkas(p.omzet)}</b></div>
                    ))}
                  </div>
                ))}
              </div>
            </Panel>
            <Panel className="g-sempit" judul="Kalau Kita Lakukan Ini">
              <div className="g-daftar" style={{ gap: 8 }}>
                {mps.map((x) => (
                  <div key={x.mp} className="g-sub">
                    <b style={{ color: 'var(--ink)' }}>{NAMA[x.mp]}</b>: batal turun 3 poin ≈ +{rpRingkas(x.J.kotor * 0.03)};
                    nilai pesanan naik 5% ≈ +{rpRingkas(x.J.omzet * 0.05)}.
                  </div>
                ))}
              </div>
            </Panel>
          </div>

          <Panel judul="Rencana Tindakan"><Tindakan daftar={tindakan} sumber="penjualan-marketplace" terbuka={terbuka} /></Panel>

          <Panel judul="Laporan Lengkap Dua Periode" meta={<UnduhCsv nama={`marketplace-${k.kode}`} kolom={kolomCsv} baris={barisLaporan} />}>
            <div className="table-wrap">
              <table className="g-tabel" style={{ minWidth: 560 }}>
                <thead><tr><th>Ukuran</th>{mps.map((x) => <th key={x.mp} className="k" colSpan={2}>{NAMA[x.mp]} · sekarang / sebelumnya</th>)}</tr></thead>
                <tbody>
                  {UKURAN.map(([label, key]) => (
                    <tr key={label}><td>{label}</td>
                      {mps.map((x) => [
                        <td key={x.mp + 'k'} className="k">{fmt(key, nilaiUk(x.J, key))}</td>,
                        <td key={x.mp + 'l'} className="k t-mute">{fmt(key, nilaiUk(x.L, key))}</td>])}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        </>)}
      </div>
    </Shell>
  );
}
