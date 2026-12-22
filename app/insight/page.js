import Shell from '../Shell';
import RangePicker from '../RangePicker';
import { Galat } from '../UI';
import { KepalaHalaman, Panel, KotakAngka, BarisBatang, KartuDampak } from '../Gurita';
import { JadikanTugas, SelesaikanTugas } from '../Tugas';
import { ensureSchema, q } from '@/lib/db';
import { rentang, sebelumnya } from '@/lib/rentang';
import { ringkasanGabung } from '@/lib/gabung';
import { ringkasInsight, paretoProduk, metodeBayar, alasanBatal, batalPerToko,
         kelompokBatal, kelompokBayar } from '@/lib/insight';
import { rp, rpRingkas, num, pct, jam, namaPendek as pendek } from '@/lib/fmt';
import { peranSekarang, bolehUang } from '@/lib/auth';
import { barisAnalitik } from '@/lib/analitik';
import BlokTambahan from './BlokTambahan';

export const dynamic = 'force-dynamic';

const RENTANG = [
  ['hari-ini', 'Hari ini'],
  ['bulan-ini', 'Bulan ini'],
  ['bulan-lalu', 'Bulan lalu'],
  ['30h', '30 hari'],
  ['custom', 'Kustom'],
];
const TZ = 'Asia/Jakarta';
const pctTeks = (a, b) => (b ? pct((a / b) * 100) : '0,0%');

/**
 * Ambang penilaian. Angka di sini adalah titik awal yang masuk akal untuk
 * toko alat kesehatan di Shopee/TikTok; bukan aturan marketplace.
 */
const nilaiBatal = (p) => (p < 8 ? ['Aman', 'aman'] : p < 15 ? ['Sedang', 'sedang'] : ['Tinggi', 'tinggi']);
const nilaiUlang = (p) => (p >= 10 ? ['Baik', 'baik'] : p >= 5 ? ['Sedang', 'sedang'] : ['Rendah', 'tinggi']);
const nilaiPotongan = (p) => (p < 15 ? ['Wajar', 'aman'] : p < 22 ? ['Sedang', 'sedang'] : ['Tinggi', 'tinggi']);
const nilaiIklan = (p) => (p < 8 ? ['Wajar', 'aman'] : p < 15 ? ['Sedang', 'sedang'] : ['Tinggi', 'tinggi']);

export default async function Insight({ searchParams }) {
  const kode = RENTANG.some(([k]) => k === searchParams?.r) ? searchParams.r : 'bulan-ini';
  const r = rentang(kode, searchParams?.dari || null, searchParams?.sampai || null);
  const cmp = kode === 'bulan-ini' ? rentang('bulan-lalu') : sebelumnya(r);
  const kini = new Date();
  const hari = Math.max(Math.ceil((Math.min(kini, r.sampai) - r.dari) / 86400e3), 1);

  let d;
  try {
    await ensureSchema();
    const peran = await peranSekarang();
    if (!bolehUang(peran)) {
      return (
        <Shell judul="Insight" rute="/insight">
          <Galat judul="Insight berisi angka keuangan"
                 pesan="Peranmu tidak diberi izin melihat angka rupiah."
                 detail="Minta pemilik akun menyalakan izin keuangan di halaman Pengguna → Peran." />
        </Shell>
      );
    }
    // Dua kelompok berurutan, bukan semuanya sekaligus: ringkasanGabung
    // berat, dan menumpuknya dengan kueri lain membuat Postgres menulis
    // banyak berkas sementara bersamaan.
    const ringkas = await ringkasanGabung(r);
    const baris = await barisAnalitik({ dari: r.dari, sampai: new Date(Math.min(Date.now(), r.sampai)) });
    const [x, xCmp, pareto, bayar, batal, perToko, tugas] = await Promise.all([
      ringkasInsight(r),
      ringkasInsight({ dari: cmp.dari, sampai: new Date(Math.min(cmp.sampai, cmp.dari.getTime() + (Math.min(kini, r.sampai) - r.dari))) }),
      paretoProduk(r),
      metodeBayar(r),
      alasanBatal(r),
      batalPerToko(r),
      q(`SELECT id, judul, isi, kunci, dibuat_oleh, dibuat_at FROM tugas
          WHERE selesai_at IS NULL ORDER BY dibuat_at DESC LIMIT 20`).catch(() => []),
    ]);
    d = { baris, x, xCmp, pareto, bayar: kelompokBayar(bayar), batal: kelompokBatal(batal), perToko, ringkas, tugas };
  } catch (e) {
    return (
      <Shell judul="Insight" rute="/insight">
        <Galat judul="Insight gagal dimuat" pesan={e.message}
               detail={[e.code && `kode: ${e.code}`, e.detail, e.hint].filter(Boolean).join('\n') || null} />
      </Shell>
    );
  }

  const { x } = d;
  const t = d.ringkas.total;
  const pBatal = x.masuk ? (x.batal / x.masuk) * 100 : 0;
  const pUlang = x.pembeli ? (x.ulang / x.pembeli) * 100 : 0;
  const pIklan = t.omzet ? (t.iklan / t.omzet) * 100 : 0;
  const pPotongan = t.omzet ? (t.biaya / t.omzet) * 100 : 0;
  const pShopee = x.gmv_tanpa_batal ? (x.gmv_shopee / x.gmv_tanpa_batal) * 100 : 0;
  const naik = d.xCmp.gmvBersih ? ((x.gmvBersih - d.xCmp.gmvBersih) / d.xCmp.gmvBersih) * 100 : null;
  const namaCmp = { 'bulan-ini': 'bulan lalu', 'bulan-lalu': 'bulan sebelumnya', 'hari-ini': 'kemarin' }[kode] || 'periode sebelumnya';

  // Peringatan diurutkan menurut dampak: tinggi dulu.
  const peringatan = [];
  if (pIklan >= 8) peringatan.push({ dampak: pIklan >= 15 ? 'tinggi' : 'sedang',
    judul: `Iklan ${pct(pIklan)} dari penjualan`,
    isi: `${rpRingkas(t.iklan)} untuk iklan (termasuk PPN). Cek campaign dengan ROAS rendah di halaman Iklan.` });
  if (pPotongan >= 15) peringatan.push({ dampak: pPotongan >= 22 ? 'tinggi' : 'sedang',
    judul: `Potongan marketplace ${pct(pPotongan)}`,
    isi: `${rpRingkas(t.biaya)} dipotong dari ${rpRingkas(t.omzet)} penjualan.` });
  if (pShopee >= 80) peringatan.push({ dampak: 'sedang',
    judul: 'Bergantung pada Shopee',
    isi: `${pct(pShopee)} penjualan dari satu marketplace.` });
  if (pBatal >= 8) peringatan.push({ dampak: pBatal >= 15 ? 'tinggi' : 'sedang',
    judul: `Tingkat batal ${pct(pBatal)}`,
    isi: `${num(x.batal)} pesanan senilai ${rpRingkas(x.gmv_batal)} batal.` });
  if (t.omzet && t.margin < 5) peringatan.push({ dampak: t.margin < 0 ? 'tinggi' : 'sedang',
    judul: `Margin bersih ${pct(t.margin)}`,
    isi: `Laba ${rpRingkas(t.laba)} dari omzet ${rpRingkas(t.omzet)}.` });
  const urutDampak = { tinggi: 0, sedang: 1, rendah: 2 };
  peringatan.sort((a, b) => urutDampak[a.dampak] - urutDampak[b.dampak]);

  // Temuan yang bisa dijadikan tugas.
  const kunciRentang = `${kode}:${r.dari.toISOString().slice(0, 10)}`;
  const temuan = [];
  for (const p of d.pareto.semua.filter((p) => p.pesanan >= 20 && p.batal / p.pesanan >= 0.1).slice(0, 2)) {
    temuan.push({ kunci: `batal-produk:${p.kunci}:${kunciRentang}`,
      judul: `${pendek(p.nama)} batal ${pct((p.batal / p.pesanan) * 100)}`,
      isi: `${num(p.batal)} dari ${num(p.pesanan)} pesanan batal — cek stok dan estimasi kirim.` });
  }
  if (x.sku?.diam > 0) {
    temuan.push({ kunci: `sku-diam:${kunciRentang}`,
      judul: `${num(x.sku.diam)} SKU berstok tidak terjual ${r.label.toLowerCase()}`,
      isi: 'Listing aktif dengan stok tapi tanpa penjualan — coba promo, bundling, atau kurangi pembelian.' });
  }
  for (const s of d.perToko.filter((s) => s.masuk >= 30 && s.batal / s.masuk >= 0.12)
                           .sort((a, b) => b.batal / b.masuk - a.batal / a.masuk).slice(0, 2)) {
    temuan.push({ kunci: `batal-toko:${s.platform}:${s.shop_id}:${kunciRentang}`,
      judul: `Batal tinggi di ${s.nama || s.shop_id}${s.platform === 'tiktok' ? ' (TikTok)' : ''}`,
      isi: `${num(s.batal)} dari ${num(s.masuk)} pesanan batal (${pct((s.batal / s.masuk) * 100)}).` });
  }
  const cegah = d.batal.filter((b) => b.cegah).reduce((a, b) => a + b.jumlah, 0);
  if (cegah >= 10) {
    temuan.push({ kunci: `batal-cegah:${kunciRentang}`,
      judul: `${num(cegah)} pembatalan sebenarnya bisa dicegah toko`,
      isi: 'Pengiriman gagal dan penjual tidak mengirim. Periksa toko dan kurir penyebabnya di Analisa Pembatalan.' });
  }
  const tugasTerbuka = new Set(d.tugas.map((tg) => tg.kunci).filter(Boolean));

  const gKotor = x.gmv_kotor || 0;
  const bagian = (v) => (gKotor ? `${((v / gKotor) * 100).toFixed(1)}%` : '0%');
  const bayarTotal = d.bayar.reduce((a, b) => a + b.jumlah, 0);
  const bayarMaks = Math.max(...d.bayar.map((b) => b.jumlah), 1);
  const batalMaks = Math.max(...d.batal.map((b) => b.jumlah), 1);
  const paretoMaks = Math.max(...d.pareto.atas.map((p) => p.gmv), 1);
  const paretoPersen = d.pareto.total ? (d.pareto.atas.reduce((a, p) => a + p.gmv, 0) / d.pareto.total) * 100 : 0;
  const corong = [
    [x.masuk, 'Pesanan masuk', '100%'],
    [x.valid, 'Pesanan valid', `${pctTeks(x.valid, x.masuk)} lolos`],
    [x.pembeli, 'Pembeli unik', x.pembeli ? `${(x.valid_berid / x.pembeli).toLocaleString('id-ID', { maximumFractionDigits: 2 })} pesanan / pembeli` : '—'],
    [x.ulang, 'Pembeli ulang', `${pctTeks(x.ulang, x.pembeli)} kembali`],
  ];
  const corongMaks = Math.max(x.masuk, 1);
  const [lBatal, nBatal] = nilaiBatal(pBatal);
  const [lUlang, nUlang] = nilaiUlang(pUlang);
  const [lPot, nPot] = nilaiPotongan(pPotongan);
  const bulanTeks = new Intl.DateTimeFormat('id-ID', { timeZone: TZ, month: 'short', year: 'numeric' }).format(r.dari);

  return (
    <Shell judul="Insight" rute="/insight" judulDiHalaman>
      <div className="g-halaman">
        <KepalaHalaman atas={`${r.custom ? r.label : bulanTeks} · semua marketplace · ${hari} hari`} judul="Pusat Insight">
          <RangePicker aktif={kode} awal={searchParams?.dari || ''} akhir={searchParams?.sampai || ''} pilihan={RENTANG} />
        </KepalaHalaman>

        {peringatan.length > 0 ? (
          <div className="g-dampak-grup">
            {peringatan.slice(0, 3).map((p) => <KartuDampak key={p.judul} {...p} />)}
          </div>
        ) : x.masuk > 0 && (
          <div className="note" style={{ margin: 0, background: 'var(--pos-tint)', color: 'var(--pos)' }}>
            Tidak ada peringatan untuk {r.label.toLowerCase()}: iklan, potongan, tingkat batal, dan margin dalam batas wajar.
          </div>
        )}

        <Panel>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 24, alignItems: 'center' }}>
            <div style={{ flex: '1 1 260px' }}>
              <div className="g-label">
                Omzet bersih{naik !== null && (
                  <span style={{ color: naik >= 0 ? 'var(--pos)' : 'var(--neg)' }}>
                    {' · '}{naik >= 0 ? '▲' : '▼'} {pct(Math.abs(naik))} vs {namaCmp}
                  </span>)}
              </div>
              <div className="num" style={{ fontSize: 32, fontWeight: 600 }}>{rp(x.gmvBersih)}</div>
            </div>
            <div style={{ flex: '2 1 360px', minWidth: 0 }}>
              <div className="g-trek" style={{ height: 9, display: 'flex' }} role="img"
                   aria-label={`Omzet kotor ${rp(gKotor)}: bersih ${bagian(x.gmvBersih)}, batal ${bagian(x.gmv_batal)}, retur ${bagian(x.retur)}`}>
                <i style={{ width: bagian(x.gmvBersih), borderRadius: 0 }} />
                <i style={{ width: bagian(x.gmv_batal), background: 'var(--neg-bar)', borderRadius: 0 }} />
                <i style={{ width: bagian(x.retur), background: 'var(--warn-bar)', borderRadius: 0 }} />
              </div>
              <div className="g-sub" style={{ marginTop: 8, display: 'flex', gap: 16, flexWrap: 'wrap' }}>
                <span>Omzet kotor <b style={{ color: 'var(--ink)' }}>{rpRingkas(gKotor)}</b></span>
                <span>Pembatalan <b style={{ color: 'var(--ink)' }}>{rpRingkas(x.gmv_batal)}</b></span>
                <span>Retur <b style={{ color: 'var(--ink)' }}>{rpRingkas(x.retur)}</b></span>
              </div>
            </div>
          </div>
        </Panel>

        <div className="g-kotak-grup empat">
          <KotakAngka label="Pesanan valid" nilai={num(x.valid)} sub={`${pctTeks(x.valid, x.masuk)} dari ${num(x.masuk)} masuk`} />
          <KotakAngka label="Rata-rata / pesanan" nilai={x.valid ? rp(Math.round(x.gmv_valid / x.valid)) : '—'}
                      sub={x.puncakRata ? `tertinggi ${new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', timeZone: TZ })
                        .format(new Date(`${x.puncakRata.hari}T00:00:00+07:00`))}` : null} />
          <KotakAngka label="Tingkat batal" nilai={pct(pBatal)} pil={lBatal} nadaPil={nBatal}
                      sub={`${num(x.batal)} pesanan · ${rpRingkas(x.gmv_batal)}`} />
          <KotakAngka label="Pembeli unik" nilai={num(x.pembeli)}
                      sub={`${pctTeks(x.valid_berid, x.valid)} teridentifikasi`} />
          <KotakAngka label="Pembeli ulang" nilai={num(x.ulang)} pil={lUlang} nadaPil={nUlang}
                      sub={`${pct(pUlang)} dari pembeli unik`} />
          <KotakAngka label="Biaya platform" nilai={rpRingkas(t.biaya)} pil={lPot} nadaPil={nPot}
                      sub={`${pct(pPotongan)} dari penjualan`} />
          <KotakAngka label="SKU Shopee terjual" nilai={`${num(x.sku?.bergerak || 0)} / ${num(x.sku?.katalog || 0)}`}
                      sub={`${pctTeks(x.sku?.bergerak || 0, x.sku?.katalog || 0)} katalog aktif bergerak`} />
          <KotakAngka label="Nilai retur" nilai={rpRingkas(x.retur)}
                      sub={`${pctTeks(x.retur, gKotor)} · ${num(x.returJumlah)} pengajuan`} />
        </div>

        <div className="g-baris-panel">
          <Panel className="g-sempit" judul="Corong Pesanan" meta={r.custom ? null : bulanTeks}>
            <div className="g-daftar" style={{ gap: 10 }}>
              {corong.map(([n, l, s]) => (
                <div key={l} className="g-corong">
                  <div className="g-corong-batang num" style={{ width: `${Math.max((n / corongMaks) * 62, 18)}%` }}>{num(n)}</div>
                  <div><div style={{ fontSize: 13 }}>{l}</div><div className="g-sub">{s}</div></div>
                </div>
              ))}
            </div>
          </Panel>

          <Panel className="g-lebar" judul="Pareto Produk">
            <p className="g-ket">{d.pareto.atas.length} produk = {pct(paretoPersen)} omzet valid</p>
            {d.pareto.atas.length ? (
              <div className="g-daftar">
                {d.pareto.atas.map((p) => (
                  <BarisBatang key={p.kunci} nama={pendek(p.nama)} nilai={rpRingkas(p.gmv)} persen={(p.gmv / paretoMaks) * 100}
                               sub={`${pctTeks(p.gmv, d.pareto.total)} omzet · ${num(p.unit)} pcs${p.batal ? ` · ${num(p.batal)} batal` : ''}`} />
                ))}
              </div>
            ) : <p className="g-kosong">Belum ada penjualan di rentang ini.</p>}
          </Panel>
        </div>

        <div className="g-baris-panel">
          <Panel className="g-lebar" judul="Metode Pembayaran" meta="pesanan valid">
            {d.bayar.length ? (
              <div className="g-daftar">
                {d.bayar.slice(0, 6).map((b) => (
                  <BarisBatang key={b.bayar} nama={b.bayar} nilai={pctTeks(b.jumlah, bayarTotal)}
                               persen={(b.jumlah / bayarMaks) * 100} />
                ))}
              </div>
            ) : <p className="g-kosong">Belum ada pesanan valid.</p>}
          </Panel>
          <Panel className="g-lebar" judul="Kenapa Batal?" meta={`${num(x.batal)} pesanan`}>
            {d.batal.length ? (
              <div className="g-daftar">
                {d.batal.slice(0, 5).map((b) => (
                  <BarisBatang key={b.alasan} nama={b.alasan} nilai={num(b.jumlah)} persen={(b.jumlah / batalMaks) * 100}
                               warna={b.cegah ? 'var(--neg-bar)' : b.ket.startsWith('Pembeli') ? 'var(--warn-bar)' : 'var(--neg-bar)'}
                               sub={`${b.ket} · ${rpRingkas(b.nilai)}`} />
                ))}
              </div>
            ) : <p className="g-kosong">Tidak ada pembatalan di rentang ini.</p>}
          </Panel>
        </div>

        <BlokTambahan rows={d.baris} dari={r.dari} sampai={new Date(Math.min(Date.now(), r.sampai))} />

        <Panel judul="Perlu Tindakan" meta={`${temuan.length} temuan`}>
          {temuan.length ? (
            <div className="g-daftar">
              {temuan.map((tm) => (
                <div key={tm.kunci} className="g-temuan">
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 600 }}>{tm.judul}</div>
                    <div className="g-sub">{tm.isi}</div>
                  </div>
                  <JadikanTugas judul={tm.judul} isi={tm.isi} kunci={tm.kunci} sudah={tugasTerbuka.has(tm.kunci)} />
                </div>
              ))}
            </div>
          ) : <p className="g-kosong">Tidak ada temuan yang perlu ditindak untuk {r.label.toLowerCase()}.</p>}
        </Panel>

        <Panel judul="Tugas Tim" meta={`${d.tugas.length} terbuka`}>
          {d.tugas.length ? (
            <div className="g-daftar">
              {d.tugas.map((tg) => (
                <div key={tg.id} className="g-temuan">
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 600 }}>{tg.judul}</div>
                    <div className="g-sub">{tg.isi}</div>
                    <div className="g-sub">dibuat {tg.dibuat_oleh || 'tanpa nama'} · {jam(tg.dibuat_at)}</div>
                  </div>
                  <SelesaikanTugas id={tg.id} />
                </div>
              ))}
            </div>
          ) : <p className="g-kosong">Belum ada tugas terbuka. Tekan "+ Jadikan tugas" pada temuan di atas untuk menambahkannya.</p>}
        </Panel>
      </div>
    </Shell>
  );
}
