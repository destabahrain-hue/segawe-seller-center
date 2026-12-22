import Shell from '../../Shell';
import { Galat } from '../../UI';
import { KepalaHalaman, Panel, KotakAngka, BarisBatang, Pil } from '../../Gurita';
import { KendaliAnalitik, Kesimpulan, Tindakan, tugasTerbuka } from '../../Analitik';
import UnduhCsv from '../../UnduhCsv';
import { ensureSchema, q } from '@/lib/db';
import { bacaKendali, tautKendali } from '@/lib/analitik';
import { dataRetur, returJadi } from '@/lib/retur-analitik';
import { kelompok, kelompokRetur, median } from '@/lib/analitik-hitung';
import { rentang } from '@/lib/rentang';
import { rpRingkas, num, pct, jam, namaPendek } from '@/lib/fmt';

export const dynamic = 'force-dynamic';

const PATH = '/laporan-toko/analisa-retur';
const RENTANG = [['bulan-ini', 'Bulan ini'], ['bulan-lalu', 'Bulan lalu'], ['30h', '30 hari'], ['90h', '90 hari'], ['custom', 'Kustom']];

/**
 * Analisa Retur (ANALITIK.md nomor 11). Berbeda dari Purna Jual di Pesanan,
 * yang dipakai untuk menindak retur satu per satu.
 */
export default async function AnalisaRetur({ searchParams }) {
  const sp = searchParams || {};
  const k = bacaKendali(sp, '90h');
  const basis = sp.basis === 'pesanan' ? 'pesanan' : 'retur';
  let d, dLalu, bulanIni, terbuka;
  try {
    await ensureSchema();
    d = await dataRetur({ ...k.r, basis });
    dLalu = await dataRetur({ ...k.cmp, basis });
    bulanIni = await dataRetur({ ...rentang('bulan-ini'), basis });
    terbuka = await tugasTerbuka(q);
  } catch (e) {
    return <Shell judul="Analisa Retur" rute="/laporan-toko"><Galat pesan={e.message} /></Shell>;
  }

  const jadi = d.retur.filter(returJadi);
  const jadiLalu = dLalu.retur.filter(returJadi);
  const tingkat = d.pesanan ? (jadi.length / d.pesanan) * 100 : 0;
  const tingkatLalu = dLalu.pesanan ? (jadiLalu.length / dLalu.pesanan) * 100 : 0;
  const nilai = jadi.reduce((s, r) => s + (r.nilai || 0), 0);
  const kembali = jadi.filter((r) => r.needs_logistics !== false);
  const tanpaBarang = jadi.filter((r) => r.needs_logistics === false || r.solution === 1);
  const sampai = jadi.filter((r) => r.arrived_at_wh === 3);
  const lama = jadi.filter((r) => r.update_time && /accepted|complete|closed/i.test(r.status))
    .map((r) => (new Date(r.update_time) - new Date(r.create_time)) / 86400e3).filter((x) => x >= 0);
  const dariLalu = jadi.filter((r) => r.pesanan_dibuat && new Date(r.pesanan_dibuat) < k.r.dari).length;
  const kategori = [...kelompok(jadi, (r) => kelompokRetur(`${r.reason || ''} ${r.text_reason || ''}`).kategori).entries()]
    .map(([kat, rs]) => ({ kat, tim: kelompokRetur(`${rs[0].reason || ''} ${rs[0].text_reason || ''}`).tim, n: rs.length,
                           nilai: rs.reduce((s, r) => s + (r.nilai || 0), 0) }))
    .sort((a, b) => b.n - a.n);
  const perToko = [...kelompok(jadi, (r) => `${r.mp}:${r.shop_name || r.shop_id}`).entries()]
    .map(([kk, rs]) => ({ toko: kk.split(':').slice(1).join(':') + (kk.startsWith('tiktok') ? ' (TikTok)' : ''), n: rs.length, nilai: rs.reduce((s, r) => s + (r.nilai || 0), 0) }))
    .sort((a, b) => b.n - a.n);
  const perProduk = [...kelompok(jadi.filter((r) => r.produk), (r) => r.produk).entries()]
    .map(([p, rs]) => ({ p, n: rs.length })).sort((a, b) => b.n - a.n).slice(0, 8);
  const jenis = [['Retur + refund', jadi.filter((r) => r.solution !== 1 && r.needs_logistics !== false).length],
                 ['Refund saja', tanpaBarang.length]];
  const tahap = [
    ['Diajukan', jadi.length], ['Perlu dikirim balik', kembali.length],
    ['Dalam perjalanan balik', kembali.filter((r) => (r.arrived_at_wh ?? 1) === 1 && !/closed/i.test(r.status)).length],
    ['Diterima gudang', sampai.length], ['Masuk stok lagi (pcs, Gudang › Retur)', d.masukStok],
  ];
  const nada = tingkat < 2 ? ['Sehat', 'aman'] : tingkat <= 5 ? ['Waspada', 'sedang'] : ['Tinggi', 'tinggi'];
  const kmaks = Math.max(...kategori.map((x) => x.n), 1);
  const tindakan = kategori.slice(0, 2).map((x) => ({ kunci: `retur-${x.kat}:${k.kode}`, judul: `Kurangi retur "${x.kat.toLowerCase()}"`,
    isi: `Penanggung jawab: ${x.tim}. ${x.kat === 'Barang rusak' ? 'Tambah bubble wrap dan cek fungsi sebelum kirim.' : x.kat === 'Salah atau kurang' ? 'Cocokkan SKU saat Scan & Kirim.' : x.kat === 'Tidak sesuai deskripsi' ? 'Perjelas foto dan deskripsi produk.' : 'Tindak lanjuti lewat chat pembeli.'}`,
    sekarang: `${num(x.n)} retur`, target: `${num(Math.floor(x.n * 0.7))} retur` }));
  if (d.gagal?.cod > 0) tindakan.push({ kunci: `retur-cod:${k.kode}`, judul: 'Konfirmasi pesanan COD berisiko sebelum kirim',
    isi: 'Gagal kirim COD membuat paket kembali dengan ongkir hilang.', sekarang: `${num(d.gagal.cod)} gagal kirim COD`, target: 'turun 30%' });

  const kolomCsv = [['id', 'No. retur'], ['mp', 'Marketplace'], ['shop_name', 'Toko'], ['order_sn', 'Pesanan'], ['status', 'Status'],
    ['reason', 'Alasan'], ['nilai', 'Nilai'], ['create_time', 'Diajukan']];

  return (
    <Shell judul="Analisa Retur" rute="/laporan-toko" judulDiHalaman>
      <div className="g-halaman">
        <KepalaHalaman atas={`${k.r.label} · basis tanggal ${basis === 'pesanan' ? 'pesanan' : 'retur diajukan'}`} judul="Analisa Retur">
          <KendaliAnalitik path={PATH} sp={sp} k={k} tanpaMp tanpaToko rentang={RENTANG} />
          <div className="filter-vals" style={{ flex: 'none' }}>
            {[['retur', 'Tanggal retur'], ['pesanan', 'Tanggal pesanan']].map(([b, l]) => (
              <a key={b} className="chip" aria-pressed={basis === b} href={tautKendali(PATH, sp, { basis: b === 'retur' ? null : b })}>{l}</a>
            ))}
          </div>
        </KepalaHalaman>
        <p className="g-ket">Untuk menindak retur satu per satu, buka <a href="/pesanan/retur">Pesanan › Purna Jual</a>.</p>
        {!d.retur.length && !d.gagal?.n ? <Panel><p className="g-kosong">Tidak ada retur di periode ini. Tarik ulang retur di Purna Jual kalau angka ini terasa salah.</p></Panel> : (<>
          <Panel>
            <div style={{ display: 'flex', gap: 24, flexWrap: 'wrap', alignItems: 'center' }}>
              <div style={{ flex: '1 1 260px' }}>
                <div className="g-label">Tingkat retur</div>
                <div className="num" style={{ fontSize: 30, fontWeight: 600 }}>{pct(tingkat)} <Pil nada={nada[1]}>{nada[0]}</Pil></div>
                <div className="g-sub">{num(jadi.length)} retur dari {num(d.pesanan)} pesanan · periode lalu {pct(tingkatLalu)}</div>
              </div>
              <div style={{ flex: '2 1 320px' }}>
                <div className="a-meteran" role="img" aria-label={`Tingkat retur ${pct(tingkat)}; sehat di bawah 2%, waspada 2–5%`}>
                  <i style={{ width: `${Math.min(tingkat / 10, 1) * 100}%`, background: tingkat < 2 ? 'var(--pos)' : tingkat <= 5 ? 'var(--warn-bar)' : 'var(--neg-bar)' }} />
                  <b style={{ left: '20%' }} /><b style={{ left: '50%' }} />
                </div>
                <div className="g-sub" style={{ display: 'flex', justifyContent: 'space-between', marginTop: 6 }}><span>0%</span><span>2%</span><span>5%</span><span>10%</span></div>
              </div>
            </div>
          </Panel>

          <div className="g-kotak-grup" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(180px,1fr))' }}>
            <KotakAngka label="Nilai retur" nilai={rpRingkas(nilai)} sub={`bulan berjalan ${rpRingkas(bulanIni.retur.filter(returJadi).reduce((s, r) => s + (r.nilai || 0), 0))}`} />
            <KotakAngka label="Paket kembali" nilai={num(kembali.length)} sub={`${num(sampai.length)} sudah sampai gudang`} />
            <KotakAngka label="Gagal kirim" nilai={num(d.gagal?.n || 0)} sub={`${num(d.gagal?.cod || 0)} COD · ${rpRingkas(d.gagal?.nilai || 0)}`} />
            <KotakAngka label="Refund tanpa barang" nilai={num(tanpaBarang.length)} />
            <KotakAngka label="Dari pesanan periode lalu" nilai={num(dariLalu)} />
            <KotakAngka label="Waktu kembali" nilai={lama.length ? `${median(lama).toFixed(1)} hari` : '—'}
                        sub={lama.length ? `rata-rata ${(lama.reduce((s, x) => s + x, 0) / lama.length).toFixed(1)} · terlama ${Math.max(...lama).toFixed(0)} hari` : 'belum ada retur selesai'} />
          </div>

          <div className="g-baris-panel">
            <Panel className="g-lebar" judul="Perjalanan Paket Retur" meta="5 tahap">
              <div className="g-daftar">
                {tahap.map(([l, n]) => <BarisBatang key={l} nama={l} nilai={num(n)} persen={(n / Math.max(jadi.length, 1)) * 100} />)}
              </div>
              <Kesimpulan>Tahap terakhir dicatat manual di Gudang (jenis Retur), jadi belum terhubung per nomor retur.</Kesimpulan>
            </Panel>
            <Panel className="g-sempit" judul="Jenis Retur">
              <div className="g-daftar" style={{ gap: 6 }}>
                {jenis.map(([l, n]) => <div key={l} className="g-baris-atas"><span>{l}</span><b>{num(n)}</b></div>)}
              </div>
            </Panel>
          </div>

          <Panel judul="Kenapa Dikembalikan" meta="dengan tim penanggung jawab">
            <div className="g-daftar">
              {kategori.map((x) => <BarisBatang key={x.kat} nama={`${x.kat} · ${x.tim}`} nilai={num(x.n)} persen={(x.n / kmaks) * 100}
                                                sub={`${pct((x.n / Math.max(jadi.length, 1)) * 100)} · ${rpRingkas(x.nilai)}`} />)}
            </div>
            {kategori[0] && <Kesimpulan>Alasan terbanyak "{kategori[0].kat.toLowerCase()}" ({pct((kategori[0].n / Math.max(jadi.length, 1)) * 100)}); penanggung jawabnya {kategori[0].tim}.</Kesimpulan>}
          </Panel>

          <div className="g-baris-panel">
            <Panel className="g-sempit" judul="Per Toko">
              <div className="g-daftar" style={{ gap: 6 }}>
                {perToko.map((t) => <div key={t.toko} className="g-baris-atas"><span className="g-baris-nama">{t.toko}</span><b>{num(t.n)} · {rpRingkas(t.nilai)}</b></div>)}
              </div>
            </Panel>
            <Panel className="g-lebar" judul="Produk dengan Retur">
              <div className="g-daftar" style={{ gap: 6 }}>
                {perProduk.length ? perProduk.map((x) => <div key={x.p} className="g-baris-atas"><span className="g-baris-nama" title={x.p}>{namaPendek(x.p, 60)}</span><b>{num(x.n)}</b></div>)
                  : <p className="g-kosong">Nama produk tidak tersimpan di data retur.</p>}
              </div>
            </Panel>
          </div>

          <Panel judul="Yang Harus Dilakukan"><Tindakan daftar={tindakan} sumber="analisa-retur" terbuka={terbuka} /></Panel>

          <Panel judul="Tabel Paket Retur" meta={<UnduhCsv nama={`retur-${k.kode}`} kolom={kolomCsv} baris={d.retur} />}>
            <div className="table-wrap">
              <table className="g-tabel" style={{ minWidth: 720 }}>
                <thead><tr><th>Diajukan</th><th>Toko</th><th>Pesanan</th><th>Alasan</th><th>Status</th><th className="k">Nilai</th></tr></thead>
                <tbody>
                  {d.retur.slice(0, 100).map((r) => (
                    <tr key={r.mp + r.id}><td>{jam(r.create_time)}</td><td>{r.shop_name || r.shop_id}{r.mp === 'tiktok' ? ' (TikTok)' : ''}</td>
                      <td className="mono">{r.order_sn}</td><td>{kelompokRetur(`${r.reason || ''} ${r.text_reason || ''}`).kategori}</td>
                      <td className="t-mute">{r.status}</td><td className="k">{rpRingkas(r.nilai || 0)}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
            {d.retur.length > 100 && <p className="g-ket">Menampilkan 100 dari {num(d.retur.length)}; unduh CSV untuk semuanya.</p>}
          </Panel>
        </>)}
      </div>
    </Shell>
  );
}
