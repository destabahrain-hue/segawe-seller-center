import Shell from '../../Shell';
import { Galat } from '../../UI';
import { KepalaHalaman, Panel, KotakAngka, Pil } from '../../Gurita';
import { KendaliAnalitik, Kesimpulan, Tindakan, DataKurang, tugasTerbuka } from '../../Analitik';
import UnduhCsv from '../../UnduhCsv';
import { ensureSchema, q } from '@/lib/db';
import { barisAnalitik, bacaKendali, daftarToko } from '@/lib/analitik';
import { jumlah, ringkasPer, arah, unitBundel, kelompok } from '@/lib/analitik-hitung';
import { rpRingkas, num, pct, namaPendek } from '@/lib/fmt';
import { peranSekarang, bolehUang } from '@/lib/auth';

export const dynamic = 'force-dynamic';

const PATH = '/laporan-toko/per-varian';
const WARNA = ['var(--brand)', 'var(--teal)', 'var(--violet)', 'var(--amber)', 'var(--rose)', 'var(--ink-300)'];
const kunciVarian = (r) => `${r.produk}|${r.varian || r.sku}`;

export default async function PenjualanPerVarian({ searchParams }) {
  const sp = searchParams || {};
  const k = bacaKendali(sp);
  let rows, rowsLalu, toko, terbuka;
  try {
    await ensureSchema();
    if (!bolehUang(await peranSekarang())) {
      return <Shell judul="Penjualan per Varian" rute="/laporan-toko"><Galat judul="Halaman ini berisi omzet dan HPP" pesan="Peranmu tidak diberi izin melihat angka rupiah." /></Shell>;
    }
    rows = await barisAnalitik({ ...k.r, mp: k.mp, toko: k.toko });
    rowsLalu = await barisAnalitik({ ...k.cmp, mp: k.mp, toko: k.toko });
    [toko, terbuka] = await Promise.all([daftarToko(), tugasTerbuka(q)]);
  } catch (e) {
    return <Shell judul="Penjualan per Varian" rute="/laporan-toko"><Galat pesan={e.message} /></Shell>;
  }

  const J = jumlah(rows);
  const varian = ringkasPer(rows, kunciVarian, (rs) => ({
    nama: rs[0].nama, varian: rs[0].varian || rs[0].sku, adaNama: !!rs[0].varian, produk: rs[0].produk, mp: rs[0].mp,
    unit: unitBundel(rs[0].varian), gratis: rs.filter((r) => !r.batal && r.nilai === 0).length,
    hppGratis: rs.filter((r) => !r.batal && r.nilai === 0).reduce((s, r) => s + (r.hpp || 0), 0),
  }));
  const lalu = new Map(ringkasPer(rowsLalu, kunciVarian).map((v) => [v.kunci, v.omzet]));
  for (const v of varian) {
    v.omzetLalu = lalu.get(v.kunci) || 0;
    v.selisih = v.omzet - v.omzetLalu;
    v.naik = arah(v.omzet, v.omzetLalu);
    v.sisaPcs = v.pcs ? v.sisa / v.pcs : 0;
  }
  const aktif = varian.filter((v) => v.pcs > 0);
  const naikN = aktif.filter((v) => v.selisih > 0).length;
  const top5 = aktif.slice(0, 5).reduce((s, v) => s + v.omzet, 0);
  const pcsBundel = aktif.filter((v) => (v.unit || 1) >= 2).reduce((s, v) => s + v.pcs, 0);
  const gratis = varian.filter((v) => v.gratis > 0);
  const bocor = aktif.filter((v) => v.sisaPcs < 0 && !v.barisTanpaHpp).sort((a, b) => a.sisaPcs - b.sisaPcs);
  const risiko = varian.filter((v) => v.pesananSemua >= 10).sort((a, b) => (b.tingkatBatal + b.tingkatRetur) - (a.tingkatBatal + a.tingkatRetur));
  const tanpaNama = aktif.filter((v) => !v.adaNama).length;
  const tanpaSku = aktif.filter((v) => v.varian === '(tanpa SKU)').length;
  const tanpaHpp = aktif.filter((v) => v.barisTanpaHpp > 0).length;

  // Peta produk → varian: 10 produk teratas, segmen = porsi tiap varian.
  const perProduk = [...kelompok(aktif, (v) => v.produk).entries()]
    .map(([p, vs]) => ({ produk: p, nama: vs[0].nama, mp: vs[0].mp, omzet: vs.reduce((s, v) => s + v.omzet, 0), vs }))
    .sort((a, b) => b.omzet - a.omzet).slice(0, 10);

  // Tangga bundel menurut angka unit di nama varian.
  const bundel = [...kelompok(aktif.filter((v) => v.unit), (v) => v.unit).entries()]
    .map(([u, vs]) => ({ unit: u, pcs: vs.reduce((s, v) => s + v.pcs, 0), pesanan: vs.reduce((s, v) => s + v.pesanan, 0),
                         omzet: vs.reduce((s, v) => s + v.omzet, 0) }))
    .sort((a, b) => a.unit - b.unit);

  // Jembatan omzet: periode lalu → sekarang lewat varian dengan selisih terbesar.
  const totalLalu = [...lalu.values()].reduce((s, x) => s + x, 0);
  const jembatan = [...varian].sort((a, b) => Math.abs(b.selisih) - Math.abs(a.selisih)).slice(0, 8);
  const lainSelisih = (J.omzet - totalLalu) - jembatan.reduce((s, v) => s + v.selisih, 0);

  const ambangBesar = aktif.length ? J.omzet / aktif.length : 0;
  const momentum = { Bintang: [], 'Tumbuh kecil': [], 'Besar melemah': [], 'Kecil melemah': [] };
  for (const v of aktif) {
    const besar = v.omzet >= ambangBesar;
    const tumbuh = v.selisih >= 0;
    momentum[tumbuh ? (besar ? 'Bintang' : 'Tumbuh kecil') : (besar ? 'Besar melemah' : 'Kecil melemah')].push(v);
  }

  const tindakan = [];
  if (bocor[0]) tindakan.push({ kunci: `varian-bocor:${bocor[0].kunci}:${k.kode}`, judul: `Naikkan harga atau hentikan varian ${namaPendek(bocor[0].varian, 30)}`,
    isi: `${namaPendek(bocor[0].nama, 50)}: rugi per pcs setelah potongan dan HPP.`, sekarang: rpRingkas(bocor[0].sisaPcs), target: '≥ Rp 0 per pcs' });
  if (risiko[0] && risiko[0].tingkatBatal >= 20) tindakan.push({ kunci: `varian-risiko:${risiko[0].kunci}:${k.kode}`,
    judul: `Cek varian ${namaPendek(risiko[0].varian, 30)} yang sering batal`, isi: namaPendek(risiko[0].nama, 60),
    sekarang: pct(risiko[0].tingkatBatal), target: '≤ 10%' });
  if (tanpaNama > aktif.length * 0.3) tindakan.push({ kunci: `varian-data:${k.kode}`, judul: 'Lengkapi nama varian di data produk',
    isi: 'Banyak varian hanya terbaca SKU-nya; tarik ulang produk di halaman Produk.', sekarang: `${tanpaNama} varian`, target: '0' });

  const kolomCsv = [['nama', 'Produk'], ['varian', 'Varian'], ['pcs', 'Pcs'], ['omzet', 'Omzet'], ['sisaPcs', 'Sisa per pcs'],
    ['tingkatBatal', '% batal'], ['tingkatRetur', '% retur'], ['selisih', 'Selisih vs lalu']];

  return (
    <Shell judul="Penjualan per Varian" rute="/laporan-toko" judulDiHalaman>
      <div className="g-halaman">
        <KepalaHalaman atas={`${k.r.label} · varian per produk listing`} judul="Penjualan per Varian">
          <KendaliAnalitik path={PATH} sp={sp} k={k} toko={toko} />
        </KepalaHalaman>
        {!aktif.length ? <Panel><p className="g-kosong">Belum ada penjualan di periode ini.</p></Panel> : (<>
          {tanpaNama > 0 && <DataKurang>{num(tanpaNama)} dari {num(aktif.length)} varian tidak punya nama varian di data produk; yang tampil SKU-nya.</DataKurang>}
          <div className="g-kotak-grup" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(180px,1fr))' }}>
            <KotakAngka label="Omzet varian" nilai={rpRingkas(J.omzet)} />
            <KotakAngka label="Varian aktif" nilai={num(aktif.length)} sub={`${naikN} naik · ${aktif.length - naikN} turun`} />
            <KotakAngka label="Porsi 5 teratas" nilai={pct(J.omzet ? (top5 / J.omzet) * 100 : 0)} />
            <KotakAngka label="Bundel ≥ 2 unit" nilai={pct(J.pcs ? (pcsBundel / J.pcs) * 100 : 0)} sub="porsi pcs, dibaca dari nama varian" />
            <KotakAngka label="Varian gratisan" nilai={num(gratis.length)} sub={`HPP keluar ${rpRingkas(gratis.reduce((s, v) => s + v.hppGratis, 0))}`} />
            <KotakAngka label="Varian bocor" nilai={num(bocor.length)} pil={bocor.length ? 'Rugi' : null} nadaPil="tinggi" sub="sisa per pcs negatif" />
            <KotakAngka label="Batal tertimbang" nilai={pct(J.tingkatBatal)} />
          </div>

          <Panel judul="Peta Produk → Varian" meta="10 produk teratas · segmen = porsi varian">
            <div className="g-daftar">
              {perProduk.map((p) => (
                <div key={p.produk}>
                  <div className="g-baris-atas"><span className="g-baris-nama" title={p.nama}>{namaPendek(p.nama, 60)}</span><b>{rpRingkas(p.omzet)}</b></div>
                  <div className="g-trek" style={{ display: 'flex', height: 12 }} role="img"
                       aria-label={p.vs.map((v) => `${v.varian} ${pct((v.omzet / p.omzet) * 100)}`).join(', ')}>
                    {p.vs.slice(0, 6).map((v, i) => (
                      <i key={v.kunci} title={`${v.varian}: ${rpRingkas(v.omzet)}`}
                         style={{ width: `${(v.omzet / p.omzet) * 100}%`, background: WARNA[i], borderRadius: 0, borderRight: '1px solid var(--surface)' }} />
                    ))}
                  </div>
                  <div className="g-baris-sub">{p.vs.slice(0, 4).map((v) => `${namaPendek(v.varian, 24)} ${pct((v.omzet / p.omzet) * 100, 0)}`).join(' · ')}{p.vs.length > 4 ? ` · +${p.vs.length - 4} varian` : ''}</div>
                </div>
              ))}
            </div>
          </Panel>

          <div className="g-baris-panel">
            <Panel className="g-sempit" judul="Bundel Mana yang Dipilih Pembeli">
              {bundel.length ? (
                <div className="table-wrap">
                  <table className="g-tabel">
                    <thead><tr><th>Isi</th><th className="k">Pesanan</th><th className="k">Omzet</th><th className="k">Rp/unit</th></tr></thead>
                    <tbody>
                      {bundel.map((b) => (
                        <tr key={b.unit}><td>{b.unit} unit</td><td className="k">{num(b.pesanan)}</td><td className="k">{rpRingkas(b.omzet)}</td>
                          <td className="k">{rpRingkas(b.pcs ? b.omzet / (b.pcs * b.unit) : 0)}</td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : <p className="g-kosong">Nama varian tidak memuat angka unit (mis. "isi 3"), jadi tangga bundel belum bisa dibaca.</p>}
            </Panel>
            <Panel className="g-lebar" judul="Jembatan Omzet" meta="periode lalu → sekarang">
              <div className="g-daftar" style={{ gap: 6 }}>
                <div className="g-baris-atas"><span>Periode sebelumnya</span><b>{rpRingkas(totalLalu)}</b></div>
                {jembatan.map((v) => (
                  <div key={v.kunci} className="g-baris-atas">
                    <span className="g-baris-nama" title={`${v.nama} · ${v.varian}`}>{namaPendek(v.varian, 28)} · {namaPendek(v.nama, 30)}</span>
                    <b style={{ color: v.selisih >= 0 ? 'var(--pos)' : 'var(--neg)' }}>{v.selisih >= 0 ? '+' : '−'}{rpRingkas(Math.abs(v.selisih))}</b>
                  </div>
                ))}
                <div className="g-baris-atas"><span>Varian lain</span><b>{lainSelisih >= 0 ? '+' : '−'}{rpRingkas(Math.abs(lainSelisih))}</b></div>
                <div className="g-baris-atas" style={{ borderTop: '1px solid var(--line)', paddingTop: 6 }}><span>Sekarang</span><b>{rpRingkas(J.omzet)}</b></div>
              </div>
            </Panel>
          </div>

          <Panel judul="Momentum Varian" meta="pertumbuhan × besar omzet">
            <div className="g-kompas">
              {Object.entries(momentum).map(([nama, vs]) => (
                <div key={nama} className={'g-kompas-sel ' + ({ Bintang: 'andalan', 'Tumbuh kecil': 'tumbuh', 'Besar melemah': 'waspada', 'Kecil melemah': 'tinjau' })[nama]}>
                  <div className="g-kompas-kepala"><b>{nama}</b><span className="g-sub">{vs.length} varian</span></div>
                  <ul>{vs.slice(0, 5).map((v) => (
                    <li key={v.kunci}><span title={`${v.nama} · ${v.varian}`}>{namaPendek(v.varian, 24)} · {namaPendek(v.nama, 20)}</span>
                      <span className="num">{rpRingkas(v.omzet)}</span><span className="t-mute num">{v.naik === null ? 'baru' : pct(v.naik, 0)}</span></li>))}</ul>
                </div>
              ))}
            </div>
          </Panel>

          <div className="g-baris-panel">
            <Panel className="g-lebar" judul="Laporan Risiko Varian" meta="minimal 10 pesanan">
              <div className="table-wrap">
                <table className="g-tabel" style={{ minWidth: 520 }}>
                  <thead><tr><th>Varian</th><th className="k">Pesanan</th><th className="k">Batal</th><th className="k">Retur</th><th className="k">Sisa/pcs</th></tr></thead>
                  <tbody>
                    {risiko.slice(0, 10).map((v) => (
                      <tr key={v.kunci}>
                        <td title={v.nama}>{namaPendek(v.varian, 30)} <span className="t-mute">· {namaPendek(v.nama, 30)}</span></td>
                        <td className="k">{num(v.pesananSemua)}</td>
                        <td className="k">{v.tingkatBatal >= 20 ? <Pil nada="tinggi">{pct(v.tingkatBatal)}</Pil> : pct(v.tingkatBatal)}</td>
                        <td className="k">{pct(v.tingkatRetur)}</td>
                        <td className="k" style={v.sisaPcs < 0 ? { color: 'var(--neg)' } : undefined}>{rpRingkas(v.sisaPcs)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Panel>
            <Panel className="g-sempit" judul="Varian Bocor dan Gratisan">
              <div className="g-daftar" style={{ gap: 6 }}>
                {bocor.slice(0, 5).map((v) => (
                  <div key={v.kunci} className="g-baris-atas"><span className="g-baris-nama" title={v.nama}>{namaPendek(v.varian, 30)}</span>
                    <b style={{ color: 'var(--neg)' }}>{rpRingkas(v.sisaPcs)}/pcs</b></div>
                ))}
                {gratis.slice(0, 4).map((v) => (
                  <div key={v.kunci} className="g-baris-atas"><span className="g-baris-nama" title={v.nama}>{namaPendek(v.varian, 30)} (gratis)</span>
                    <b>{num(v.gratis)}× · HPP {rpRingkas(v.hppGratis)}</b></div>
                ))}
                {!bocor.length && !gratis.length && <p className="g-kosong">Tidak ada varian rugi atau gratisan.</p>}
              </div>
              <Kesimpulan>Kebersihan data: {num(tanpaNama)} varian tanpa nama, {num(tanpaSku)} tanpa SKU, {num(tanpaHpp)} tanpa HPP.</Kesimpulan>
            </Panel>
          </div>

          <Panel judul="Yang Harus Dilakukan"><Tindakan daftar={tindakan} sumber="penjualan-varian" terbuka={terbuka} /></Panel>

          <Panel judul="Semua Varian" meta={<UnduhCsv nama={`varian-${k.kode}`} kolom={kolomCsv}
                 baris={varian.map((v) => Object.fromEntries(kolomCsv.map(([kk]) => [kk, typeof v[kk] === 'number' ? Math.round(v[kk] * 10) / 10 : v[kk]])))} />}>
            <div className="table-wrap">
              <table className="g-tabel" style={{ minWidth: 720 }}>
                <thead><tr><th>Produk</th><th>Varian</th><th className="k">Pcs</th><th className="k">Omzet</th><th className="k">Sisa/pcs</th><th className="k">Batal</th><th className="k">Selisih</th></tr></thead>
                <tbody>
                  {varian.slice(0, 200).map((v) => (
                    <tr key={v.kunci}>
                      <td title={v.nama}>{namaPendek(v.nama, 40)}</td><td>{namaPendek(v.varian, 30)}</td>
                      <td className="k">{num(v.pcs)}</td><td className="k">{rpRingkas(v.omzet)}</td>
                      <td className="k">{v.barisTanpaHpp ? '—' : rpRingkas(v.sisaPcs)}</td><td className="k">{pct(v.tingkatBatal)}</td>
                      <td className="k" style={{ color: v.selisih >= 0 ? 'var(--pos)' : 'var(--neg)' }}>{v.selisih >= 0 ? '+' : '−'}{rpRingkas(Math.abs(v.selisih))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {varian.length > 200 && <p className="g-ket">Menampilkan 200 dari {num(varian.length)} varian; unduh CSV untuk semuanya.</p>}
          </Panel>
        </>)}
      </div>
    </Shell>
  );
}
