import Shell from '../../Shell';
import { Galat } from '../../UI';
import { KepalaHalaman, Panel, KotakAngka, BarisBatang, Pil } from '../../Gurita';
import { KendaliAnalitik, Kesimpulan, Tindakan, Arah, PetaPanas, DataKurang, tugasTerbuka } from '../../Analitik';
import UnduhCsv from '../../UnduhCsv';
import { ensureSchema, q } from '@/lib/db';
import { barisAnalitik, bacaKendali, daftarToko, tautKendali } from '@/lib/analitik';
import { jumlah, kelompok, ringkasPer, arah, kuartilTertimbang, perJam } from '@/lib/analitik-hitung';
import { rp, rpRingkas, num, pct, namaPendek } from '@/lib/fmt';
import { peranSekarang, bolehUang } from '@/lib/auth';

export const dynamic = 'force-dynamic';

const PATH = '/laporan-toko/per-produk';
const NAMA_MP = { shopee: 'Shopee', tiktok: 'TikTok' };
const URUT = [['omzet', 'Omzet'], ['pcs', 'Terjual'], ['marginKotor', 'Margin kotor'], ['tingkatBatal', '% batal'],
              ['tingkatRetur', '% retur'], ['naik', 'Pertumbuhan']];

/** Satu produk listing per marketplace, bukan per Master SKU (itu Laporan SKU). */
function ringkasProduk(rows) {
  return ringkasPer(rows, (r) => r.produk, (rs) => {
    const sah = rs.filter((r) => !r.batal);
    const harga = sah.map((r) => [r.nilai / r.qty, r.qty]);
    const hitungHarga = new Map();
    for (const [h, w] of harga) hitungHarga.set(Math.round(h), (hitungHarga.get(Math.round(h)) || 0) + w);
    const favorit = [...hitungHarga.entries()].sort((a, b) => b[1] - a[1])[0];
    const perPembeli = new Map();
    for (const r of sah) if (r.pembeli_id) {
      const k = r.mp + r.shop_id + r.pembeli_id;
      if (!perPembeli.has(k)) perPembeli.set(k, new Set());
      perPembeli.get(k).add(r.oid);
    }
    return {
      nama: rs[0].nama, mp: rs[0].mp, kode: rs[0].kode || rs[0].sku,
      kuartil: kuartilTertimbang(harga), hargaFavorit: favorit ? favorit[0] : null,
      pembeliUlang: [...perPembeli.values()].filter((s) => s.size >= 2).length,
      toko: new Set(rs.map((r) => r.toko)).size,
    };
  });
}

export default async function PenjualanPerProduk({ searchParams }) {
  const sp = searchParams || {};
  const k = bacaKendali(sp);
  let rows, rowsLalu, toko, terbuka, uang;
  try {
    await ensureSchema();
    uang = bolehUang(await peranSekarang());
    rows = await barisAnalitik({ ...k.r, mp: k.mp, toko: k.toko });
    rowsLalu = await barisAnalitik({ ...k.cmp, mp: k.mp, toko: k.toko });
    [toko, terbuka] = await Promise.all([daftarToko(), tugasTerbuka(q)]);
  } catch (e) {
    return <Shell judul="Penjualan per Produk" rute="/laporan-toko"><Galat pesan={e.message} /></Shell>;
  }
  if (!uang) {
    return (
      <Shell judul="Penjualan per Produk" rute="/laporan-toko">
        <Galat judul="Halaman ini berisi omzet dan HPP" pesan="Peranmu tidak diberi izin melihat angka rupiah." />
      </Shell>
    );
  }

  const J = jumlah(rows), L = jumlah(rowsLalu);
  const produk = ringkasProduk(rows);
  const produkLalu = new Map(ringkasPer(rowsLalu, (r) => r.produk).map((p) => [p.kunci, p]));
  for (const p of produk) {
    const l = produkLalu.get(p.kunci);
    p.omzetLalu = l?.omzet || 0;
    p.naik = arah(p.omzet, p.omzetLalu);
    p.porsi = J.omzet ? (p.omzet / J.omzet) * 100 : 0;
  }
  const perMp = ['shopee', 'tiktok'].map((m) => ({
    mp: m, J: jumlah(rows.filter((r) => r.mp === m)), L: jumlah(rowsLalu.filter((r) => r.mp === m)),
    jam: perJam(rows.filter((r) => r.mp === m)),
  })).filter((x) => x.J.pesananSemua || x.L.pesananSemua);
  const teratas = produk[0];
  const top5 = produk.slice(0, 5).reduce((s, p) => s + p.omzet, 0);
  const ketergantungan = J.omzet ? (top5 / J.omzet) * 100 : 0;

  // Peluang lintas marketplace: kode yang laku di satu marketplace saja.
  const perKode = kelompok(rows.filter((r) => !r.batal), (r) => r.kode || r.sku);
  const peluang = [...perKode.entries()].map(([kode, rs]) => {
    const sp2 = rs.filter((r) => r.mp === 'shopee'), tt = rs.filter((r) => r.mp === 'tiktok');
    return { kode, nama: rs[0].nama_master || rs[0].nama, pcsShopee: sp2.reduce((s, r) => s + r.qty, 0),
             pcsTiktok: tt.reduce((s, r) => s + r.qty, 0), omzet: rs.reduce((s, r) => s + r.nilai, 0) };
  }).filter((x) => (x.pcsShopee === 0) !== (x.pcsTiktok === 0) && x.pcsShopee + x.pcsTiktok >= 10)
    .sort((a, b) => b.omzet - a.omzet).slice(0, 8);
  const adaDuaMp = perMp.length === 2;

  // Kesehatan data: SKU sama dipakai beberapa produk, HPP kosong.
  const kodeGanda = [...kelompok(rows, (r) => r.kode || r.sku).entries()]
    .map(([kode, rs]) => ({ kode, produk: new Set(rs.map((r) => r.produk)).size }))
    .filter((x) => x.produk > 1 && x.kode !== '(tanpa SKU)').sort((a, b) => b.produk - a.produk);
  const tanpaHpp = produk.filter((p) => p.barisTanpaHpp > 0);

  const urut = URUT.some(([x]) => x === sp.urut) ? sp.urut : 'omzet';
  const tabel = [...produk].sort((a, b) => (b[urut] ?? -Infinity) - (a[urut] ?? -Infinity));
  const naikTurun = produk.filter((p) => p.naik !== null && (p.omzet + p.omzetLalu) >= 1e6)
    .sort((a, b) => (b.omzet - b.omzetLalu) - (a.omzet - a.omzetLalu));
  const pilih = sp.produk ? produk.find((p) => p.kunci === sp.produk) : null;
  const maksPorsi = Math.max(...produk.slice(0, 12).map((p) => p.omzet), 1);

  const tindakan = [];
  const bocor = produk.filter((p) => p.pesanan >= 5 && p.sisa < 0).sort((a, b) => a.sisa - b.sisa)[0];
  if (bocor) tindakan.push({ kunci: `produk-bocor:${bocor.kunci}:${k.kode}`, judul: `Tinjau harga ${namaPendek(bocor.nama, 50)}`,
    isi: 'Sisa setelah potongan dan HPP negatif: tiap penjualan rugi.', sekarang: rpRingkas(bocor.sisa), target: '≥ Rp 0' });
  const batalTinggi = produk.filter((p) => p.pesananSemua >= 10 && p.tingkatBatal >= 20).sort((a, b) => b.tingkatBatal - a.tingkatBatal)[0];
  if (batalTinggi) tindakan.push({ kunci: `produk-batal:${batalTinggi.kunci}:${k.kode}`,
    judul: `Turunkan batal ${namaPendek(batalTinggi.nama, 50)}`, isi: 'Cek stok, estimasi kirim, dan deskripsi produk.',
    sekarang: pct(batalTinggi.tingkatBatal), target: '≤ 10%' });
  if (ketergantungan >= 60) tindakan.push({ kunci: `produk-gantung:${k.kode}`, judul: 'Kurangi ketergantungan pada 5 produk teratas',
    isi: 'Dorong produk peringkat 6–15 lewat iklan dan bundling.', sekarang: pct(ketergantungan), target: '< 60%' });
  if (peluang[0]) tindakan.push({ kunci: `produk-lintas:${peluang[0].kode}`, judul: `Buka ${namaPendek(peluang[0].nama, 40)} di ${peluang[0].pcsShopee ? 'TikTok' : 'Shopee'}`,
    isi: 'Laku di satu marketplace, belum dijual di yang lain.', sekarang: '0 pcs', target: 'listing aktif' });

  const kolomCsv = [['nama', 'Produk'], ['mp', 'Marketplace'], ['kode', 'SKU / Master'], ['pcs', 'Terjual'], ['omzet', 'Omzet'],
    ['hpp', 'HPP'], ['potongan', 'Potongan'], ['sisa', 'Sisa'], ['marginKotor', 'Margin kotor %'], ['tingkatBatal', '% batal'],
    ['tingkatRetur', '% retur'], ['naik', 'Pertumbuhan %']];
  const bulat = (v) => (typeof v === 'number' ? Math.round(v * 10) / 10 : v);

  return (
    <Shell judul="Penjualan per Produk" rute="/laporan-toko" judulDiHalaman>
      <div className="g-halaman">
        <KepalaHalaman atas={`${k.r.label} · per produk listing · dibanding periode sebelumnya`} judul="Penjualan per Produk">
          <KendaliAnalitik path={PATH} sp={sp} k={k} toko={toko} />
        </KepalaHalaman>

        {!J.pesananSemua ? (
          <Panel><p className="g-kosong">Belum ada penjualan di periode ini.</p></Panel>
        ) : (<>
          {J.hppLengkap < 0.95 && <DataKurang>HPP belum lengkap: {num(J.barisTanpaHpp)} baris tanpa HPP, jadi laba kotor terlalu tinggi.</DataKurang>}
          {J.potonganTaksir > 0 && (
            <p className="g-ket">Potongan Shopee yang sudah cair memakai angka asli escrow. Shopee yang belum cair dan seluruh TikTok
              memakai tarif terukur ({pct((J.potonganTaksir / Math.max(J.potongan, 1)) * 100)} dari potongan adalah taksiran),
              karena TikTok tidak memberi potongan per pesanan.</p>
          )}

          <div className="g-kotak-grup">
            {[{ mp: null, J, L }, ...perMp].map((x) => (
              <KotakAngka key={x.mp || 'semua'} label={x.mp ? NAMA_MP[x.mp] : 'Semua marketplace'} nilai={rpRingkas(x.J.omzet)}
                          sub={<Arah nilai={arah(x.J.omzet, x.L.omzet)} />} />
            ))}
          </div>

          <div className="g-kotak-grup" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(190px,1fr))' }}>
            <KotakAngka label="Laba kotor" nilai={rpRingkas(J.labaKotor)} sub={`margin ${pct(J.marginKotor)}`} />
            <KotakAngka label="Sisa setelah potongan" nilai={rpRingkas(J.sisa)} sub={`${pct(J.marginSisa)} dari omzet, sebelum iklan`} />
            <KotakAngka label="Nilai pesanan" nilai={rpRingkas(J.rataPesanan)}
                        sub={`${J.pcsPesanan.toLocaleString('id-ID', { maximumFractionDigits: 2 })} pcs · ${rpRingkas(J.hargaPcs)}/pcs`} />
            <KotakAngka label="Sisa per pesanan" nilai={rpRingkas(J.sisaPesanan)} sub={<Arah nilai={arah(J.sisaPesanan, L.sisaPesanan)} />} />
            <KotakAngka label="Batal" nilai={pct(J.tingkatBatal)} pil={J.tingkatBatal <= 10 ? 'Aman' : J.tingkatBatal <= 15 ? 'Pantau' : 'Tinggi'}
                        nadaPil={J.tingkatBatal <= 10 ? 'aman' : J.tingkatBatal <= 15 ? 'sedang' : 'tinggi'} />
            <KotakAngka label="Retur" nilai={pct(J.tingkatRetur)} pil={J.tingkatRetur < 2 ? 'Aman' : J.tingkatRetur <= 5 ? 'Pantau' : 'Tinggi'}
                        nadaPil={J.tingkatRetur < 2 ? 'aman' : J.tingkatRetur <= 5 ? 'sedang' : 'tinggi'} />
            <KotakAngka label="Ketergantungan" nilai={pct(ketergantungan)} sub="porsi 5 produk teratas"
                        pil={ketergantungan >= 60 ? 'Tinggi' : null} nadaPil="sedang" />
          </div>

          {adaDuaMp && (
            <div className="g-baris-panel">
              <Panel className="g-lebar" judul="Dari Rp100 Penjualan, Sisa Berapa?" meta="per marketplace, sebelum iklan">
                <div className="g-daftar">
                  {perMp.map((x) => {
                    const o = x.J.omzet || 1;
                    return (
                      <div key={x.mp}>
                        <div className="g-baris-atas"><b>{NAMA_MP[x.mp]}</b><span>sisa Rp {Math.round((x.J.sisa / o) * 100)}</span></div>
                        <div className="g-trek" style={{ display: 'flex', height: 12 }} role="img"
                             aria-label={`${NAMA_MP[x.mp]}: potongan ${Math.round((x.J.potongan / o) * 100)}, HPP ${Math.round((x.J.hpp / o) * 100)}, sisa ${Math.round((x.J.sisa / o) * 100)}`}>
                          <i style={{ width: `${(x.J.potongan / o) * 100}%`, background: 'var(--warn-bar)', borderRadius: 0 }} />
                          <i style={{ width: `${(x.J.hpp / o) * 100}%`, background: 'var(--violet)', borderRadius: 0 }} />
                          <i style={{ width: `${Math.max(x.J.sisa / o, 0) * 100}%`, background: 'var(--pos)', borderRadius: 0 }} />
                        </div>
                        <div className="g-baris-sub">Potongan Rp {Math.round((x.J.potongan / o) * 100)} · HPP Rp {Math.round((x.J.hpp / o) * 100)} · omzet {rpRingkas(x.J.omzet)} · {num(x.J.pesanan)} pesanan</div>
                      </div>
                    );
                  })}
                </div>
                <Kesimpulan>
                  {(() => {
                    const [a, b] = [...perMp].sort((p, q2) => (q2.J.sisa / (q2.J.omzet || 1)) - (p.J.sisa / (p.J.omzet || 1)));
                    return `${NAMA_MP[a.mp]} menyisakan lebih banyak per Rp100 (Rp ${Math.round((a.J.sisa / (a.J.omzet || 1)) * 100)} vs Rp ${Math.round((b.J.sisa / (b.J.omzet || 1)) * 100)}).`;
                  })()}
                </Kesimpulan>
              </Panel>
              <Panel className="g-sempit" judul="Jam Belanja per Marketplace" meta="indeks 100 = jam tersibuk">
                <PetaPanas judulBaris="Jam"
                           baris={perMp.map((x) => ({ kunci: x.mp, label: NAMA_MP[x.mp], jam: x.jam }))}
                           kolom={[0, 3, 6, 9, 12, 15, 18, 21].map((j) => ({ kunci: j, label: String(j).padStart(2, '0') }))}
                           nilai={(b, kk) => {
                             const maks = Math.max(...b.jam.map((x) => x.pcs), 1);
                             const tiga = b.jam.slice(kk.kunci, kk.kunci + 3).reduce((s, x) => s + x.pcs, 0) / 3;
                             return Math.round((tiga / maks) * 100);
                           }} />
              </Panel>
            </div>
          )}

          <div className="g-baris-panel">
            <Panel className="g-lebar" judul="Peta Omzet Produk" meta="panjang = omzet · klik untuk rincian">
              <div className="g-daftar">
                {produk.slice(0, 12).map((p) => (
                  <BarisBatang key={p.kunci} nama={`${namaPendek(p.nama, 55)} · ${NAMA_MP[p.mp]}`} nilai={rpRingkas(p.omzet)}
                               persen={(p.omzet / maksPorsi) * 100} href={tautKendali(PATH, sp, { produk: p.kunci })}
                               warna={p.naik === null ? undefined : p.naik >= 0 ? 'var(--pos)' : 'var(--neg-bar)'}
                               sub={`${pct(p.porsi)} porsi · ${p.naik === null ? 'baru' : `${p.naik >= 0 ? '▲' : '▼'} ${pct(Math.abs(p.naik))}`} · margin ${pct(p.marginKotor)}`} />
                ))}
              </div>
              <Kesimpulan>{namaPendek(teratas.nama, 60)} menyumbang {pct(teratas.porsi)} omzet; 5 produk teratas {pct(ketergantungan)}.</Kesimpulan>
            </Panel>
            <Panel className="g-sempit" judul={pilih ? 'Rincian Produk' : 'Pilih Produk'}>
              {pilih ? (
                <div className="g-daftar" style={{ gap: 8 }}>
                  <b>{namaPendek(pilih.nama, 80)}</b>
                  <span className="g-sub">{NAMA_MP[pilih.mp]} · {pilih.kode} · {pilih.toko} toko</span>
                  {[['Terjual', `${num(pilih.pcs)} pcs`], ['Harga rata-rata', rpRingkas(pilih.hargaPcs)],
                    ['Harga favorit', pilih.hargaFavorit ? rp(pilih.hargaFavorit) : '—'],
                    ['Rentang harga favorit', pilih.kuartil ? `${rpRingkas(pilih.kuartil.q1)} – ${rpRingkas(pilih.kuartil.q3)}` : '—'],
                    ['Margin kotor', pct(pilih.marginKotor)], ['Sisa per pcs', rpRingkas(pilih.pcs ? pilih.sisa / pilih.pcs : 0)],
                    ['% batal', pct(pilih.tingkatBatal)], ['% retur', pct(pilih.tingkatRetur)],
                    ['Pembeli ulang', num(pilih.pembeliUlang)]].map(([a, b]) => (
                    <div key={a} className="g-baris-atas"><span>{a}</span><b>{b}</b></div>
                  ))}
                  <a className="btn btn-sm" href={tautKendali(PATH, sp, { produk: null })}>Tutup rincian</a>
                </div>
              ) : <p className="g-kosong">Klik produk di peta omzet untuk melihat terjual, harga favorit, margin, batal, retur, dan pembeli ulang.</p>}
            </Panel>
          </div>

          <div className="g-baris-panel">
            <Panel className="g-lebar" judul="Tangga Harga" meta="rentang favorit = kuartil 1–3 tertimbang pcs">
              <div className="table-wrap">
                <table className="g-tabel" style={{ minWidth: 520 }}>
                  <thead><tr><th>Produk</th><th>MP</th><th className="k">Harga rata-rata</th><th className="k">Rentang favorit</th><th className="k">Pcs</th></tr></thead>
                  <tbody>
                    {[...produk.slice(0, 15)].sort((a, b) => b.hargaPcs - a.hargaPcs).map((p) => (
                      <tr key={p.kunci}>
                        <td title={p.nama}>{namaPendek(p.nama, 45)}</td><td>{NAMA_MP[p.mp]}</td>
                        <td className="k">{rpRingkas(p.hargaPcs)}</td>
                        <td className="k">{p.kuartil ? `${rpRingkas(p.kuartil.q1)} – ${rpRingkas(p.kuartil.q3)}` : '—'}</td>
                        <td className="k">{num(p.pcs)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Panel>
            <Panel className="g-sempit" judul="Peluang Lintas Marketplace">
              {peluang.length ? (
                <div className="g-daftar" style={{ gap: 8 }}>
                  {peluang.map((x) => (
                    <div key={x.kode}>
                      <div className="g-baris-atas"><span className="g-baris-nama" title={x.nama}>{namaPendek(x.nama, 40)}</span><b>{rpRingkas(x.omzet)}</b></div>
                      <div className="g-baris-sub">Laku {num(x.pcsShopee || x.pcsTiktok)} pcs di {x.pcsShopee ? 'Shopee' : 'TikTok'}, belum terjual di {x.pcsShopee ? 'TikTok' : 'Shopee'}</div>
                    </div>
                  ))}
                </div>
              ) : <p className="g-kosong">{adaDuaMp ? 'Produk laris sudah terjual di dua marketplace.' : 'Hanya satu marketplace di saringan ini.'}</p>}
            </Panel>
          </div>

          <div className="g-baris-panel">
            <Panel className="g-lebar" judul="Peta Laba Produk" meta="porsi omzet × margin kotor">
              <div className="table-wrap">
                <table className="g-tabel" style={{ minWidth: 540 }}>
                  <thead><tr><th>Produk</th><th className="k">Porsi</th><th className="k">Margin kotor</th><th className="k">Sisa/pcs</th><th>Peran</th></tr></thead>
                  <tbody>
                    {produk.slice(0, 15).map((p) => {
                      const besar = p.porsi >= 100 / Math.max(produk.length, 1);
                      const untung = p.marginKotor >= J.marginKotor;
                      const peran = besar && untung ? ['Mesin laba', 'baik'] : besar ? ['Laris tapi tipis', 'sedang']
                        : untung ? ['Untung, perlu didorong', 'info'] : ['Tinjau', 'tinggi'];
                      return (
                        <tr key={p.kunci}>
                          <td title={p.nama}>{namaPendek(p.nama, 45)}</td>
                          <td className="k">{pct(p.porsi)}</td>
                          <td className="k">{p.barisTanpaHpp ? <span className="t-mute">HPP kosong</span> : pct(p.marginKotor)}</td>
                          <td className="k">{rpRingkas(p.pcs ? p.sisa / p.pcs : 0)}</td>
                          <td><Pil nada={peran[1]}>{peran[0]}</Pil></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </Panel>
            <Panel className="g-sempit" judul="Batal × Retur per Produk" meta="minimal 10 pesanan">
              <div className="g-daftar" style={{ gap: 8 }}>
                {produk.filter((p) => p.pesananSemua >= 10).sort((a, b) => (b.tingkatBatal + b.tingkatRetur) - (a.tingkatBatal + a.tingkatRetur))
                  .slice(0, 6).map((p) => (
                    <div key={p.kunci}>
                      <div className="g-baris-atas"><span className="g-baris-nama" title={p.nama}>{namaPendek(p.nama, 40)}</span>
                        <b>{pct(p.tingkatBatal)} / {pct(p.tingkatRetur)}</b></div>
                      <div className="g-baris-sub">batal / retur · {num(p.pesananSemua)} pesanan</div>
                    </div>
                  ))}
              </div>
            </Panel>
          </div>

          <div className="g-baris-panel">
            <Panel className="g-lebar" judul="Naik dan Turun Terbesar" meta="selisih omzet vs periode sebelumnya">
              <div className="g-kotak-grup" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(240px,1fr))' }}>
                {[['Naik', naikTurun.slice(0, 5)], ['Turun', naikTurun.slice(-5).reverse()]].map(([judul, xs]) => (
                  <div key={judul} className="g-daftar" style={{ gap: 6 }}>
                    <b style={{ fontSize: 13 }}>{judul}</b>
                    {xs.map((p) => (
                      <div key={p.kunci} className="g-baris-atas">
                        <span className="g-baris-nama" title={p.nama}>{namaPendek(p.nama, 34)}</span>
                        <b style={{ color: p.omzet >= p.omzetLalu ? 'var(--pos)' : 'var(--neg)' }}>
                          {p.omzet >= p.omzetLalu ? '+' : '−'}{rpRingkas(Math.abs(p.omzet - p.omzetLalu)).replace('Rp ', 'Rp')}</b>
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            </Panel>
            <Panel className="g-sempit" judul="Kesehatan Data">
              <div className="g-daftar" style={{ gap: 8 }}>
                <div className="g-baris-atas"><span>Produk dengan HPP kosong</span><b>{num(tanpaHpp.length)}</b></div>
                <div className="g-baris-atas"><span>SKU dipakai beberapa produk</span><b>{num(kodeGanda.length)}</b></div>
                {kodeGanda.slice(0, 4).map((x) => <div key={x.kode} className="g-baris-sub">{x.kode}: {x.produk} produk</div>)}
                <a className="btn btn-sm" href="/master-sku">Rapikan di Master SKU</a>
                <a className="btn btn-sm" href="/gudang/dos">Lihat stok vs penjualan</a>
              </div>
            </Panel>
          </div>

          <Panel judul="Yang Harus Dilakukan">
            <Tindakan daftar={tindakan} sumber="penjualan-produk" terbuka={terbuka} />
          </Panel>

          <Panel judul="Semua Produk" meta={<UnduhCsv nama={`produk-${k.kode}`} kolom={kolomCsv}
                 baris={tabel.map((p) => Object.fromEntries(kolomCsv.map(([kk]) => [kk, bulat(p[kk])])))} />}>
            <div className="filter-vals">
              {URUT.map(([kk, l]) => (
                <a key={kk} className="chip" aria-pressed={urut === kk} href={tautKendali(PATH, sp, { urut: kk })}>{l}</a>
              ))}
            </div>
            <div className="table-wrap">
              <table className="g-tabel" style={{ minWidth: 820 }}>
                <thead><tr><th>Produk</th><th>MP</th><th className="k">Terjual</th><th className="k">Omzet</th><th className="k">Margin</th>
                  <th className="k">Sisa</th><th className="k">Batal</th><th className="k">Retur</th><th className="k">Arah</th></tr></thead>
                <tbody>
                  {tabel.map((p) => (
                    <tr key={p.kunci}>
                      <td title={p.nama}><a href={tautKendali(PATH, sp, { produk: p.kunci })}>{namaPendek(p.nama, 50)}</a></td>
                      <td>{NAMA_MP[p.mp]}</td>
                      <td className="k">{num(p.pcs)}</td>
                      <td className="k">{rpRingkas(p.omzet)}</td>
                      <td className="k">{p.barisTanpaHpp ? '—' : pct(p.marginKotor)}</td>
                      <td className="k" style={p.sisa < 0 ? { color: 'var(--neg)' } : undefined}>{rpRingkas(p.sisa)}</td>
                      <td className="k">{pct(p.tingkatBatal)}</td>
                      <td className="k">{pct(p.tingkatRetur)}</td>
                      <td className="k"><Arah nilai={p.naik} /></td>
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
