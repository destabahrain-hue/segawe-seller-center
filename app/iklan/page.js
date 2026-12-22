import Shell from '../Shell';
import AutoSegar from '../AutoSegar';
import { Kpi, Kosong, Catatan, Galat } from '../UI';
import RangePicker from '../RangePicker';
import Paginasi, { bacaPer } from '../Paginasi';
import TarikIklan from '../laporan-toko/Iklan';
import TarikJam from './TarikJam';
import { ensureSchema } from '@/lib/db';
import { rentang, sebelumnya } from '@/lib/rentang';
import { peranSekarang, bolehUang } from '@/lib/auth';
import {
  ringkasIklanRentang, tokoIklan, daftarCampaign, daftarProdukIklan, perJamIklan,
  statusDataIklan, SARING_CAMPAIGN, URUT_IKLAN,
} from '@/lib/iklan-laporan';
import { rp, num, jam, tgl } from '@/lib/fmt';

export const dynamic = 'force-dynamic';

/**
 * Halaman Iklan — performa iklan Shopee semua toko di satu tempat.
 *
 * BACA SAJA. Tidak ada tombol yang mengubah iklan di Shopee: tidak ada
 * jeda, nyalakan, ubah budget, atau ubah target ROAS. Tombol yang ada
 * hanya menarik ulang data.
 *
 * Empat tampilan dari empat tabel (lihat lib/iklan-laporan.js):
 *   ringkasan  angka resmi toko per hari + grafik + per toko
 *   campaign   tiap campaign: status, budget, biaya, omzet, ROAS
 *   produk     tiap produk yang diiklankan
 *   jam        biaya dan omzet per jam, dijumlah sepanjang periode
 *
 * Istilah di layar mengikuti Seller Centre ("Individual", "Otomatis"),
 * BUKAN istilah API ("manual", "gms") — tim membaca "manual" sebagai
 * bidding kata kunci, padahal isinya GMV Max per produk.
 *
 * Biaya ditampilkan TANPA PPN supaya cocok dengan halaman Iklan Shopee.
 */

const TAMPILAN = [
  ['ringkasan', 'Ringkasan'],
  ['campaign',  'Campaign'],
  ['produk',    'Per produk'],
  ['jam',       'Per jam'],
];

const JENIS = { individu: 'Individual', otomatis: 'Otomatis' };
const STATUS = {
  ongoing:   ['Berjalan', 'b-pos'],
  paused:    ['Dijeda', 'b-warn'],
  scheduled: ['Terjadwal', 'b-info'],
  ended:     ['Berakhir', 'b-mute'],
  closed:    ['Ditutup', 'b-mute'],
  deleted:   ['Dihapus', 'b-mute'],
};

const bagi = (a, b) => (Number(b) > 0 ? Number(a) / Number(b) : null);
const desimal = (x, d = 2) => (x === null || x === undefined || !Number.isFinite(Number(x)) ? '—'
  : Number(x).toLocaleString('id-ID', { minimumFractionDigits: d, maximumFractionDigits: d }));
const persen = (x) => (x === null ? '—' : desimal(x * 100, 2) + '%');
/** ROAS di bawah 1 berarti omzet iklan lebih kecil dari biayanya. */
const warnaRoas = (x) => (x === null || x === undefined ? undefined
  : Number(x) < 1 ? 'var(--neg)' : undefined);

/**
 * Grafik batang + garis pada SATU skala rupiah yang sama.
 * Batang = omzet iklan, garis = biaya. Skala bersama sengaja dipilih:
 * dua sumbu terpisah membuat biaya yang sepersepuluh omzet terlihat
 * setinggi omzetnya.
 */
function Grafik({ data, tinggi = 210 }) {
  if (!data.length) return null;
  const X0 = 62, X1 = 1130, Y0 = 18, Y1 = tinggi - 34;
  const mx = Math.max(...data.map((d) => Math.max(d.gmv, d.expense)), 1);
  const slot = (X1 - X0) / data.length;
  const bw = Math.min(slot * 0.55, 30);
  const y = (v) => Y1 - (v / mx) * (Y1 - Y0);
  const garis = data.map((d, i) => `${X0 + slot * i + slot / 2},${y(d.expense)}`).join(' ');
  const singkat = (v) => (v >= 1e6 ? (v / 1e6).toFixed(1).replace('.', ',') + ' jt'
    : v >= 1e3 ? Math.round(v / 1e3) + ' rb' : String(Math.round(v)));
  const langkah = Math.ceil(data.length / 12);
  return (
    <>
      <svg className="chart" viewBox={`0 0 1160 ${tinggi}`} role="img"
           aria-label="Grafik omzet iklan sebagai batang dan biaya iklan sebagai garis">
        {[0, 1, 2, 3].map((i) => {
          const yy = Y0 + ((Y1 - Y0) * i) / 3;
          return (
            <g key={i}>
              <line className="gridline" x1={X0} y1={yy} x2={X1} y2={yy} />
              <text className="axis-t" x={X0 - 8} y={yy + 4} textAnchor="end">{singkat((mx * (3 - i)) / 3)}</text>
            </g>
          );
        })}
        {data.map((d, i) => {
          const cx = X0 + slot * i + slot / 2;
          return (
            <rect key={i} className="bar-y" x={cx - bw / 2} y={y(d.gmv)} width={bw}
                  height={Math.max(Y1 - y(d.gmv), 0)} rx="2">
              <title>{d.label} — omzet {rp(d.gmv)}, biaya {rp(d.expense)}, ROAS {desimal(bagi(d.gmv, d.expense))}</title>
            </rect>
          );
        })}
        <polyline className="line-laba" points={garis} style={{ stroke: 'var(--neg)' }} />
        {data.map((d, i) => (
          (i % langkah === 0 || i === data.length - 1) && (
            <text key={'x' + i} className="axis-t" x={X0 + slot * i + slot / 2} y={Y1 + 18} textAnchor="middle">
              {d.label}
            </text>
          )
        ))}
      </svg>
      <div className="t-mute" style={{ fontSize: 11.5, display: 'flex', gap: 16, marginTop: 4 }}>
        <span><span style={{ display: 'inline-block', width: 10, height: 10, borderRadius: 2,
               background: 'var(--line-strong)', marginRight: 6 }} />Omzet iklan</span>
        <span><span style={{ display: 'inline-block', width: 14, height: 2, background: 'var(--neg)',
               marginRight: 6, verticalAlign: 'middle' }} />Biaya iklan</span>
        <span>Satu skala rupiah untuk keduanya.</span>
      </div>
    </>
  );
}

const hariLabel = (d) => new Date(d).toLocaleDateString('id-ID',
  { day: '2-digit', month: 'short', timeZone: 'Asia/Jakarta' });

function Produk({ nama, gambar, cadangan }) {
  return (
    <span style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
      {gambar
        ? <img src={gambar} alt="" width={36} height={36} loading="lazy"
               style={{ borderRadius: 6, objectFit: 'cover', flex: 'none', border: '1px solid var(--line)' }} />
        : <span style={{ width: 36, height: 36, borderRadius: 6, flex: 'none',
                         background: 'var(--surface-sunken)' }} />}
      <span style={{ minWidth: 0 }}>{nama || <span className="t-mute">{cadangan}</span>}</span>
    </span>
  );
}

const kanan = { textAlign: 'right' };

export default async function Iklan({ searchParams }) {
  const sp = searchParams || {};
  const lihat = TAMPILAN.some(([k]) => k === sp.v) ? sp.v : 'ringkasan';
  const kode = typeof sp.r === 'string' ? sp.r : '7h';
  const r = rentang(kode, typeof sp.dari === 'string' ? sp.dari : null,
                    typeof sp.sampai === 'string' ? sp.sampai : null);
  const toko = /^\d+$/.test(String(sp.toko ?? '')) ? String(sp.toko) : null;
  const cari = String(sp.cari ?? '').trim() || null;
  const saring = SARING_CAMPAIGN.some(([k]) => k === sp.s) ? sp.s : 'belanja';
  const urut = URUT_IKLAN.some(([k]) => k === sp.urut) ? sp.urut : 'biaya';
  const perHalaman = bacaPer(sp.per);
  const halaman = Math.max(Number(sp.hal) || 1, 1);

  const peran = await peranSekarang();
  const uang = bolehUang(peran);

  let ringkas = null, lalu = null, daftarToko = [], status = {}, isi = null, galat = null;
  try {
    await ensureSchema();
    if (uang) {
      const dasar = { dari: r.dari, sampai: r.sampai, toko };
      const sebelum = sebelumnya(r);
      [ringkas, lalu, daftarToko, status, isi] = await Promise.all([
        ringkasIklanRentang(dasar),
        ringkasIklanRentang({ dari: sebelum.dari, sampai: sebelum.sampai, toko }),
        tokoIklan(),
        statusDataIklan(),
        lihat === 'campaign' ? daftarCampaign({ ...dasar, saring, cari, urut, halaman, perHalaman })
          : lihat === 'produk' ? daftarProdukIklan({ ...dasar, cari, urut, halaman, perHalaman })
          : lihat === 'jam' ? perJamIklan(dasar)
          : null,
      ]);
      status = status || {};
    }
  } catch (e) {
    galat = { pesan: e.message, detail: [e.code && `kode: ${e.code}`, e.detail, e.hint,
              e.position && `posisi: ${e.position}`].filter(Boolean).join('\n') || null };
  }

  const qs = (ubah = {}) => {
    const v = { v: lihat === 'ringkasan' ? null : lihat, r: kode === '7h' ? null : kode,
                dari: kode === 'custom' ? sp.dari : null, sampai: kode === 'custom' ? sp.sampai : null,
                toko, cari, s: saring === 'belanja' ? null : saring, urut: urut === 'biaya' ? null : urut,
                per: perHalaman === 50 ? null : perHalaman, hal: halaman === 1 ? null : halaman, ...ubah };
    const u = new URLSearchParams();
    for (const [k, x] of Object.entries(v)) if (x) u.set(k, String(x));
    const s = u.toString();
    return '/iklan' + (s ? '?' + s : '');
  };
  const saringTetap = { v: lihat === 'ringkasan' ? null : lihat, r: kode === '7h' ? null : kode,
                        dari: kode === 'custom' ? sp.dari : null, sampai: kode === 'custom' ? sp.sampai : null,
                        toko, s: saring === 'belanja' ? null : saring, urut: urut === 'biaya' ? null : urut,
                        per: perHalaman === 50 ? null : perHalaman };

  const t = ringkas?.total || {};
  const l = lalu?.total || {};
  const roas = bagi(t.gmv, t.expense);
  const banding = (kini, dulu, satuan = rp) => (Number(dulu) > 0
    ? `periode sebelumnya ${satuan(dulu)}` : 'periode sebelumnya belum ada data');

  return (
    <Shell judul="Iklan" rute="/iklan" kanan={<AutoSegar detik={300} />}>
      {galat && <Galat judul="Halaman Iklan gagal dimuat" pesan={galat.pesan} detail={galat.detail} />}
      {!galat && !uang && (
        <Galat judul="Halaman ini berisi angka rupiah"
               pesan={`Akunmu berperan ${peran?.nama || 'tanpa peran'}, dan peran itu tidak diberi izin melihat angka rupiah.`}
               detail="Minta pemilik akun menyalakan izin angka rupiah di halaman Pengguna → Peran." />
      )}
      {!galat && uang && <>

      <div className="filter-bar">
        <div className="filter-row">
          <div className="filter-key">Tampilan</div>
          <div className="filter-vals">
            {TAMPILAN.map(([k, label]) => (
              <a key={k} className="chip" aria-pressed={lihat === k}
                 href={qs({ v: k === 'ringkasan' ? null : k, hal: null, cari: null, s: null, urut: null })}>{label}</a>
            ))}
          </div>
        </div>
        <div className="filter-row">
          <div className="filter-key">Periode</div>
          <RangePicker aktif={kode} awal={r.awal || ''} akhir={r.akhir || ''} />
        </div>
        {daftarToko.length > 1 && (
          <div className="filter-row">
            <div className="filter-key">Toko</div>
            <div className="filter-vals">
              <a className="chip" href={qs({ toko: null, hal: null })} aria-pressed={!toko}>Semua toko</a>
              {daftarToko.map((x) => (
                <a key={x.shop_id} className="chip" href={qs({ toko: x.shop_id, hal: null })}
                   aria-pressed={String(toko) === String(x.shop_id)}>{x.shop_name || `Toko ${x.shop_id}`}</a>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="kpi-row">
        <Kpi label="Biaya iklan" nilai={rp(t.expense)} lead sub={banding(t.expense, l.expense)} />
        <Kpi label="Omzet dari iklan" nilai={rp(t.gmv)} sub={banding(t.gmv, l.gmv)} />
        <Kpi label="ROAS" nilai={desimal(roas)} warna={warnaRoas(roas)}
             sub={bagi(l.gmv, l.expense) === null ? 'omzet iklan ÷ biaya iklan'
                  : `periode sebelumnya ${desimal(bagi(l.gmv, l.expense))}`} />
        <Kpi label="Pesanan dari iklan" nilai={num(t.pesanan)}
             sub={bagi(t.expense, t.pesanan) === null ? 'belum ada pesanan'
                  : `${rp(bagi(t.expense, t.pesanan))} per pesanan`} />
        <Kpi label="Tayangan" nilai={num(t.impression)} sub={banding(t.impression, l.impression, num)} />
        <Kpi label="Klik" nilai={num(t.clicks)}
             sub={bagi(t.expense, t.clicks) === null ? 'belum ada klik'
                  : `${rp(bagi(t.expense, t.clicks))} per klik`} />
        <Kpi label="CTR" nilai={persen(bagi(t.clicks, t.impression))} sub="klik ÷ tayangan" />
        <Kpi label="Konversi" nilai={persen(bagi(t.pesanan, t.clicks))} sub="pesanan ÷ klik" />
      </div>

      <p className="t-mute" style={{ fontSize: 12, margin: '0 0 var(--s4)' }}>
        {r.label}{toko ? '' : ' · semua toko Shopee'} · biaya tanpa PPN, seperti di halaman Iklan Shopee.
        {status.harian_sampai && <> Data harian sampai {tgl(status.harian_sampai)}.</>}
      </p>

      {t.tanpa_rincian > 0 && (
        <Catatan>
          <b>{num(t.tanpa_rincian)} hari-toko di periode ini belum punya tayangan, klik, dan pesanan.</b>{' '}
          Hari-hari itu ditarik sebelum rinciannya ikut disimpan, jadi Tayangan, Klik, CTR, dan Konversi
          di atas lebih kecil dari sebenarnya. Biaya dan omzetnya sudah benar. Tekan
          &quot;Tarik biaya iklan&quot; di bawah untuk melengkapinya.
        </Catatan>
      )}

      {/* ───────────── RINGKASAN ───────────── */}
      {lihat === 'ringkasan' && <>
        <div className="card" style={{ marginBottom: 'var(--s4)' }}>
          <div className="card-head"><h2>Omzet dan biaya iklan per hari</h2></div>
          <div className="card-body">
            {ringkas.perHari.length ? (
              <Grafik data={ringkas.perHari.map((d) => ({ label: hariLabel(d.day),
                gmv: Number(d.gmv) || 0, expense: Number(d.expense) || 0 }))} />
            ) : <Kosong judul="Belum ada data iklan di periode ini"
                        anak="Pilih periode lain, atau tarik biaya iklan lewat tombol di bawah." />}
          </div>
        </div>

        <div className="card" style={{ marginBottom: 'var(--s4)' }}>
          <div className="card-head"><h2>Per toko</h2>
            <span className="badge b-mute">{num(ringkas.perToko.length)}</span></div>
          {ringkas.perToko.length > 0 && (
            <div className="table-wrap"><table className="wide">
              <thead><tr>
                <th>Toko</th><th style={kanan}>Biaya</th><th style={kanan}>Omzet iklan</th>
                <th style={kanan}>ROAS</th><th style={kanan}>Pesanan</th><th style={kanan}>Tayangan</th>
                <th style={kanan}>Klik</th><th style={kanan}>CTR</th><th style={kanan}>Biaya/klik</th><th></th>
              </tr></thead>
              <tbody>
                {ringkas.perToko.map((x) => {
                  const ro = bagi(x.gmv, x.expense);
                  return (
                    <tr key={x.shop_id}>
                      <td>{x.shop_name || `Toko ${x.shop_id}`}</td>
                      <td className="num" style={kanan}>{rp(x.expense)}</td>
                      <td className="num" style={kanan}>{rp(x.gmv)}</td>
                      <td className="num" style={{ ...kanan, fontWeight: 700, color: warnaRoas(ro) }}>{desimal(ro)}</td>
                      <td className="num" style={kanan}>{num(x.pesanan)}</td>
                      <td className="num" style={kanan}>{num(x.impression)}</td>
                      <td className="num" style={kanan}>{num(x.clicks)}</td>
                      <td className="num" style={kanan}>{persen(bagi(x.clicks, x.impression))}</td>
                      <td className="num" style={kanan}>{bagi(x.expense, x.clicks) === null ? '—' : rp(bagi(x.expense, x.clicks))}</td>
                      <td style={kanan}>
                        <a className="btn btn-sm" href={qs({ v: 'campaign', toko: x.shop_id, hal: null })}>Campaign</a>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table></div>
          )}
        </div>

        <div className="card" style={{ marginBottom: 'var(--s4)' }}>
          <div className="card-head"><h2>Per hari</h2></div>
          {ringkas.perHari.length > 0 && (
            <div className="table-wrap"><table className="wide">
              <thead><tr>
                <th>Tanggal</th><th style={kanan}>Biaya</th><th style={kanan}>Omzet iklan</th>
                <th style={kanan}>ROAS</th><th style={kanan}>Pesanan</th><th style={kanan}>Tayangan</th>
                <th style={kanan}>Klik</th><th style={kanan}>CTR</th>
              </tr></thead>
              <tbody>
                {[...ringkas.perHari].reverse().map((x) => {
                  const ro = bagi(x.gmv, x.expense);
                  return (
                    <tr key={String(x.day)}>
                      <td>{tgl(x.day)}</td>
                      <td className="num" style={kanan}>{rp(x.expense)}</td>
                      <td className="num" style={kanan}>{rp(x.gmv)}</td>
                      <td className="num" style={{ ...kanan, fontWeight: 700, color: warnaRoas(ro) }}>{desimal(ro)}</td>
                      <td className="num" style={kanan}>{num(x.pesanan)}</td>
                      <td className="num" style={kanan}>{num(x.impression)}</td>
                      <td className="num" style={kanan}>{num(x.clicks)}</td>
                      <td className="num" style={kanan}>{persen(bagi(x.clicks, x.impression))}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table></div>
          )}
        </div>

        <TarikIklan baris={status.harian_sampai ? 1 : 0}
                    terawal={status.harian_dari ? tgl(status.harian_dari) : null} />
      </>}

      {/* ───────────── CAMPAIGN ───────────── */}
      {lihat === 'campaign' && <>
        <div className="filter-bar">
          <div className="filter-row">
            <div className="filter-key">Tampilkan</div>
            <div className="filter-vals">
              {SARING_CAMPAIGN.map(([k, label]) => (
                <a key={k} className="chip" aria-pressed={saring === k}
                   href={qs({ s: k === 'belanja' ? null : k, hal: null })}>
                  {label}<span className="n">{num(isi.hitung[k] ?? 0)}</span></a>
              ))}
            </div>
          </div>
          <div className="filter-row">
            <div className="filter-key">Urutkan</div>
            <div className="filter-vals">
              {URUT_IKLAN.map(([k, label]) => (
                <a key={k} className="chip" aria-pressed={urut === k}
                   href={qs({ urut: k === 'biaya' ? null : k, hal: null })}>{label}</a>
              ))}
            </div>
          </div>
        </div>

        {Number(t.expense) > 0 && (
          <p className="t-mute" style={{ fontSize: 12, margin: '0 0 var(--s3)' }}>
            Campaign di daftar ini menghabiskan {rp(isi.jumlah.expense)} dari {rp(t.expense)} biaya iklan
            toko di periode ini ({persen(bagi(isi.jumlah.expense, t.expense))}).
            {saring === 'belanja' && !cari && <> Selisihnya iklan yang tidak melekat ke campaign produk
              mana pun, atau campaign yang rinciannya belum ditarik.</>}
          </p>
        )}

        <div className="card">
          <div className="card-head"><h2>Campaign</h2>
            <span className="badge b-mute">{num(isi.total)}</span></div>
          <div className="card-body" style={{ paddingBottom: 0 }}>
            <Paginasi halaman={halaman} perHalaman={perHalaman} total={isi.total} qs={qs} aksi="/iklan"
                      cari={cari} saring={saringTetap} cariPlaceholder="Cari nama campaign atau produk" />
          </div>
          {!isi.baris.length ? (
            <div className="card-body">
              <Kosong judul={status.campaign ? 'Tidak ada campaign yang cocok' : 'Daftar campaign belum pernah ditarik'}
                      anak={status.campaign
                        ? <>Coba kelompok lain di atas{cari ? <>, atau <a href={qs({ cari: null, hal: null })}>hapus pencarian</a></> : null}.</>
                        : 'Daftar campaign ikut terisi saat rincian iklan per produk ditarik — sejam sekali oleh penjadwal, atau lewat tombol "Tarik biaya iklan" di tampilan Ringkasan.'} />
            </div>
          ) : (
            <div className="table-wrap"><table className="wide">
              <thead><tr>
                <th>Campaign</th><th>Toko</th><th>Status</th><th style={kanan}>Budget</th>
                <th style={kanan}>Biaya</th><th style={kanan}>Omzet iklan</th><th style={kanan}>ROAS</th>
                <th style={kanan}>Pesanan</th><th style={kanan}>Tayangan</th><th style={kanan}>Klik</th>
                <th style={kanan}>CTR</th>
              </tr></thead>
              <tbody>
                {isi.baris.map((c) => {
                  const [labelStatus, warna] = STATUS[c.status] || [c.status || '—', 'b-mute'];
                  return (
                    <tr key={`${c.shop_id}-${c.campaign_id}`}>
                      <td style={{ minWidth: 280, maxWidth: 380, whiteSpace: 'normal' }}>
                        <Produk nama={c.nama || c.produk} gambar={c.image_url}
                                cadangan={`Campaign ${c.campaign_id}`} />
                        <div className="t-mute" style={{ fontSize: 11, marginTop: 3, paddingLeft: 46 }}>
                          <span className="badge b-info" style={{ marginRight: 6 }}>{JENIS[c.jenis] || c.jenis}</span>
                          {c.nama && c.produk && c.nama !== c.produk ? c.produk : null}
                          {c.jenis === 'otomatis' ? 'Satu campaign berisi banyak produk — rinciannya di tampilan Per produk.' : null}
                        </div>
                      </td>
                      <td className="t-mute">{c.shop_name || `Toko ${c.shop_id}`}</td>
                      <td>{c.jenis === 'otomatis' && !c.status
                        ? <span className="t-mute" title="Shopee tidak menyediakan status iklan otomatis lewat API">—</span>
                        : <span className={'badge ' + warna}>{labelStatus}</span>}</td>
                      <td className="num" style={kanan}>
                        {c.budget === null ? '—' : Number(c.budget) > 0 ? rp(c.budget) : 'Tanpa batas'}</td>
                      <td className="num" style={kanan}>{rp(c.expense)}</td>
                      <td className="num" style={kanan}>{rp(c.gmv)}</td>
                      <td className="num" style={{ ...kanan, fontWeight: 700, color: warnaRoas(c.roas) }}>{desimal(c.roas)}</td>
                      <td className="num" style={kanan}>{num(c.pesanan)}</td>
                      <td className="num" style={kanan}>{num(c.impression)}</td>
                      <td className="num" style={kanan}>{num(c.clicks)}</td>
                      <td className="num" style={kanan}>{persen(bagi(c.clicks, c.impression))}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table></div>
          )}
          {isi.total > 0 && (
            <div className="card-body" style={{ paddingTop: 0 }}>
              <Paginasi halaman={halaman} perHalaman={perHalaman} total={isi.total} qs={qs} aksi="/iklan" bawah />
            </div>
          )}
        </div>
        {status.campaign_diperbarui && (
          <p className="t-mute" style={{ fontSize: 12, marginTop: 'var(--s3)' }}>
            Status dan budget campaign terakhir diperbarui {jam(status.campaign_diperbarui)}.
            Budget Rp 0 dari Shopee ditampilkan sebagai &quot;Tanpa batas&quot;.
          </p>
        )}
      </>}

      {/* ───────────── PER PRODUK ───────────── */}
      {lihat === 'produk' && <>
        <div className="filter-bar">
          <div className="filter-row">
            <div className="filter-key">Urutkan</div>
            <div className="filter-vals">
              {URUT_IKLAN.map(([k, label]) => (
                <a key={k} className="chip" aria-pressed={urut === k}
                   href={qs({ urut: k === 'biaya' ? null : k, hal: null })}>{label}</a>
              ))}
            </div>
          </div>
        </div>

        {isi.jumlah.tanpa_omzet > 0 && (
          <Catatan>
            <b>{num(isi.jumlah.tanpa_omzet)} produk menghabiskan {rp(isi.jumlah.biaya_tanpa_omzet)} tanpa
            satu pun omzet dari iklan</b> di periode ini. Urutkan &quot;ROAS terendah&quot; untuk melihatnya di atas.
          </Catatan>
        )}
        {Number(t.expense) > 0 && (
          <p className="t-mute" style={{ fontSize: 12, margin: '0 0 var(--s3)' }}>
            Produk di daftar ini menghabiskan {rp(isi.jumlah.expense)} dari {rp(t.expense)} biaya iklan toko
            ({persen(bagi(isi.jumlah.expense, t.expense))}).
            {!cari && <> Sisanya iklan yang tidak melekat ke produk mana pun.</>}
          </p>
        )}

        <div className="card">
          <div className="card-head"><h2>Produk yang diiklankan</h2>
            <span className="badge b-mute">{num(isi.total)}</span></div>
          <div className="card-body" style={{ paddingBottom: 0 }}>
            <Paginasi halaman={halaman} perHalaman={perHalaman} total={isi.total} qs={qs} aksi="/iklan"
                      cari={cari} saring={saringTetap} cariPlaceholder="Cari nama produk atau SKU" />
          </div>
          {!isi.baris.length ? (
            <div className="card-body">
              <Kosong judul="Tidak ada produk beriklan di periode ini"
                      anak={cari ? <>Coba <a href={qs({ cari: null, hal: null })}>hapus pencarian</a>.</>
                        : 'Pilih periode lain. Rincian per produk ditarik sejam sekali oleh penjadwal.'} />
            </div>
          ) : (
            <div className="table-wrap"><table className="wide">
              <thead><tr>
                <th>Produk</th><th>Toko</th><th>Jenis iklan</th>
                <th style={kanan}>Biaya</th><th style={kanan}>Omzet iklan</th><th style={kanan}>ROAS</th>
                <th style={kanan}>Pesanan</th><th style={kanan}>Tayangan</th><th style={kanan}>Klik</th>
                <th style={kanan}>CTR</th><th style={kanan}>Biaya/klik</th>
              </tr></thead>
              <tbody>
                {isi.baris.map((x) => {
                  const boros = Number(x.expense) > 0 && Number(x.gmv) === 0;
                  return (
                    <tr key={`${x.shop_id}-${x.item_id}`}>
                      <td style={{ minWidth: 280, maxWidth: 380, whiteSpace: 'normal' }}>
                        <Produk nama={x.produk} gambar={x.image_url}
                                cadangan={`Produk ${x.item_id} (belum ada di katalog)`} />
                        {x.item_sku && <div className="mono t-mute" style={{ paddingLeft: 46 }}>{x.item_sku}</div>}
                      </td>
                      <td className="t-mute">{x.shop_name || `Toko ${x.shop_id}`}</td>
                      <td style={{ whiteSpace: 'nowrap' }}>
                        {Number(x.biaya_individu) > 0 && <span className="badge b-info" style={{ marginRight: 4 }}>Individual</span>}
                        {Number(x.biaya_otomatis) > 0 && <span className="badge b-mute">Otomatis</span>}
                      </td>
                      <td className="num" style={kanan}>{rp(x.expense)}</td>
                      <td className="num" style={kanan}>{rp(x.gmv)}</td>
                      <td className="num" style={{ ...kanan, fontWeight: 700, color: boros ? 'var(--neg)' : warnaRoas(x.roas) }}>
                        {boros ? '0,00' : desimal(x.roas)}</td>
                      <td className="num" style={kanan}>{num(x.pesanan)}</td>
                      <td className="num" style={kanan}>{num(x.impression)}</td>
                      <td className="num" style={kanan}>{num(x.clicks)}</td>
                      <td className="num" style={kanan}>{persen(bagi(x.clicks, x.impression))}</td>
                      <td className="num" style={kanan}>{bagi(x.expense, x.clicks) === null ? '—' : rp(bagi(x.expense, x.clicks))}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table></div>
          )}
          {isi.total > 0 && (
            <div className="card-body" style={{ paddingTop: 0 }}>
              <Paginasi halaman={halaman} perHalaman={perHalaman} total={isi.total} qs={qs} aksi="/iklan" bawah />
            </div>
          )}
        </div>
      </>}

      {/* ───────────── PER JAM ───────────── */}
      {lihat === 'jam' && (() => {
        const adaData = isi.baris.some((b) => b.expense > 0 || b.impression > 0);
        const totalJam = isi.baris.reduce((a, b) => a + b.expense, 0);
        const selisih = Number(t.expense) - totalJam;
        return <>
          {adaData && Math.abs(selisih) > Math.max(Number(t.expense) * 0.02, 1000) && (
            <Catatan>
              <b>Data per jam baru mencakup {num(isi.cakupan.hari || 0)} hari</b> dan berjumlah {rp(totalJam)},
              sementara biaya iklan periode ini {rp(t.expense)}. Selisih {rp(Math.abs(selisih))} berasal dari
              hari yang data per jamnya belum ditarik — pakai tombol di bawah untuk melengkapinya.
            </Catatan>
          )}
          <div className="card" style={{ marginBottom: 'var(--s4)' }}>
            <div className="card-head"><h2>Omzet dan biaya iklan per jam</h2>
              <span className="t-mute" style={{ fontSize: 12 }}>dijumlah sepanjang periode · jam WIB</span></div>
            <div className="card-body">
              {adaData ? (
                <Grafik data={isi.baris.map((b) => ({ label: String(b.jam).padStart(2, '0'),
                  gmv: b.gmv, expense: b.expense }))} />
              ) : <Kosong judul="Belum ada data per jam di periode ini"
                          anak="Tarik lewat tombol di bawah. Setelah itu penjadwal memperbaruinya sendiri tiap 30 menit." />}
            </div>
          </div>

          {adaData && (
            <div className="card" style={{ marginBottom: 'var(--s4)' }}>
              <div className="card-head"><h2>Rincian per jam</h2></div>
              <div className="table-wrap"><table className="wide">
                <thead><tr>
                  <th>Jam</th><th style={kanan}>Biaya</th><th style={kanan}>Bagian biaya</th>
                  <th style={kanan}>Omzet iklan</th><th style={kanan}>ROAS</th><th style={kanan}>Pesanan</th>
                  <th style={kanan}>Tayangan</th><th style={kanan}>Klik</th><th style={kanan}>CTR</th>
                </tr></thead>
                <tbody>
                  {isi.baris.map((b) => {
                    const ro = bagi(b.gmv, b.expense);
                    const boros = b.expense > 0 && b.gmv === 0;
                    return (
                      <tr key={b.jam}>
                        <td className="mono">{String(b.jam).padStart(2, '0')}.00–{String(b.jam).padStart(2, '0')}.59</td>
                        <td className="num" style={kanan}>{rp(b.expense)}</td>
                        <td className="num t-mute" style={kanan}>{persen(bagi(b.expense, totalJam))}</td>
                        <td className="num" style={kanan}>{rp(b.gmv)}</td>
                        <td className="num" style={{ ...kanan, fontWeight: 700, color: boros ? 'var(--neg)' : warnaRoas(ro) }}>
                          {boros ? '0,00' : desimal(ro)}</td>
                        <td className="num" style={kanan}>{num(b.pesanan)}</td>
                        <td className="num" style={kanan}>{num(b.impression)}</td>
                        <td className="num" style={kanan}>{num(b.clicks)}</td>
                        <td className="num" style={kanan}>{persen(bagi(b.clicks, b.impression))}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table></div>
            </div>
          )}
          <TarikJam />
          {isi.cakupan.ditarik && (
            <p className="t-mute" style={{ fontSize: 12, marginTop: 'var(--s3)' }}>
              Data per jam terakhir ditarik {jam(isi.cakupan.ditarik)}.
            </p>
          )}
        </>;
      })()}
      </>}
    </Shell>
  );
}
