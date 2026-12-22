import Shell from '../../Shell';
import AutoSegar from '../../AutoSegar';
import { Kosong, Catatan, Galat } from '../../UI';
import { KepalaHalaman, Panel, KotakAngka, BarisBatang } from '../../Gurita';
import TutupBuku from './TutupBuku';
import TambahanLabaRugi from './Tambahan';
import Cetak from '../../Cetak';
import { peranSekarang, bolehUang, bolehKelola } from '@/lib/auth';
import { ensureSchema } from '@/lib/db';
import { laporanKeuangan, daftarBulan } from '@/lib/keuangan';
import { potonganBulan, kelengkapan, sidikLaporan, bukuBulan, riwayatBuku } from '@/lib/laporan-bulanan';
import { rp, rpRingkas, num, pct, jam, hariJakarta } from '@/lib/fmt';

export const dynamic = 'force-dynamic';

const NAMA_BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

function labelBulan(iso) {
  const d = new Date(iso);
  return `${NAMA_BULAN[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}
const namaBulan = (iso) => NAMA_BULAN[new Date(iso).getUTCMonth()];

/** Penilaian kotak angka; ambangnya titik awal, bukan aturan marketplace. */
const nilaiPotongan = (p) => (p < 15 ? ['Wajar', 'aman'] : p < 22 ? ['Sedang', 'sedang'] : ['Tinggi', 'tinggi']);
const nilaiIklan = (p) => (p < 8 ? ['Wajar', 'aman'] : p < 15 ? ['Sedang', 'sedang'] : ['Tinggi', 'tinggi']);
const nilaiLaba = (p) => (p < 0 ? ['Rugi', 'tinggi'] : p < 5 ? ['Tipis', 'sedang'] : ['Sehat', 'aman']);

export default async function LaporanBulanan({ searchParams }) {
  await ensureSchema();
  const peran = await peranSekarang();

  if (!bolehUang(peran)) {
    return (
      <Shell judul="Laporan Bulanan" rute="/keuangan">
        <Kosong judul="Halaman ini hanya untuk peran yang boleh melihat data keuangan." />
      </Shell>
    );
  }

  const bulan = daftarBulan(12);
  const dipilih = bulan.find((b) => b.dari === searchParams?.bulan) || bulan[0];

  let L, pot, leng, buku, riwayat, berubah = null;
  try {
    buku = await bukuBulan(dipilih.dari);
    const Lkini = await laporanKeuangan({ ...dipilih, mode: 'bulan' });
    if (buku) {
      // Buku tertutup: tampilkan potret, tapi tetap bandingkan dengan data mentah sekarang.
      L = buku.potret.L;
      pot = { ...buku.potret.potongan, perToko: new Map(Object.entries(buku.potret.potongan.perToko || {})) };
      leng = buku.potret.kelengkapan;
      if (sidikLaporan(Lkini) !== buku.sidik) berubah = Lkini.total;
    } else {
      L = Lkini;
      [pot, leng] = await Promise.all([potonganBulan(dipilih.dari, dipilih.sampai),
                                       kelengkapan(dipilih.dari, dipilih.sampai, L)]);
    }
    riwayat = await riwayatBuku(dipilih.dari);
  } catch (e) {
    return (
      <Shell judul="Laporan Bulanan" rute="/keuangan">
        <Galat judul="Laporan Bulanan gagal dimuat" pesan={e.message}
               detail={[e.code && `kode: ${e.code}`, e.detail, e.hint].filter(Boolean).join('\n') || null} />
      </Shell>
    );
  }

  const t = L.total;
  const pendapatan = t.penjualan + pot.total;
  const persenDari = (x) => (pendapatan ? (x / pendapatan) * 100 : 0);
  const pPot = persenDari(pot.total);
  const pIklan = persenDari(t.iklan);
  const pLaba = persenDari(t.nett);
  const [lPot, nPot] = nilaiPotongan(pPot);
  const [lIklan, nIklan] = nilaiIklan(pIklan);
  const [lLaba, nLaba] = nilaiLaba(pLaba);

  const warnaSkor = leng.skor >= 80 ? 'var(--pos)' : leng.skor >= 60 ? 'var(--warn-bar)' : 'var(--neg)';
  const belum = leng.komponen.filter((k) => k.nilai < 0.995);
  const percaya = leng.skor >= 80 ? 'cukup bisa dipercaya' : leng.skor >= 60 ? 'perlu dibaca hati-hati' : 'belum bisa dipercaya';
  const bisaTutup = dipilih.sampai <= hariJakarta();

  // Air terjun pendapatan ke laba.
  const langkah = [
    ['Pendapatan', pendapatan, 'naik'],
    ['Potongan', -pot.total, 'turun'],
    ['HPP', -t.hpp, 'turun'],
    ['Iklan', -t.iklan, 'turun'],
    ['Opex', -t.totalOpex, 'turun'],
    ['Laba bersih', t.nett, 'akhir'],
  ];
  const skala = Math.max(pendapatan, 1);
  let jalan = 0;
  const batang = langkah.map(([label, v, jenis]) => {
    let atas, tinggi;
    if (jenis === 'naik') { atas = v; tinggi = v; jalan = v; }
    else if (jenis === 'turun') { atas = jalan; tinggi = -v; jalan += v; }
    else { atas = Math.max(v, 0); tinggi = Math.abs(v); }
    return { label, v, jenis, atas: (atas / skala) * 100, tinggi: (tinggi / skala) * 100 };
  });

  const opexPerPenjualan = t.penjualan ? t.totalOpex / t.penjualan : 0;
  const potMaks = Math.max(...pot.rinci.map(([, v]) => v), 1);

  return (
    <Shell judul="Laporan Bulanan" rute="/keuangan" judulDiHalaman
           kanan={<>
             <a className="btn btn-sm" href={`/api/keuangan/ekspor?bulan=${dipilih.dari}`}>Unduh Excel</a>
             <a className="btn btn-sm sembunyi-hp" href="/keuangan/opex">Beban Operasional</a>
             <AutoSegar detik={300} />
           </>}>
      <div className="g-halaman">
        <KepalaHalaman atas={`${labelBulan(dipilih.dari)} · pesanan yang dananya cair`}
                       judul="Laporan Bulanan · Laba Rugi">
          <div className="filter-vals" style={{ flex: 'none' }}>
            {bulan.slice(0, 2).map((b, i) => (
              <a key={b.dari} className="chip" aria-pressed={b.dari === dipilih.dari}
                 href={`/keuangan/bulanan?bulan=${b.dari}`}>{i === 0 ? 'Bulan ini' : 'Bulan lalu'}</a>
            ))}
          </div>
          <form method="get" style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <label className="sr" htmlFor="pilih-bulan">Pilih bulan</label>
            <select id="pilih-bulan" name="bulan" defaultValue={dipilih.dari}>
              {bulan.map((b) => <option key={b.dari} value={b.dari}>{labelBulan(b.dari)}</option>)}
            </select>
            <button className="btn btn-sm" type="submit">Tampilkan</button>
          </form>
          <span className="tanpa-cetak"><Cetak label="Unduh PDF" /></span>
        </KepalaHalaman>

        {buku && (
          <div className="note" style={{ margin: 0, background: 'var(--brand-tint)', color: 'var(--brand-ink)' }}>
            <div>
              <b>Buku {labelBulan(dipilih.dari)} sudah ditutup</b> oleh {buku.ditutup_oleh || 'tanpa nama'} pada {jam(buku.ditutup_at)}.
              Angka di halaman ini adalah potret saat ditutup.
            </div>
          </div>
        )}
        {berubah && (
          <div className="note" style={{ margin: 0, background: 'var(--neg-tint)', color: 'var(--neg)' }}>
            <div>
              <b>Data mentah berubah setelah buku ditutup.</b> Sekarang penjualan {rp(berubah.penjualan)} (potret {rp(t.penjualan)}),
              HPP {rp(berubah.hpp)} (potret {rp(t.hpp)}), laba {rp(berubah.nett)} (potret {rp(t.nett)}).
              Buka kembali buku ini kalau perubahan itu harus masuk laporan.
            </div>
          </div>
        )}

        <Panel>
          <div style={{ display: 'flex', gap: 18, alignItems: 'center', flexWrap: 'wrap' }}>
            <div className="g-cincin" style={{ '--p': leng.skor, background: `conic-gradient(${warnaSkor} calc(var(--p) * 1%), var(--track) 0)` }}
                 role="img" aria-label={`Skor kelengkapan ${leng.skor} dari 100`}>
              <span>{leng.skor}</span>
            </div>
            <div style={{ flex: '1 1 320px', minWidth: 0 }}>
              <div style={{ fontWeight: 600, fontSize: 15 }}>Skor kelengkapan laporan: {leng.skor} / 100</div>
              <div className="g-sub" style={{ fontSize: 12.5 }}>
                Margin {pct(pLaba)} di laporan ini {percaya}.
                {belum.length > 0
                  ? ` Yang belum: ${belum.map((k) => k.label.toLowerCase()).join(', ')}${buku ? '' : ', dan bulan ini belum ditutup buku'}.`
                  : buku ? '' : ' Bulan ini belum ditutup buku.'}
              </div>
            </div>
            <TutupBuku bulan={dipilih.dari} namaBulan={namaBulan(dipilih.dari)} tertutup={!!buku}
                       bisaTutup={bisaTutup} boleh={bolehKelola(peran)}
                       alasanTidakBisa={`Bisa ditutup mulai 1 ${NAMA_BULAN[(new Date(dipilih.dari).getUTCMonth() + 1) % 12]}`} />
          </div>
          <div className="g-kotak-grup" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(220px,1fr))', gap: 16 }}>
            {leng.komponen.map((k) => (
              <BarisBatang key={k.kunci} nama={k.label} nilai={`${Math.round(k.nilai * 100)}%`} persen={k.nilai * 100}
                           warna={k.nilai >= 0.995 ? 'var(--pos)' : 'var(--warn-bar)'} sub={k.ket} />
            ))}
          </div>
          {riwayat.length > 0 && (
            <details>
              <summary className="g-sub" style={{ cursor: 'pointer' }}>Riwayat tutup buku ({riwayat.length})</summary>
              <ul className="g-sub" style={{ margin: '6px 0 0', paddingLeft: 18 }}>
                {riwayat.map((h, i) => (
                  <li key={i}>{h.aksi === 'tutup' ? 'Ditutup' : 'Dibuka kembali'} oleh {h.oleh || 'tanpa nama'} · {jam(h.pada)}
                    {h.alasan ? ` · "${h.alasan}"` : ''}</li>
                ))}
              </ul>
            </details>
          )}
        </Panel>

        {L.opexKosong && (
          <Catatan>
            <b>Beban operasional bulan ini belum diisi.</b> Gaji, cicilan, listrik, wifi,
            dan operasional gudang belum masuk hitungan, jadi Nett Profit di bawah masih
            terlalu besar — yang tampil sebenarnya laba sebelum opex.{' '}
            <a href="/keuangan/opex">Isi sekarang</a>.
          </Catatan>
        )}

        {L.adaTiktok && (
          <Catatan>
            <b>TikTok sudah masuk otomatis</b> dari transaksi statement TikTok (tanggal uang cair),
            dengan cara hitung yang sama dengan Shopee.
            {L.manualDiabaikan?.length > 0 && <> Baris manual <b>{L.manualDiabaikan.join(', ')}</b> di
              Beban Operasional <b>diabaikan</b> untuk bulan ini supaya TikTok tidak terhitung dua kali.</>}
            {L.toko.filter((x) => x.platform === 'TikTok Shop').map((x) => (
              <span key={x.shopId}> Iklan <b>{x.nama}</b>:{' '}
                {x.sumberIklan === 'manual'
                  ? <>dari belanja GMV Max harian ({x.hariIklanManual} hari
                      {x.sumberBelanja === 'api' ? ', otomatis dari TikTok Ads'
                        : x.sumberBelanja === 'campuran' ? `, ${x.hariIklanApi} hari otomatis dari TikTok Ads, sisanya manual`
                        : ', diisi manual'}) —
                      {' '}{rp(x.iklanManual)}, dari situ {rp(x.iklanStatement)} dipotong lewat statement.</>
                  : <>hanya dari potongan statement {rp(x.iklanStatement)}.
                      {' '}<b>Belanja yang dibayar dari saldo iklan belum masuk</b> — hubungkan TikTok Ads
                      atau isi belanja GMV Max harian di <a href="/tiktok">halaman TikTok Shop</a> supaya lengkap.</>}
                {' '}Ditambah PPN 11% seperti laporan Excel.</span>
            ))}
            {' '}Rincian per jenis transaksi bisa dicocokkan di{' '}
            <a href={`/api/tiktok/diagnosa-keuangan?dari=${L.dari}&sampai=${L.sampai}`}>diagnosa keuangan TikTok</a>.
          </Catatan>
        )}

        {t.barisTanpaHpp > 0 && (
          <Catatan>
            <b>{num(t.barisTanpaHpp)} baris pesanan tidak punya HPP.</b> Modalnya terbaca
            nol, jadi laba pada baris itu terlalu besar. Periksa penautan SKU di Master SKU.
          </Catatan>
        )}

        <div className="g-kotak-grup" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(180px,1fr))', gap: 12 }}>
          <KotakAngka label="Pendapatan" nilai={rpRingkas(pendapatan)} sub={`${num(t.pesanan)} pesanan cair`} />
          <KotakAngka label="Potongan marketplace" nilai={rpRingkas(pot.total)} pil={lPot} nadaPil={nPot}
                      sub={`${pct(pPot)} pendapatan`} />
          <KotakAngka label="HPP" nilai={rpRingkas(t.hpp)} sub={pct(persenDari(t.hpp))} />
          <KotakAngka label="Iklan" nilai={rpRingkas(t.iklan)} pil={lIklan} nadaPil={nIklan}
                      sub={`${pct(pIklan)} · termasuk PPN`} />
          <KotakAngka label="Laba bersih" nilai={rpRingkas(t.nett)} pil={lLaba} nadaPil={nLaba}
                      warna={t.nett < 0 ? 'var(--neg)' : undefined} sub={`margin ${pct(pLaba)}`} />
        </div>

        <div className="g-baris-panel">
          <Panel className="g-lebar" judul="Dari Pendapatan ke Laba">
            <p className="g-ket">Tiap batang merah = uang keluar</p>
            <div className="g-terjun" role="img"
                 aria-label={langkah.map(([l, v]) => `${l} ${rpRingkas(v)}`).join(', ')}>
              {batang.map((b) => (
                <div key={b.label} className="g-terjun-kolom">
                  <div className="g-terjun-area">
                    <span className="g-terjun-nilai" style={{ bottom: `calc(${b.atas}% + 4px)` }}>
                      {b.jenis === 'turun' ? '-' : ''}{rpRingkas(Math.abs(b.v)).replace(/^Rp\s?/, 'Rp')}
                    </span>
                    <i className={'g-terjun-batang ' + b.jenis + (b.v < 0 && b.jenis === 'akhir' ? ' rugi' : '')}
                       style={{ bottom: `${Math.max(b.atas - b.tinggi, 0)}%`, height: `${Math.max(b.tinggi, 0.6)}%` }} />
                  </div>
                  <span className="g-terjun-label">{b.label}</span>
                </div>
              ))}
            </div>
          </Panel>

          <Panel className="g-sempit" judul="Potongan Marketplace Lari ke Mana?">
            <p className="g-ket">
              {rpRingkas(pot.total)} = {pct(pPot)} pendapatan
              {t.pesanan ? ` · ±${rpRingkas(pot.total / t.pesanan)} per pesanan` : ''}
            </p>
            {pot.rinci.length ? (
              <div className="g-daftar">
                {pot.rinci.map(([nama, v]) => (
                  <BarisBatang key={nama} nama={nama} nilai={rpRingkas(v)} persen={(v / potMaks) * 100}
                               sub={`${pct(persenDari(v))} pendapatan`} />
                ))}
              </div>
            ) : <p className="g-kosong">Belum ada dana cair bulan ini.</p>}
          </Panel>
        </div>

        <Panel judul="Laba per Toko" meta="Shopee + TikTok">
          <p className="g-ket">
            Laba sudah dikurangi beban operasional {rpRingkas(t.totalOpex)}, dibagi menurut penjualan tiap toko.
          </p>
          {L.toko.length === 0 ? (
            <p className="g-kosong">Belum ada pesanan yang dananya cair di bulan ini.</p>
          ) : (
            <div className="table-wrap">
              <table className="g-tabel" style={{ minWidth: 720 }}>
                <thead><tr>
                  <th>Toko</th><th className="k">Pendapatan</th><th className="k">Potongan</th><th className="k">HPP</th>
                  <th className="k">Iklan</th><th className="k">Laba</th><th className="k">Margin</th>
                </tr></thead>
                <tbody>
                  {L.toko.map((x) => {
                    const p = pot.perToko.get(x.shopId) || 0;
                    const pend = x.penjualan + p;
                    const laba = x.grossProfit - x.penjualan * opexPerPenjualan;
                    const m = pend ? (laba / pend) * 100 : 0;
                    return (
                      <tr key={x.shopId}>
                        <td>{x.nama}{x.manual && <span className="t-mute"> · manual</span>}</td>
                        <td className="k">{rpRingkas(pend)}</td>
                        <td className="k">{rpRingkas(p)}</td>
                        <td className="k">{rpRingkas(x.hpp)}</td>
                        <td className="k">{rpRingkas(x.iklan)}</td>
                        <td className="k" style={laba < 0 ? { color: 'var(--neg)' } : undefined}>{rpRingkas(laba)}</td>
                        <td className="k" style={{ fontWeight: 600, color: m < 0 ? 'var(--neg)' : m < 2.5 ? 'var(--warn)' : 'var(--pos)' }}>
                          {pct(m)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Panel>

        {/* Susunan sengaja meniru sheet SUMMARRY baris demi baris supaya bisa disandingkan dengan Excel. */}
        <Panel judul={`Laba rugi format Excel — ${labelBulan(dipilih.dari)}`} meta="sama dengan sheet SUMMARRY">
          <div className="table-wrap">
            <table className="g-tabel" style={{ minWidth: 420 }}>
              <thead><tr><th>Keterangan</th><th className="k">Saldo</th><th className="k">%</th></tr></thead>
              <tbody>
                <tr><td><b>PENDAPATAN</b></td><td /><td /></tr>
                <tr><td style={{ paddingLeft: 28 }}>Penjualan</td><td className="k">{rp(t.penjualan)}</td><td /></tr>
                <tr>
                  <td style={{ paddingLeft: 28 }}>Harga Pokok Penjualan</td>
                  <td className="k">{rp(t.hpp)}</td>
                  <td className="k">{pct(t.penjualan ? (t.hpp / t.penjualan) * 100 : 0)}</td>
                </tr>
                <tr><td><b>GROSS PROFIT</b></td><td className="k"><b>{rp(t.grossProfit)}</b></td><td className="k"><b>{pct(t.marginKotor)}</b></td></tr>
                <tr><td><b>BEBAN</b></td><td /><td /></tr>
                <tr>
                  <td style={{ paddingLeft: 28 }}>Potongan Iklan <span className="t-mute">(include PPN 11%)</span></td>
                  <td className="k">{rp(t.iklan)}</td><td className="k">{pct(t.persenIklan)}</td>
                </tr>
                {L.beban.map((b) => (
                  <tr key={b.jenis}>
                    <td style={{ paddingLeft: 28 }}>{b.jenis}</td>
                    <td className="k">{rp(b.nominal)}</td><td className="k">{pct(b.persen)}</td>
                  </tr>
                ))}
                <tr>
                  <td><b>NETT PROFIT</b></td>
                  <td className="k" style={{ color: t.nett < 0 ? 'var(--neg)' : undefined }}><b>{rp(t.nett)}</b></td>
                  <td className="k"><b>{pct(t.marginNett)}</b></td>
                </tr>
              </tbody>
            </table>
          </div>
        </Panel>

        <Panel judul="Rekapitulasi per toko" meta="sama dengan sheet REKAP">
          {L.toko.length === 0 ? (
            <p className="g-kosong">Belum ada pesanan yang dananya cair di bulan ini.</p>
          ) : (
            <div className="table-wrap">
              <table className="g-tabel" style={{ minWidth: 980 }}>
                <thead>
                  <tr>
                    <th>Toko</th><th className="k">Pesanan</th><th className="k">Penjualan Bersih</th>
                    <th className="k">HPP</th><th className="k">Margin</th><th className="k">%</th>
                    <th className="k">Total Iklan</th><th className="k">%</th><th className="k">Gross Profit</th><th className="k">%</th>
                  </tr>
                </thead>
                <tbody>
                  {L.toko.map((x) => (
                    <tr key={x.shopId}>
                      <td>{x.nama}{x.manual && <span className="t-mute"> · manual</span>}</td>
                      <td className="k">{x.pesanan ? num(x.pesanan) : '—'}</td>
                      <td className="k">{rp(x.penjualan)}</td>
                      <td className="k">{rp(x.hpp)}</td>
                      <td className="k">{rp(x.margin)}</td>
                      <td className="k">{pct(x.penjualan ? (x.margin / x.penjualan) * 100 : 0)}</td>
                      <td className="k">{rp(x.iklan)}</td>
                      <td className="k">{pct(x.penjualan ? (x.iklan / x.penjualan) * 100 : 0)}</td>
                      <td className="k" style={{ color: x.grossProfit < 0 ? 'var(--neg)' : undefined }}>{rp(x.grossProfit)}</td>
                      <td className="k">{pct(x.penjualan ? (x.grossProfit / x.penjualan) * 100 : 0)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td>Total {L.toko.length} toko</td>
                    <td className="k">{num(t.pesanan)}</td>
                    <td className="k">{rp(t.penjualan)}</td>
                    <td className="k">{rp(t.hpp)}</td>
                    <td className="k">{rp(t.grossProfit)}</td>
                    <td className="k">{pct(t.marginKotor)}</td>
                    <td className="k">{rp(t.iklan)}</td>
                    <td className="k">{pct(t.persenIklan)}</td>
                    <td className="k">{rp(t.grossProfit - t.iklan)}</td>
                    <td className="k">{pct(t.penjualan ? ((t.grossProfit - t.iklan) / t.penjualan) * 100 : 0)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
          <p className="g-ket">
            Gross Profit per toko sudah dikurangi iklan, tapi <b>belum</b> dikurangi beban
            operasional — opex dicatat di tingkat grup, jadi jumlah kolom terakhir tidak sama dengan Nett Profit.
          </p>
        </Panel>

        <TambahanLabaRugi dipilih={dipilih} L={L} pot={pot} leng={leng}
                          basis={searchParams?.basis === 'semua' ? 'semua' : 'cair'} sp={searchParams} />
      </div>
    </Shell>
  );
}
