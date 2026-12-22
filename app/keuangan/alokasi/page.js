import Shell from '../../Shell';
import AutoSegar from '../../AutoSegar';
import { Kpi, Kosong, Catatan } from '../../UI';
import { peranSekarang, bolehUang } from '@/lib/auth';
import { ensureSchema } from '@/lib/db';
import { rp, num, jam, tgl } from '@/lib/fmt';
import TarikSaldo from './Saldo';
import Rekening from './Rekening';
import { alokasiUang } from '@/lib/alokasi';

export const dynamic = 'force-dynamic';

const persen = (a, b) => (b ? Math.round((a / b) * 100) : 0);

function Bar({ nilai, total, warna }) {
  return (
    <div style={{ height: 8, background: 'var(--surface-sunken)', borderRadius: 99, overflow: 'hidden', minWidth: 120 }}>
      <div style={{ width: `${Math.min(persen(nilai, total), 100)}%`, height: '100%', background: warna, borderRadius: 99 }} />
    </div>
  );
}

export default async function Alokasi() {
  await ensureSchema();
  if (!bolehUang(await peranSekarang())) {
    return (
      <Shell judul="Alokasi Uang" rute="/keuangan">
        <Kosong judul="Halaman ini hanya untuk peran yang boleh melihat data keuangan." />
      </Shell>
    );
  }
  const a = await alokasiUang();
  const kelompok = [
    { label: 'Saldo rekening bank', nilai: Number(a.bank.total || 0), warna: '#2E7D5B' },
    { label: 'Saldo Penjual Shopee', nilai: Number(a.saldo.total || 0), warna: 'var(--pos)' },
    { label: 'Statement TikTok belum dibayar', nilai: a.tiktokSaldo.total, warna: '#111827' },
    { label: 'Persediaan gudang', nilai: a.totalPersediaan, warna: 'var(--brand)' },
    { label: 'Pesanan berjalan (dana belum dilepas)', nilai: a.totalMarketplace, warna: 'var(--gold)' },
  ];

  return (
    <Shell judul="Alokasi Uang" rute="/keuangan/alokasi" kanan={<AutoSegar detik={300} />}>
      <Catatan>
        Seluruh uang perusahaan saat ini dan di mana posisinya. <b>Saldo rekening bank</b> diketik tangan;
        <b> Saldo Penjual</b> dibaca langsung dari Shopee dan itulah uang yang sudah bisa ditarik.
        <b> Pesanan berjalan</b> menghitung pesanan {a.hari} hari terakhir yang dananya BELUM dilepas — termasuk yang
        sudah selesai tapi belum cair; begitu cair, uangnya pindah ke Saldo Penjual / statement TikTok, jadi tidak
        terhitung dua kali. Persediaan dinilai dengan <b>HPP terbaru</b> tiap Master SKU.
      </Catatan>
      {a.tanpaHpp > 0 && <Catatan><b>{num(a.tanpaHpp)} barang punya stok tapi belum punya HPP</b> — nilainya terhitung
        Rp 0. Isi HPP-nya di Master SKU.</Catatan>}

      <div className="kpi-row">
        <Kpi label="Total uang teralokasi" nilai={rp(a.total)} sub="bank + saldo marketplace + persediaan + pesanan berjalan" lead />
        {kelompok.map((k) => <Kpi key={k.label} label={k.label} nilai={rp(k.nilai)} sub={`${persen(k.nilai, a.total)}% dari total`} />)}
      </div>

      <div className="card" style={{ marginBottom: 'var(--s4)' }}>
        <div className="card-head"><h2>Komposisi</h2></div>
        <div className="card-body">
          <div style={{ display: 'flex', height: 18, borderRadius: 99, overflow: 'hidden', background: 'var(--surface-sunken)' }}>
            {kelompok.map((k) => k.nilai > 0 && (
              <div key={k.label} title={`${k.label}: ${rp(k.nilai)}`} style={{ width: `${persen(k.nilai, a.total)}%`, background: k.warna }} />
            ))}
          </div>
          <div className="form-row" style={{ marginTop: 'var(--s3)', gap: 'var(--s5)' }}>
            {kelompok.map((k) => (
              <span key={k.label} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
                <i style={{ width: 10, height: 10, borderRadius: 3, background: k.warna, display: 'inline-block' }} />{k.label}
              </span>
            ))}
          </div>
        </div>
      </div>

      <Rekening data={a.bank} />

      <div className="grid-2" style={{ marginBottom: 'var(--s4)' }}>
        <div className="card">
          <div className="card-head">
            <h2>Saldo Penjual Shopee</h2>
            <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span className="t-strong">{rp(a.saldo.total)}</span>
              <TarikSaldo />
            </span>
          </div>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Toko</th><th className="t-right">Saldo</th><th>Diperbarui</th></tr></thead>
              <tbody>
                {a.saldo.baris.map((t) => (
                  <tr key={t.shop_id}>
                    <td className="t-strong">{t.shop_name || t.shop_id}
                      {t.transaksi_at && <div className="st">transaksi terakhir {jam(t.transaksi_at)}</div>}</td>
                    <td className="t-num">{t.saldo == null ? <span className="t-mute">—</span> : rp(t.saldo)}</td>
                    <td className="t-mute">{t.diambil_at ? jam(t.diambil_at) : 'belum pernah'}
                      {t.galat && <div className="st" style={{ color: 'var(--warn)' }}>{t.galat}</div>}</td>
                  </tr>
                ))}
                {!a.saldo.baris.length && <tr><td colSpan={3} className="t-mute">Belum ada toko terhubung.</td></tr>}
              </tbody>
            </table>
          </div>
          <div className="card-body"><p className="t-mute" style={{ fontSize: 12.5, margin: 0 }}>
            Dibaca dari transaksi dompet terbaru tiap toko, diperbarui otomatis tiap 15 menit. Ini saldo di Shopee,
            bukan saldo rekening — penarikan ke bank tetap dilakukan di Seller Centre.
            {a.saldo.adaGalat && ' Toko bertanda kuning belum terbaca; coba tekan Perbarui saldo.'}
          </p></div>
        </div>

        <div className="card">
          <div className="card-head"><h2>Statement TikTok belum dibayar</h2>
            <span className="t-strong">{rp(a.tiktokSaldo.total)}</span></div>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Toko</th><th className="t-right">Statement</th><th className="t-right">Nilai</th></tr></thead>
              <tbody>
                {a.tiktokSaldo.baris.map((t) => (
                  <tr key={t.nama}>
                    <td className="t-strong">{t.nama}{t.terlama && <div className="st">terlama {tgl(t.terlama)}</div>}</td>
                    <td className="t-num">{num(t.n)}</td>
                    <td className="t-num">{rp(t.nilai)}</td>
                  </tr>
                ))}
                {!a.tiktokSaldo.baris.length && <tr><td colSpan={3} className="t-mute">
                  Semua statement TikTok {a.hari} hari terakhir sudah dibayar ke rekening.</td></tr>}
              </tbody>
            </table>
          </div>
          <div className="card-body"><p className="t-mute" style={{ fontSize: 12.5, margin: 0 }}>
            TikTok tidak menyediakan saldo dompet lewat API. Yang dihitung di sini statement yang sudah terbit tapi
            status pembayarannya belum <i>PAID/SETTLED</i> — uang yang sudah pasti, tinggal menunggu ditransfer.
          </p></div>
        </div>
      </div>

      <div className="grid-2">
        <div className="card">
          <div className="card-head"><h2>Persediaan gudang</h2><span className="t-strong">{rp(a.totalPersediaan)}</span></div>
          <div className="table-wrap">
            <table>
              <thead><tr><th>SKU</th><th className="t-right">Stok</th><th className="t-right">HPP</th><th></th>
                <th className="t-right">Nilai</th></tr></thead>
              <tbody>
                {a.persediaan.map((p) => (
                  <tr key={p.code}>
                    <td><div className="tt">{p.nama || p.code}</div><div className="st mono">{p.code}</div></td>
                    <td className="t-num">{num(p.stok)}</td>
                    <td className="t-num">{p.hpp == null ? <span className="t-mute">belum ada</span> : rp(p.hpp)}</td>
                    <td><Bar nilai={p.nilai} total={a.totalPersediaan} warna="var(--brand)" /></td>
                    <td className="t-num t-strong">{rp(p.nilai)}</td>
                  </tr>
                ))}
                {a.sisaPersediaan > 0 && (
                  <tr><td className="t-mute" colSpan={4}>
                    {num(a.barangBerstok - a.persediaan.length)} SKU lainnya</td>
                    <td className="t-num">{rp(a.sisaPersediaan)}</td></tr>
                )}
                {!a.persediaan.length && <tr><td colSpan={5} className="t-mute">Belum ada stok tercatat di Gudang.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>

        <div className="card">
          <div className="card-head"><h2>Pesanan berjalan</h2><span className="t-strong">{rp(a.totalMarketplace)}</span></div>
          <div className="table-wrap">
            <table>
              <tbody>
                {a.marketplace.map((m) => (
                  <tr key={m.kode}>
                    <td className="t-strong">{m.label}<div className="st">{num(m.n)} pesanan</div></td>
                    <td><Bar nilai={m.nilai} total={a.totalMarketplace} warna="var(--gold)" /></td>
                    <td className="t-num t-strong">{rp(m.nilai)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {a.perToko.length > 0 && (
            <div className="table-wrap" style={{ borderTop: '1px solid var(--line)' }}>
              <table>
                <thead><tr><th>Per toko</th><th className="t-right">Pesanan</th><th className="t-right">Nilai</th></tr></thead>
                <tbody>
                  {a.perToko.map((t) => (
                    <tr key={t.nama}><td>{t.nama}</td><td className="t-num">{num(t.n)}</td><td className="t-num">{rp(t.nilai)}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="card-body"><p className="t-mute" style={{ fontSize: 12.5, margin: 0 }}>
            Nilai = dana bersih dari rincian escrow Shopee kalau sudah ada; kalau belum, omzet dikurangi tarif
            potongan rata-rata toko itu (diukur dari pesanan yang sudah cair). TikTok selalu memakai taksiran tarif
            sampai pesanannya muncul di statement.
          </p></div>
        </div>
      </div>
    </Shell>
  );
}
