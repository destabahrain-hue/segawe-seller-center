import Shell from '../../Shell';
import { Galat } from '../../UI';
import { KepalaHalaman, Panel, KotakAngka, BarisBatang, Pil } from '../../Gurita';
import { KendaliAnalitik, Kesimpulan, DataKurang } from '../../Analitik';
import UnduhCsv from '../../UnduhCsv';
import { ensureSchema } from '@/lib/db';
import { bacaKendali, daftarToko, tautKendali } from '@/lib/analitik';
import { transaksiRentang, potonganTakKonsisten, hargaBervariasi, SEBARAN_MARGIN, LIHAT } from '@/lib/transaksi';
import { rp, rpRingkas, num, pct, jam, namaPendek } from '@/lib/fmt';
import { peranSekarang, bolehUang } from '@/lib/auth';

export const dynamic = 'force-dynamic';

const PATH = '/keuangan/transaksi';
const PER_HALAMAN = 50;
const NAMA_STATUS = {
  COMPLETED: 'Selesai', SHIPPED: 'Dikirim', TO_CONFIRM_RECEIVE: 'Dikirim', READY_TO_SHIP: 'Perlu dikirim',
  PROCESSED: 'Diproses', CANCELLED: 'Batal', IN_CANCEL: 'Pengajuan batal', TO_RETURN: 'Retur',
  AWAITING_SHIPMENT: 'Perlu dikirim', AWAITING_COLLECTION: 'Menunggu kurir', IN_TRANSIT: 'Dikirim', DELIVERED: 'Sampai',
};

export default async function Transaksi({ searchParams }) {
  const sp = searchParams || {};
  const k = bacaKendali(sp);
  let data, toko, uang;
  try {
    await ensureSchema();
    uang = bolehUang(await peranSekarang());
    if (uang) {
      data = await transaksiRentang({ ...k.r, mp: k.mp, toko: k.toko });
      toko = await daftarToko();
    }
  } catch (e) {
    return <Shell judul="Transaksi" rute="/keuangan"><Galat pesan={e.message} /></Shell>;
  }
  if (!uang) {
    return (
      <Shell judul="Transaksi" rute="/keuangan">
        <Galat judul="Halaman ini berisi angka rupiah" pesan="Peranmu tidak diberi izin melihat angka rupiah." />
      </Shell>
    );
  }

  const { daftar, iklan } = data;
  const sah = daftar.filter((t) => !t.batal);
  const penjualan = sah.reduce((s, t) => s + t.penjualan, 0);
  const potongan = sah.reduce((s, t) => s + t.potongan, 0);
  const denganHpp = sah.filter((t) => !t.hppKosong);
  const hpp = sah.reduce((s, t) => s + t.hpp, 0);
  const penjualanHpp = denganHpp.reduce((s, t) => s + t.penjualan, 0);
  const labaKotor = denganHpp.reduce((s, t) => s + t.laba, 0);
  const sisa = penjualan - potongan - hpp - iklan;
  const per100 = (x) => (penjualan ? (x / penjualan) * 100 : 0);
  const terbesar = [...sah].sort((a, b) => b.penjualan - a.penjualan)[0];
  const tanpaHpp = sah.filter((t) => t.hppKosong).length;
  const taksir = sah.filter((t) => t.taksir).length;

  const sebaran = SEBARAN_MARGIN.map(([label, uji]) => ({ label, n: denganHpp.filter((t) => uji(t.persenLaba)).length }));
  const maksSebaran = Math.max(...sebaran.map((x) => x.n), 1);
  const tak = potonganTakKonsisten(daftar).slice(0, 8);
  const bervariasi = hargaBervariasi(daftar).slice(0, 8);

  // Komponen potongan hanya dari pesanan Shopee yang sudah cair; lainnya tidak dirinci.
  const cair = sah.filter((t) => t.mp === 'shopee' && !t.taksir);
  const kom = {
    komisi: cair.reduce((s, t) => s + (t.komisi || 0), 0),
    layanan: cair.reduce((s, t) => s + (t.layanan || 0), 0),
    voucher: cair.reduce((s, t) => s + (t.voucher || 0), 0),
    total: cair.reduce((s, t) => s + t.potongan, 0),
  };
  kom.lainnya = kom.total - kom.komisi - kom.layanan - kom.voucher;
  const komponen = [['Komisi', kom.komisi], ['Biaya layanan', kom.layanan], ['Voucher ditanggung penjual', kom.voucher],
    [kom.lainnya >= 0 ? 'Lainnya (biaya proses, kampanye, affiliate, pajak, transaksi)' : 'Selisih: rincian melebihi total potongan', kom.lainnya]];

  const lihat = LIHAT[sp.lihat] ? sp.lihat : 'semua';
  const tersaring = daftar.filter(LIHAT[lihat][1]);
  const hal = Math.max(1, Number(sp.hal) || 1);
  const halaman = tersaring.slice((hal - 1) * PER_HALAMAN, hal * PER_HALAMAN);
  const jumlahHal = Math.max(1, Math.ceil(tersaring.length / PER_HALAMAN));

  const csv = tersaring.map((t) => ({
    order_sn: t.order_sn, mp: t.mp, toko: t.toko, tanggal: t.tgl, status: t.status, bayar: t.bayar,
    produk: t.barang.map((b) => b.nama).join(' | '), sku: t.barang.map((b) => b.sku).join(' | '),
    penjualan: Math.round(t.penjualan), potongan: Math.round(t.potongan), potongan_taksiran: t.taksir ? 'ya' : 'tidak',
    hpp: t.hppKosong ? '' : Math.round(t.hpp), laba: t.laba === null ? '' : Math.round(t.laba),
  }));

  return (
    <Shell judul="Transaksi" rute="/keuangan" judulDiHalaman>
      <div className="g-halaman">
        <KepalaHalaman atas={`${k.r.label} · satu baris per pesanan`} judul="Transaksi">
          <KendaliAnalitik path={PATH} sp={sp} k={k} toko={toko} />
        </KepalaHalaman>

        {!daftar.length ? (
          <Panel><p className="g-kosong">Belum ada pesanan dibayar di periode ini.</p></Panel>
        ) : (<>
          {taksir > 0 && (
            <p className="g-ket">{num(taksir)} pesanan belum punya rincian potongan: Shopee yang belum cair dan seluruh TikTok
              (TikTok hanya memberi potongan per periode). Potongannya memakai tarif terukur toko dan ditandai "taksiran".</p>
          )}

          <Panel judul="Tiap Rp100 penjualan lari ke mana" meta={<span className="num">penjualan {rp(penjualan)}</span>}>
            <div className="g-daftar">
              <BarisBatang nama="Potongan marketplace" nilai={`Rp${per100(potongan).toFixed(1)}`} persen={per100(potongan)} sub={rpRingkas(potongan)} />
              <BarisBatang nama="HPP" nilai={`Rp${per100(hpp).toFixed(1)}`} persen={per100(hpp)}
                           sub={tanpaHpp ? `${rpRingkas(hpp)} · ${num(tanpaHpp)} pesanan tanpa HPP` : rpRingkas(hpp)} />
              <BarisBatang nama="Iklan" nilai={`Rp${per100(iklan).toFixed(1)}`} persen={per100(iklan)} sub={rpRingkas(iklan)} />
              <BarisBatang nama="Sisa" nilai={`Rp${per100(sisa).toFixed(1)}`} persen={Math.max(per100(sisa), 0)} sub={rpRingkas(sisa)}
                           warna={sisa < 0 ? 'var(--neg)' : 'var(--pos)'} />
            </div>
            <Kesimpulan>
              Dari tiap Rp100 yang dibayar pembeli, Rp{per100(sisa).toFixed(0)} tersisa setelah potongan, HPP, dan iklan
              {tanpaHpp ? '; angka ini terlalu tinggi selama HPP belum lengkap' : ''}.
            </Kesimpulan>
          </Panel>

          <div className="g-kotak-grup" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(180px,1fr))' }}>
            <KotakAngka label="Transaksi" nilai={num(daftar.length)} sub={`${num(sah.length)} tidak batal`} />
            <KotakAngka label="Rata-rata potongan" nilai={pct(per100(potongan))} sub="dari penjualan" />
            <KotakAngka label="Margin kotor" nilai={penjualanHpp ? pct((labaKotor / penjualanHpp) * 100) : '—'} sub="pesanan ber-HPP, sebelum iklan" />
            <KotakAngka label="Porsi COD" nilai={pct(sah.length ? (sah.filter((t) => t.cod).length / sah.length) * 100 : 0)} />
            <KotakAngka label="Tanpa HPP" nilai={num(tanpaHpp)} pil={tanpaHpp ? 'Lengkapi' : null} nadaPil="sedang" />
            <KotakAngka label="Tanpa rincian potongan" nilai={num(taksir)} sub="memakai taksiran" />
            <KotakAngka label="Batal" nilai={num(daftar.length - sah.length)} sub={pct(((daftar.length - sah.length) / daftar.length) * 100)} />
            <KotakAngka label="Pesanan terbesar" nilai={terbesar ? rpRingkas(terbesar.penjualan) : '—'} sub={terbesar?.order_sn} />
          </div>

          <div className="g-baris-panel">
            <Panel className="g-lebar" judul="Sebaran margin per pesanan" meta={`${num(denganHpp.length)} pesanan ber-HPP`}>
              <div className="g-daftar">
                {sebaran.map((x) => (
                  <BarisBatang key={x.label} nama={x.label} nilai={num(x.n)} persen={(x.n / maksSebaran) * 100}
                               warna={x.label === 'Rugi' ? 'var(--neg)' : undefined} />
                ))}
              </div>
              <Kesimpulan>
                {sebaran[0].n ? `${num(sebaran[0].n)} pesanan rugi setelah potongan dan HPP; buka tampilan Rugi untuk melihatnya.`
                  : 'Tidak ada pesanan yang rugi setelah potongan dan HPP.'}
              </Kesimpulan>
            </Panel>
            <Panel className="g-sempit" judul="Komponen potongan" meta={`${num(cair.length)} pesanan Shopee cair`}>
              {kom.total ? (
                <div className="g-daftar">
                  {komponen.map(([n, v]) => (
                    <BarisBatang key={n} nama={n} nilai={rpRingkas(v)} persen={Math.max((v / kom.total) * 100, 0)} sub={pct((v / kom.total) * 100)}
                                 warna={v < 0 ? 'var(--neg)' : undefined} />
                  ))}
                </div>
              ) : <p className="g-kosong">Belum ada pesanan Shopee yang cair di periode ini, jadi belum ada rincian.</p>}
              <p className="g-ket">Total potongan = nilai barang − dana cair (angka asli). Escrow yang tersimpan hanya merinci komisi, biaya layanan,
                dan voucher penjual; sisanya ditampilkan sebagai selisih. Selisih negatif berarti sebagian voucher sudah ikut mengurangi harga barang.</p>
            </Panel>
          </div>

          <div className="g-baris-panel">
            <Panel className="g-lebar" judul="Potongan tidak konsisten" meta="SKU dan harga sama, potongan beda">
              {tak.length ? (
                <div className="table-wrap">
                  <table className="g-tabel" style={{ minWidth: 560 }}>
                    <thead><tr><th>SKU</th><th className="k">Harga</th><th className="k">Pesanan</th><th className="k">Potongan</th><th>Kemungkinan sebab</th></tr></thead>
                    <tbody>
                      {tak.map((g) => (
                        <tr key={g.sku + g.harga}>
                          <td title={g.nama}>{g.sku}</td>
                          <td className="k">{rpRingkas(g.harga)}</td>
                          <td className="k">{num(g.n)}</td>
                          <td className="k">{pct(g.rendah.persenPotongan)} – {pct(g.tinggi.persenPotongan)}</td>
                          <td className="g-sub">{g.sebab}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : <p className="g-kosong">Potongan pesanan Shopee yang sudah cair konsisten untuk SKU dan harga yang sama.</p>}
            </Panel>
            <Panel className="g-sempit" judul="Harga jual bervariasi" meta="SKU sama, harga beda">
              {bervariasi.length ? (
                <div className="g-daftar" style={{ gap: 10 }}>
                  {bervariasi.map((s) => (
                    <div key={s.sku}>
                      <div className="g-baris-nama" title={s.nama}>{s.sku}</div>
                      <div className="g-sub">{s.harga.slice(0, 4).map(([h, n]) => `${rpRingkas(h)} × ${num(n)}`).join(' · ')}
                        {s.harga.length > 4 ? ` · +${s.harga.length - 4} harga` : ''}</div>
                    </div>
                  ))}
                </div>
              ) : <p className="g-kosong">Setiap SKU terjual di satu harga saja.</p>}
            </Panel>
          </div>

          <Panel judul="Daftar transaksi" meta={`${num(tersaring.length)} pesanan`}>
            <div className="filter-vals" style={{ flexWrap: 'wrap', marginBottom: 10 }}>
              {Object.entries(LIHAT).map(([kode, [label, uji]]) => (
                <a key={kode} className="chip" aria-pressed={lihat === kode}
                   href={tautKendali(PATH, sp, { lihat: kode === 'semua' ? null : kode, hal: null })}>
                  {label} {kode !== 'semua' && <span className="t-mute">{num(daftar.filter(uji).length)}</span>}
                </a>
              ))}
            </div>
            <p className="g-ket">Selisih ongkir, penyesuaian, gagal kirim, barang hilang, dan komisi affiliate tidak tersimpan per pesanan, jadi belum ada saringannya.</p>
            {halaman.length ? (
              <div className="tx-daftar">
                {halaman.map((t) => <BarisTransaksi key={t.kunci} t={t} />)}
              </div>
            ) : <p className="g-kosong">Tidak ada pesanan untuk saringan "{LIHAT[lihat][0]}" di periode ini.</p>}
            {jumlahHal > 1 && (
              <div className="tx-hal">
                {hal > 1 && <a className="btn btn-sm" href={tautKendali(PATH, sp, { hal: hal - 1 })}>Sebelumnya</a>}
                <span className="g-sub">Halaman {hal} dari {jumlahHal}</span>
                {hal < jumlahHal && <a className="btn btn-sm" href={tautKendali(PATH, sp, { hal: hal + 1 })}>Berikutnya</a>}
              </div>
            )}
            <div style={{ marginTop: 10 }}>
              <UnduhCsv nama={`transaksi-${k.kode}`} baris={csv}
                        kolom={Object.keys(csv[0] || { order_sn: 1 }).map((x) => [x, x])} />
            </div>
          </Panel>
        </>)}
      </div>
    </Shell>
  );
}

/** Satu pesanan; rinciannya terbuka saat baris dipilih. */
function BarisTransaksi({ t }) {
  const status = t.batal ? 'Batal' : NAMA_STATUS[t.status] || t.status || '—';
  return (
    <details className="tx-baris">
      <summary>
        <span className="tx-kiri">
          <b className="mono">{t.order_sn}</b>
          <span className="g-sub">{t.mp === 'tiktok' ? 'TikTok' : 'Shopee'} · {t.toko} · {t.tgl}</span>
          <span className="g-sub tx-produk">{t.barang.map((b) => `${namaPendek(b.nama, 40)}${b.sku ? ` (${b.sku})` : ''}`).join(', ')}</span>
        </span>
        <span className="tx-angka">
          <span><small>Penjualan</small><b>{rpRingkas(t.penjualan)}</b></span>
          <span><small>Potongan{t.taksir ? ' (taksiran)' : ''}</small><b>{rpRingkas(t.potongan)} · {pct(t.persenPotongan)}</b></span>
          <span><small>HPP</small><b>{t.hppKosong ? 'kosong' : rpRingkas(t.hpp)}</b></span>
          <span><small>Laba</small><b style={t.laba < 0 ? { color: 'var(--neg)' } : undefined}>
            {t.laba === null ? '—' : `${rpRingkas(t.laba)} · ${pct(t.persenLaba)}`}</b></span>
          <span>
            <Pil nada={t.batal ? 'tinggi' : t.status === 'COMPLETED' ? 'aman' : 'info'}>{status}</Pil>
            {t.cod && <Pil nada="b-mute">COD</Pil>}
            {t.retur && <Pil nada="sedang">Retur</Pil>}
          </span>
        </span>
      </summary>
      <div className="tx-rinci">
        <div>
          <h4>Aliran uang</h4>
          <dl className="tx-dl">
            <dt>Dibayar pembeli (nilai barang)</dt><dd>{rp(t.penjualan)}</dd>
            {t.mp === 'shopee' && !t.taksir ? (<>
              <dt>Komisi</dt><dd>−{rp(t.komisi || 0)}</dd>
              <dt>Biaya layanan</dt><dd>−{rp(t.layanan || 0)}</dd>
              {(t.voucher || 0) > 0 && (<><dt>Voucher penjual</dt><dd>−{rp(t.voucher)}</dd></>)}
              <dt>Selisih ke total potongan</dt><dd>{rp(t.potongan - (t.komisi || 0) - (t.layanan || 0) - (t.voucher || 0))}</dd>
              <dt>Total potongan (nilai − dana cair)</dt><dd>−{rp(t.potongan)}</dd>
            </>) : (<><dt>Potongan (taksiran tarif toko)</dt><dd>−{rp(t.potongan)}</dd></>)}
            <dt>Masuk ke penjual</dt><dd>{rp(t.penjualan - t.potongan)}</dd>
            <dt>HPP</dt><dd>{t.hppKosong ? 'belum diisi' : `−${rp(t.hpp)}`}</dd>
            <dt><b>Laba</b></dt><dd><b>{t.laba === null ? '—' : rp(t.laba)}</b></dd>
          </dl>
        </div>
        <div>
          <h4>Riwayat</h4>
          <dl className="tx-dl">
            <dt>Dibuat</dt><dd>{t.dibuat ? jam(t.dibuat) : t.tgl}</dd>
            <dt>Dikirim</dt><dd>{t.dikirim ? jam(t.dikirim) : '—'}</dd>
            <dt>Dana cair</dt><dd>{t.cairAt ? jam(t.cairAt) : t.mp === 'tiktok' ? 'per periode (statement)' : t.sudahCair ? 'sudah, tanggal belum ditarik' : 'belum'}</dd>
            <dt>Status sekarang</dt><dd>{status}</dd>
          </dl>
          <div className="tx-tautan">
            <a className="btn btn-sm" href={`/pesanan?s=semua&cari=${encodeURIComponent(t.order_sn)}`}>Buka pesanan</a>
            {t.barang.filter((b) => b.msid).slice(0, 2).map((b) => (
              <a key={b.msid} className="btn btn-sm" href={`/master-sku/${b.msid}`}>Ubah HPP {b.sku}</a>
            ))}
            {t.hppKosong && <a className="btn btn-sm" href="/master-sku">Hubungkan SKU</a>}
          </div>
        </div>
      </div>
    </details>
  );
}
