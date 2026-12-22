import Shell from '../Shell';
import { Galat } from '../UI';
import { KepalaHalaman, Panel, KotakAngka, BarisBatang, Pil } from '../Gurita';
import { KendaliAnalitik, Kesimpulan, Tindakan, PetaPanas, Arah, tugasTerbuka } from '../Analitik';
import UnduhCsv from '../UnduhCsv';
import { ensureSchema, q } from '@/lib/db';
import { barisAnalitik, bacaKendali, daftarToko } from '@/lib/analitik';
import { jumlah, ringkasPer, kelompok, kelompokPerbaikan, perTanggal, arah } from '@/lib/analitik-hitung';
import { rpRingkas, num, pct, namaPendek } from '@/lib/fmt';
import { peranSekarang, bolehUang } from '@/lib/auth';

export const dynamic = 'force-dynamic';

const PATH = '/analisa-pembatalan';
const HARI = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];
const NAMA = { shopee: 'Shopee', tiktok: 'TikTok' };
const nilaiBatal = (p) => (p <= 10 ? ['Sehat', 'aman'] : p <= 15 ? ['Pantau', 'sedang'] : ['Tinggi', 'tinggi']);
const KELOMPOK = ['Bisa dicegah toko', 'Bisa dikurangi lewat komunikasi', 'Wajar, biasanya pesan ulang', 'Tidak jelas'];

/** Analisa Pembatalan (ANALITIK.md nomor 10), Shopee + TikTok. Ambang sehat ≤ 10%. */
export default async function AnalisaPembatalan({ searchParams }) {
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
    return <Shell judul="Analisa Pembatalan" rute="/analisa-pembatalan"><Galat judul="Analisa Pembatalan gagal dimuat" pesan={e.message} /></Shell>;
  }
  const J = jumlah(rows), L = jumlah(rowsLalu);
  const rp = (v) => (uang ? rpRingkas(v) : '—');
  // Satu baris per pesanan batal.
  const pesananBatal = [...kelompok(rows.filter((r) => r.batal), (r) => r.mp + r.oid).values()].map((rs) => ({
    ...rs[0], nilaiPesanan: rs.reduce((s, r) => s + r.nilai, 0), ...kelompokPerbaikan(rs[0].alasan, rs[0].mp),
  }));
  const kel = KELOMPOK.map((nama) => {
    const rs = pesananBatal.filter((p) => p.kelompok === nama);
    return { nama, n: rs.length, nilai: rs.reduce((s, p) => s + p.nilaiPesanan, 0), saran: rs[0]?.saran || kelompokPerbaikan(nama === 'Tidak jelas' ? null : 'x', 'tiktok').saran };
  });
  const kelMaks = Math.max(...kel.map((x) => x.n), 1);
  const [lB, nB] = nilaiBatal(J.tingkatBatal);
  const selamat = Math.max(J.batal - Math.floor(J.pesananSemua * 0.1), 0);
  const rataBatal = J.batal ? J.batalNilai / J.batal : 0;
  const sebelumBayar = pesananBatal.filter((p) => /unpaid|payment/i.test(p.alasan || '')).length;
  const perMp = ['shopee', 'tiktok'].map((m) => ({ m, J: jumlah(rows.filter((r) => r.mp === m)) })).filter((x) => x.J.pesananSemua);
  const perBayar = ringkasPer(rows, (r) => (/cod|cash on delivery/i.test(r.bayar) ? 'COD' : /paylater/i.test(r.bayar) ? 'PayLater' : 'Lainnya'));
  const produk = ringkasPer(rows, (r) => r.produk, (rs) => ({ nama: rs[0].nama, mp: rs[0].mp }))
    .filter((p) => p.pesananSemua >= 5).sort((a, b) => b.tingkatBatal - a.tingkatBatal);
  const produk40 = produk.filter((p) => p.tingkatBatal >= 40);
  const harian = perTanggal(rows, k.r.dari, k.ujung);
  const terburuk = harian.filter((h) => h.pesananSemua >= 5).sort((a, b) => b.tingkatBatal - a.tingkatBatal)[0];
  const pembeli = [...kelompok(pesananBatal.filter((p) => p.pembeli_id), (p) => p.mp + p.shop_id + p.pembeli_id).values()]
    .map((ps) => ({ nama: ps[0].pembeli || `pembeli ${ps[0].pembeli_id.slice(0, 6)}`, toko: ps[0].toko, n: ps.length,
                    semua: new Set(rows.filter((r) => r.pembeli_id === ps[0].pembeli_id && r.shop_id === ps[0].shop_id).map((r) => r.oid)).size }))
    .filter((x) => x.n >= 2).sort((a, b) => b.n - a.n).slice(0, 10);
  const perToko = ringkasPer(rows, (r) => r.kunciToko, (rs) => ({ nama: rs[0].toko })).filter((t) => t.pesananSemua >= 10)
    .sort((a, b) => b.tingkatBatal - a.tingkatBatal);
  const kurir = ringkasPer(rows, (r) => `${r.mp === 'tiktok' ? 'TikTok · ' : ''}${r.kurir}`, (rs) => ({
    gagal: new Set(rs.filter((r) => r.batal && /failed delivery|lost/i.test(r.alasan || '')).map((r) => r.oid)).size,
  })).filter((x) => x.gagal > 0).map((x) => ({ ...x, p: x.pesananSemua ? (x.gagal / x.pesananSemua) * 100 : 0 })).sort((a, b) => b.p - a.p);
  // Kalender: minggu ke-n × hari.
  const minggu = [...new Set(harian.map((h) => Math.floor((new Date(`${h.tgl}T12:00:00+07:00`) - k.r.dari) / (7 * 86400e3))))];
  const sel = new Map(harian.map((h) => {
    const i = Math.floor((new Date(`${h.tgl}T12:00:00+07:00`) - k.r.dari) / (7 * 86400e3));
    const dow = (new Date(`${h.tgl}T12:00:00+07:00`).getUTCDay() + 6) % 7;
    return [`${i}|${dow}`, h];
  }));

  const tindakan = [];
  const cegah = kel[0];
  if (cegah.n) tindakan.push({ kunci: `batal-cegah:${k.kode}`, judul: 'Tekan pembatalan yang bisa dicegah toko',
    isi: cegah.saran, sekarang: `${num(cegah.n)} pesanan`, target: `${num(Math.floor(cegah.n * 0.5))} pesanan` });
  if (produk40[0]) tindakan.push({ kunci: `batal-produk:${produk40[0].kunci}:${k.kode}`, judul: `Periksa ${namaPendek(produk40[0].nama, 40)}`,
    isi: 'Batal di atas 40%: cek stok, estimasi kirim, dan harga.', sekarang: pct(produk40[0].tingkatBatal), target: '≤ 10%' });
  const cod = perBayar.find((x) => x.kunci === 'COD');
  if (cod && cod.tingkatBatal > J.tingkatBatal + 3) tindakan.push({ kunci: `batal-cod:${k.kode}`, judul: 'Konfirmasi pesanan COD sebelum Pack',
    isi: 'Batal COD jauh di atas rata-rata.', sekarang: pct(cod.tingkatBatal), target: pct(J.tingkatBatal) });

  const kolomCsv = [['order_sn', 'Pesanan'], ['toko', 'Toko'], ['alasan', 'Alasan'], ['kelompok', 'Kelompok'], ['bayar', 'Bayar'], ['tgl', 'Tanggal'], ['nilaiPesanan', 'Nilai']];

  return (
    <Shell judul="Analisa Pembatalan" rute="/analisa-pembatalan" judulDiHalaman>
      <div className="g-halaman">
        <KepalaHalaman atas={`${k.r.label} · Shopee + TikTok`} judul="Analisa Pembatalan">
          <KendaliAnalitik path={PATH} sp={sp} k={k} toko={toko} />
        </KepalaHalaman>
        {!J.pesananSemua ? <Panel><p className="g-kosong">Belum ada pesanan di periode ini.</p></Panel> : (<>
          <Panel>
            <div style={{ display: 'flex', gap: 24, flexWrap: 'wrap', alignItems: 'center' }}>
              <div style={{ flex: '1 1 260px' }}>
                <div className="g-label">Tingkat batal</div>
                <div className="num" style={{ fontSize: 30, fontWeight: 600 }}>{pct(J.tingkatBatal)} <Pil nada={nB}>{lB}</Pil></div>
                <div className="g-sub">{num(J.batal)} dari {num(J.pesananSemua)} pesanan · {rp(J.batalNilai)} · periode lalu {pct(L.tingkatBatal)} <Arah nilai={arah(J.tingkatBatal, L.tingkatBatal)} balik /></div>
              </div>
              <div style={{ flex: '2 1 320px' }}>
                <div className="a-meteran" role="img" aria-label={`Tingkat batal ${pct(J.tingkatBatal)}; sehat sampai 10%`}>
                  <i style={{ width: `${Math.min(J.tingkatBatal / 30, 1) * 100}%`, background: J.tingkatBatal <= 10 ? 'var(--pos)' : J.tingkatBatal <= 15 ? 'var(--warn-bar)' : 'var(--neg-bar)' }} />
                  <b style={{ left: `${(10 / 30) * 100}%` }} />
                </div>
                <div className="g-sub" style={{ marginTop: 6 }}>Garis = ambang sehat 10%. {selamat
                  ? `Kalau jadi 10%, ${num(selamat)} pesanan (${rp(selamat * rataBatal)}) terselamatkan.` : 'Sudah di bawah ambang.'}</div>
              </div>
            </div>
          </Panel>

          <Panel judul="Siapa yang Bisa Memperbaiki">
            <div className="g-daftar">
              {kel.map((x) => <BarisBatang key={x.nama} nama={x.nama} nilai={num(x.n)} persen={(x.n / kelMaks) * 100}
                warna={x.nama === KELOMPOK[0] ? 'var(--neg-bar)' : x.nama === KELOMPOK[1] ? 'var(--warn-bar)' : 'var(--ink-300)'}
                sub={`${pct(J.batal ? (x.n / J.batal) * 100 : 0)} · ${rp(x.nilai)} · ${x.saran}`} />)}
            </div>
          </Panel>

          <div className="g-kotak-grup" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(180px,1fr))' }}>
            <KotakAngka label="Bisa dicegah toko" nilai={num(kel[0].n)} sub={rp(kel[0].nilai)} />
            <KotakAngka label="Kemungkinan pesan ulang" nilai={num(kel[2].n)} sub="ubah alamat, varian, voucher" />
            <KotakAngka label="Batal sebelum bayar" nilai={num(sebelumBayar)} />
            {perMp.map((x) => <KotakAngka key={x.m} label={`Batal ${NAMA[x.m]}`} nilai={pct(x.J.tingkatBatal)} sub={`${num(x.J.batal)} pesanan`} />)}
            {perBayar.filter((x) => x.kunci !== 'Lainnya').map((x) => <KotakAngka key={x.kunci} label={`Batal ${x.kunci}`} nilai={pct(x.tingkatBatal)} sub={`${num(x.pesananSemua)} pesanan`} />)}
            <KotakAngka label="Produk batal ≥ 40%" nilai={num(produk40.length)} sub="minimal 5 pesanan" />
            <KotakAngka label="Hari terburuk" nilai={terburuk ? pct(terburuk.tingkatBatal) : '—'}
                        sub={terburuk ? new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', timeZone: 'Asia/Jakarta' }).format(new Date(`${terburuk.tgl}T12:00:00+07:00`)) : ''} />
          </div>

          <div className="g-baris-panel">
            <Panel className="g-lebar" judul="Kalender Pembatalan" meta="% batal per hari">
              <PetaPanas judulBaris="Minggu" baris={minggu.map((i) => ({ kunci: i, label: `Mg ${i + 1}` }))}
                         kolom={HARI.map((h, i) => ({ kunci: i, label: h }))}
                         nilai={(b, kk) => { const h = sel.get(`${b.kunci}|${kk.kunci}`); return h ? Math.round(h.tingkatBatal) : 0; }}
                         format={(v) => `${v}%`} />
            </Panel>
            <Panel className="g-sempit" judul="Kurir dengan Pengiriman Gagal">
              {kurir.length ? (
                <div className="g-daftar" style={{ gap: 8 }}>
                  {kurir.slice(0, 6).map((x) => <BarisBatang key={x.kunci} nama={x.kunci} nilai={pct(x.p)} persen={Math.min(x.p * 10, 100)}
                                                            warna="var(--neg-bar)" sub={`${num(x.gagal)} gagal dari ${num(x.pesananSemua)}`} />)}
                </div>
              ) : <p className="g-kosong">Tidak ada pengiriman gagal tercatat. TikTok belum memberi alasan batal.</p>}
            </Panel>
          </div>

          <div className="g-baris-panel">
            <Panel className="g-lebar" judul="Produk Paling Sering Batal" meta="minimal 5 pesanan">
              <div className="table-wrap">
                <table className="g-tabel" style={{ minWidth: 480 }}>
                  <thead><tr><th>Produk</th><th className="k">Pesanan</th><th className="k">Batal</th><th className="k">Nilai batal</th></tr></thead>
                  <tbody>
                    {produk.slice(0, 10).map((p) => (
                      <tr key={p.kunci}><td title={p.nama}>{namaPendek(p.nama, 45)} <span className="t-mute">· {NAMA[p.mp]}</span></td>
                        <td className="k">{num(p.pesananSemua)}</td>
                        <td className="k">{p.tingkatBatal >= 40 ? <Pil nada="tinggi">{pct(p.tingkatBatal)}</Pil> : pct(p.tingkatBatal)}</td>
                        <td className="k">{rp(p.batalNilai)}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Panel>
            <Panel className="g-sempit" judul="Pembeli Paling Sering Batal" meta="≥ 2 pesanan batal">
              {pembeli.length ? (
                <div className="g-daftar" style={{ gap: 6 }}>
                  {pembeli.map((x) => <div key={x.nama + x.toko} className="g-baris-atas"><span className="g-baris-nama" title={x.toko}>{x.nama}</span><b>{x.n} dari {x.semua}</b></div>)}
                </div>
              ) : <p className="g-kosong">Tidak ada pembeli dengan dua pembatalan atau lebih.</p>}
              <Kesimpulan>Konfirmasi lewat chat sebelum mengirim COD ke pembeli di daftar ini.</Kesimpulan>
            </Panel>
          </div>

          <Panel judul="Tingkat Batal per Toko" meta="minimal 10 pesanan">
            <div className="table-wrap">
              <table className="g-tabel" style={{ minWidth: 460 }}>
                <thead><tr><th>Toko</th><th className="k">Masuk</th><th className="k">Batal</th><th className="k">Tingkat</th><th className="k">Nilai</th></tr></thead>
                <tbody>
                  {perToko.map((t) => {
                    const [l, n] = nilaiBatal(t.tingkatBatal);
                    return (
                      <tr key={t.kunci}><td>{t.nama}</td><td className="k">{num(t.pesananSemua)}</td>
                        <td className="k"><a className="g-tautan-angka" href={`/pesanan?s=batal&toko=${encodeURIComponent(String(t.kunci).replace(/^tt-/, ''))}`}>{num(t.batal)}</a></td>
                        <td className="k"><Pil nada={n}>{pct(t.tingkatBatal)} · {l}</Pil></td><td className="k">{rp(t.batalNilai)}</td></tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Panel>

          <Panel judul="Yang Harus Dilakukan"><Tindakan daftar={tindakan} sumber="analisa-pembatalan" terbuka={terbuka} /></Panel>

          <Panel judul="Daftar Pesanan Batal" meta={<UnduhCsv nama={`batal-${k.kode}`} kolom={kolomCsv}
                 baris={pesananBatal.map((p) => ({ ...p, nilaiPesanan: Math.round(p.nilaiPesanan) }))} />}>
            <p className="g-ket">{num(pesananBatal.length)} pesanan; unduh CSV untuk daftar lengkap dengan alasan dan kelompoknya.</p>
          </Panel>
        </>)}
      </div>
    </Shell>
  );
}
