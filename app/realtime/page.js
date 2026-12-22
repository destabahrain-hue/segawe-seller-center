import Shell from '../Shell';
import AutoSegar from '../AutoSegar';
import { Kosong } from '../UI';
import { PilihToko, Segarkan, LayarPenuh } from './Kendali';
import { ensureSchema, q } from '@/lib/db';
import { perSku } from '@/lib/report';
import { ringkasanGabung } from '@/lib/gabung';
import { deretOmzetToko, keadaanKerja } from '@/lib/dashboard';
import { rentang } from '@/lib/rentang';
import { rp, rpRingkas, num, pct } from '@/lib/fmt';
import { peranSekarang, bolehUang } from '@/lib/auth';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const TZ = 'Asia/Jakarta';
const HARI = 864e5;
const WARNA_TOKO = ['var(--brand)', 'var(--teal)', 'var(--violet)', 'var(--pos)', 'var(--amber)',
                    'var(--rose)', 'var(--brand-muda)', 'var(--warn)'];
const warnaKe = (i) => WARNA_TOKO[i] || 'var(--ink-300)';
const jt = (n) => `${(n / 1e6).toLocaleString('id-ID', { maximumFractionDigits: n >= 1e8 ? 0 : 1 })} jt`;
const dua = (n) => String(n).padStart(2, '0');

/** Persen naik-turun; pembanding nol menghasilkan null supaya tampil "–", bukan tak hingga. */
const ubah = (a, b) => (b ? ((a - b) / b) * 100 : null);

function Delta({ nilai }) {
  if (nilai === null || nilai === undefined) return <span className="rt-delta kosong">–</span>;
  const naik = nilai >= 0;
  return <span className={'rt-delta ' + (naik ? 'naik' : 'turun')}>{naik ? '▲' : '▼'} {pct(Math.abs(nilai))}</span>;
}

function Gagal({ judul }) {
  return <div className="rt-gagal" role="alert">{judul} gagal dimuat. Blok lain tetap diperbarui; coba Segarkan.</div>;
}

const kunciDeret = (x) => `${x.platform}:${x.shopId}`;
const kunciRingkas = (t) => (t.platform === 'Shopee' ? `shopee:${t.shopId}` : `tiktok:${String(t.shopId).replace(/^tt-/, '')}`);

export default async function Realtime({ searchParams }) {
  await ensureSchema();
  const sp = searchParams || {};
  const mp = ['shopee', 'tiktok'].includes(sp.mp) ? sp.mp : null;
  const tren = sp.tren === 'pesanan' ? 'pesanan' : 'omzet';
  const per = sp.per === 'mp' ? 'mp' : 'toko';
  const urut = sp.urut === 'omzet' ? 'omzet' : 'pcs';
  const cari = String(sp.cari || '').trim().slice(0, 80);

  const kini = new Date();
  const r = rentang('hari-ini');
  const kemarinPenuh = { dari: new Date(r.dari.getTime() - HARI), sampai: r.dari };
  // Pembanding "jam yang sama": kemarin dari 00.00 sampai menit yang sama dengan sekarang.
  const kemarinPotong = { dari: kemarinPenuh.dari, sampai: new Date(kini.getTime() - HARI) };
  const r7 = rentang('7h');

  const peran = await peranSekarang();
  const uang = bolehUang(peran);

  const daftarToko = await q(`
    SELECT 'shopee' AS platform, shop_id::text AS shop_id, shop_name FROM shops
    UNION ALL SELECT 'tiktok', shop_id, shop_name FROM tiktok_shops`).catch(() => []);
  const semuaToko = daftarToko
    .filter((t) => !mp || t.platform === mp)
    .map((t) => ({ kunci: `${t.platform}:${t.shop_id}`, platform: t.platform, shopId: t.shop_id,
                   nama: `${t.shop_name || `Toko ${t.shop_id}`}${t.platform === 'tiktok' ? ' · TikTok' : ''}` }));
  const tokoSel = semuaToko.find((t) => t.kunci === sp.toko) || null;
  const namaToko = new Map(semuaToko.map((t) => [t.kunci, t.nama]));
  const cocok = (platform, shopId) => (!mp || platform === mp) && (!tokoSel || tokoSel.kunci === `${platform}:${shopId}`);

  // Daftar produk bersumber dari perSku, yang baru membaca pesanan Shopee.
  const produkAda = mp !== 'tiktok' && tokoSel?.platform !== 'tiktok';
  const shopIdProduk = tokoSel?.platform === 'shopee' ? tokoSel.shopId : null;

  const [hHari, hKmrPenuh, hKmrPotong, hTujuh, hRingkas, hProduk, hProdukKmr, hKerja] = await Promise.allSettled([
    deretOmzetToko({ ...r, satuan: 'hour', mp }),
    deretOmzetToko({ ...kemarinPenuh, satuan: 'hour', mp }),
    deretOmzetToko({ ...kemarinPotong, satuan: 'hour', mp }),
    deretOmzetToko({ dari: r7.dari, sampai: r7.sampai, satuan: 'day', mp }),
    uang ? ringkasanGabung(r) : Promise.resolve(null),
    produkAda ? perSku({ ...r, shopId: shopIdProduk, limit: 500 }) : Promise.resolve([]),
    produkAda ? perSku({ ...kemarinPotong, shopId: shopIdProduk, limit: 2000 }) : Promise.resolve([]),
    keadaanKerja({ ...r, mp }),
  ]);
  const ambil = (h) => (h.status === 'fulfilled' ? h.value : null);
  const saring = (rows) => (rows || []).filter((x) => cocok(x.platform, x.shopId));
  const hari = ambil(hHari) ? saring(hHari.value) : null;
  const kmrPenuh = saring(ambil(hKmrPenuh));
  const kmrPotong = ambil(hKmrPotong) ? saring(hKmrPotong.value) : null;
  const tujuh = ambil(hTujuh) ? saring(hTujuh.value) : null;
  const ringkas = ambil(hRingkas);
  const kerja = ambil(hKerja);

  const jumlah = (rows, k) => (rows || []).reduce((a, x) => a + (Number(x[k]) || 0), 0);
  const t = { omzet: jumlah(hari, 'omzet'), pesanan: jumlah(hari, 'pesanan'), unit: jumlah(hari, 'unit') };
  const l = { omzet: jumlah(kmrPotong, 'omzet'), pesanan: jumlah(kmrPotong, 'pesanan'), unit: jumlah(kmrPotong, 'unit') };

  // Laba dari baris toko ringkasanGabung, sumber yang sama dengan blok Laba di Dashboard.
  const labaToko = new Map();
  let laba = null;
  if (ringkas) {
    const baris = ringkas.toko.filter((x) => {
      const [p, id] = kunciRingkas(x).split(':');
      return cocok(p, id);
    });
    for (const x of baris) labaToko.set(kunciRingkas(x), x);
    const omzetLaba = jumlah(baris, 'omzet');
    laba = {
      laba: jumlah(baris, 'laba'),
      margin: omzetLaba ? (jumlah(baris, 'laba') / omzetLaba) * 100 : 0,
      menunggu: baris.reduce((a, x) => a + (x.perkiraan ?? x.belumCair ?? 0), 0),
    };
  }

  const jamKini = Number(new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', hourCycle: 'h23' }).format(kini));
  const pukul = new Intl.DateTimeFormat('id-ID', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }).format(kini);
  const detik = new Intl.DateTimeFormat('id-ID', { timeZone: TZ, second: '2-digit' }).format(kini);
  const tanggal = new Intl.DateTimeFormat('id-ID', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(kini);

  // Tren per jam: hari ini vs kemarin, plus kumulatif hari ini sampai jam sekarang.
  const perJam = (rows) => {
    const a = new Array(24).fill(0);
    for (const x of rows || []) if (x.ember >= 0 && x.ember < 24) a[x.ember] += Number(x[tren]) || 0;
    return a;
  };
  const jamHari = perJam(hari);
  const jamKmr = perJam(kmrPenuh);
  let s = 0;
  const kumulatif = jamHari.slice(0, jamKini + 1).map((v) => (s += v));
  const X0 = 52, X1 = 890, Y0 = 34, Y1 = 332;
  const slot = (X1 - X0) / 24;
  const bw = Math.min(slot * 0.34, 13);
  const mxBatang = Math.max(...jamHari, ...jamKmr, 1);
  const mxKum = Math.max(s, 1);
  const tinggiB = (v) => (v / mxBatang) * (Y1 - Y0);
  const yKum = (v) => Y1 - (v / mxKum) * (Y1 - Y0) * 0.92;
  const cx = (i) => X0 + slot * i + slot / 2;
  const fmtNilai = (v) => (tren === 'omzet' ? rp(v) : `${num(v)} pesanan`);
  const fmtSumbu = (v) => (tren === 'omzet' ? jt(v) : num(Math.round(v)));
  const titikKini = { x: cx(jamKini), y: yKum(s) };
  const labelPenanda = `${pukul} · ${tren === 'omzet' ? `Rp ${jt(s)}` : `${num(s)} pesanan`}`;
  const lebarLabel = labelPenanda.length * 7 + 22;
  const labelKiri = titikKini.x + 14 + lebarLabel > X1;

  // Peringkat toko atau marketplace.
  const perKunci = (rows) => {
    const m = new Map();
    for (const x of rows || []) m.set(kunciDeret(x), (m.get(kunciDeret(x)) || 0) + x.omzet);
    return m;
  };
  const omzetHari = perKunci(hari);
  const omzetKmr = perKunci(kmrPotong);
  let peringkat = [...omzetHari.entries()].filter(([, v]) => v > 0).map(([k, v]) => ({
    kunci: k, nama: namaToko.get(k) || k, omzet: v, kmr: omzetKmr.get(k) || 0, laba: labaToko.get(k) || null,
  }));
  if (per === 'mp') {
    peringkat = ['shopee', 'tiktok'].map((p) => {
      const bagian = peringkat.filter((x) => x.kunci.startsWith(`${p}:`));
      const lb = bagian.filter((x) => x.laba);
      const omzetLb = lb.reduce((a, x) => a + x.laba.omzet, 0);
      const labaLb = lb.reduce((a, x) => a + x.laba.laba, 0);
      return {
        kunci: p, nama: p === 'shopee' ? 'Shopee' : 'TikTok Shop',
        omzet: bagian.reduce((a, x) => a + x.omzet, 0),
        kmr: [...omzetKmr.entries()].filter(([k]) => k.startsWith(`${p}:`)).reduce((a, [, v]) => a + v, 0),
        laba: lb.length ? { laba: labaLb, margin: omzetLb ? (labaLb / omzetLb) * 100 : 0 } : null,
      };
    }).filter((x) => x.omzet > 0);
  }
  peringkat.sort((a, b) => b.omzet - a.omzet);
  const totalPeringkat = peringkat.reduce((a, x) => a + x.omzet, 0) || 1;

  // Produk terlaris.
  const produkKmr = new Map((ambil(hProdukKmr) || []).map((p) => [p.code, p]));
  const cariKecil = cari.toLowerCase();
  const produk = (ambil(hProduk) || [])
    .map((p) => ({ ...p, unit: Number(p.unit) || 0, omzet: Number(p.omzet) || 0 }))
    .filter((p) => !cariKecil || `${p.name} ${p.code}`.toLowerCase().includes(cariKecil))
    .sort((a, b) => (urut === 'omzet' ? b.omzet - a.omzet : b.unit - a.unit || b.omzet - a.omzet))
    .slice(0, 8);

  // 7 hari terakhir.
  const hari7 = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(r7.dari.getTime() + i * HARI);
    return {
      label: i === 6 ? 'Hari ini' : new Intl.DateTimeFormat('id-ID', { timeZone: TZ, day: 'numeric', month: 'short' }).format(d),
      omzet: (tujuh || []).filter((x) => x.ember === i).reduce((a, x) => a + x.omzet, 0),
    };
  });
  const mx7 = Math.max(...hari7.map((h) => h.omzet), 1);

  // Pengiriman: status yang sama dengan sub-menu Pesanan (keadaanKerja di Dashboard).
  const kirim = kerja ? kerja.perToko.filter((x) => cocok(x.platform, String(x.shop_id))) : null;
  const k = kirim && {
    masuk: jumlah(kirim, 'masuk'), baru: jumlah(kirim, 'baru'), jemput: jumlah(kirim, 'jemput'),
    dijemput: jumlah(kirim, 'dijemput'), lewat: jumlah(kirim, 'lewat'),
  };

  const qs = (ubahan) => {
    const p = new URLSearchParams();
    const dasar = { mp, toko: tokoSel?.kunci, tren, per, urut, cari };
    for (const [kk, v] of Object.entries({ ...dasar, ...ubahan })) if (v) p.set(kk, v);
    for (const [kk, v] of [['tren', 'omzet'], ['per', 'toko'], ['urut', 'pcs']]) if (p.get(kk) === v) p.delete(kk);
    const str = p.toString();
    return str ? `/realtime?${str}` : '/realtime';
  };
  const qsMp = mp ? `&mp=${mp}` : '';
  const jumlahToko = semuaToko.length;

  return (
    <Shell judul="Laporan Realtime" rute="/realtime" kanan={<AutoSegar detik={30} />}>
      <div className="rt-alat">
        <span className="rt-live"><i aria-hidden="true" />LIVE</span>
        <nav className="rt-seg" aria-label="Marketplace">
          {[[null, 'Semua'], ['shopee', 'Shopee'], ['tiktok', 'TikTok']].map(([v, lab]) => (
            <a key={lab} href={qs({ mp: v, toko: null })} aria-current={mp === v ? 'true' : undefined}>{lab}</a>
          ))}
        </nav>
        <PilihToko daftar={semuaToko} nilai={tokoSel?.kunci || ''} />
        <span className="rt-spasi" />
        <span className="rt-jam">
          <b className="num">{pukul}<small>.{dua(detik)}</small></b>
          <span>{tanggal} · {jumlahToko} toko</span>
        </span>
        <Segarkan />
        <LayarPenuh />
      </div>

      <div className={'rt-kpi' + (laba ? '' : ' tanpa-laba')}>
        <section className="rt-kartu rt-omzet" aria-label="Omzet hari ini">
          <div className="rt-k-atas"><span>Omzet hari ini</span><span className="rt-k-ket">tanpa pesanan batal</span></div>
          {hari ? (
            <>
              <div className="rt-k-nilai num"><small>Rp</small> {num(t.omzet)}</div>
              <div className="rt-k-bawah">
                kemarin jam yang sama {rp(l.omzet)} <Delta nilai={ubah(t.omzet, l.omzet)} />
              </div>
            </>
          ) : <Gagal judul="Omzet" />}
        </section>
        {laba && (
          <section className="rt-kartu rt-laba" aria-label="Laba berjalan">
            <div className="rt-k-atas"><span>Laba berjalan</span></div>
            <div className={'rt-k-nilai num ' + (laba.laba < 0 ? 'rugi' : 'laba')}>{rpRingkas(laba.laba)}</div>
            <div className="rt-k-bawah">margin {pct(laba.margin)}{laba.menunggu > 0 ? ' · perkiraan' : ''}</div>
          </section>
        )}
        {uang && !ringkas && hRingkas.status === 'rejected' && (
          <section className="rt-kartu"><Gagal judul="Laba berjalan" /></section>
        )}
        <section className="rt-kartu" aria-label="Jumlah pesanan">
          <div className="rt-k-atas"><span>Jumlah pesanan</span></div>
          <div className="rt-k-nilai num">{hari ? num(t.pesanan) : '–'}</div>
          <div className="rt-k-bawah">kemarin {num(l.pesanan)} <Delta nilai={ubah(t.pesanan, l.pesanan)} /></div>
        </section>
        <section className="rt-kartu" aria-label="Produk terjual">
          <div className="rt-k-atas"><span>Produk terjual</span></div>
          <div className="rt-k-nilai num">{hari ? num(t.unit) : '–'}</div>
          <div className="rt-k-bawah">kemarin {num(l.unit)} <Delta nilai={ubah(t.unit, l.unit)} /></div>
        </section>
      </div>

      <div className="rt-baris">
        <section className="card rt-blok">
          <div className="rt-kepala">
            <h2>Tren per jam</h2>
            <nav className="rt-seg" aria-label="Ukuran tren">
              <a href={qs({ tren: 'omzet' })} aria-current={tren === 'omzet' ? 'true' : undefined}>Omzet</a>
              <a href={qs({ tren: 'pesanan' })} aria-current={tren === 'pesanan' ? 'true' : undefined}>Pesanan</a>
            </nav>
            <span className="rt-spasi" />
            <span className="rt-leg"><i className="kum" />Kumulatif hari ini</span>
            <span className="rt-leg"><i className="hari" />Hari ini</span>
            <span className="rt-leg"><i className="kmr" />Kemarin</span>
          </div>
          {!hari ? <Gagal judul="Tren per jam" />
            : s === 0 && !jamKmr.some(Boolean)
              ? <Kosong judul="Belum ada penjualan hari ini" anak="Grafik terisi setelah pesanan pertama masuk dan disinkronkan." />
              : (
                <div className="rt-gulir">
                  <svg className="rt-tren" viewBox="0 0 900 360" role="img"
                       aria-label={`${tren === 'omzet' ? 'Omzet' : 'Pesanan'} per jam hari ini dibanding kemarin; total berjalan ${fmtNilai(s)}`}>
                    {[0, 1, 2, 3].map((i) => {
                      const y = Y0 + ((Y1 - Y0) * i) / 3;
                      return <g key={i}>
                        <line className="gridline" x1={X0} y1={y} x2={X1} y2={y} />
                        <text className="axis-t" x={X0 - 8} y={y + 4} textAnchor="end">{fmtSumbu((mxBatang * (3 - i)) / 3)}</text>
                      </g>;
                    })}
                    {jamHari.map((v, i) => (
                      <g key={i}>
                        <rect className="rt-b-kmr" x={cx(i) - bw - 1} y={Y1 - tinggiB(jamKmr[i])} width={bw} height={tinggiB(jamKmr[i])} rx="2">
                          <title>{`Kemarin ${dua(i)}.00 — ${fmtNilai(jamKmr[i])}`}</title></rect>
                        {i <= jamKini && (
                          <rect className="rt-b-hari" x={cx(i) + 1} y={Y1 - tinggiB(v)} width={bw} height={tinggiB(v)} rx="2">
                            <title>{`Hari ini ${dua(i)}.00 — ${fmtNilai(v)}`}</title></rect>
                        )}
                      </g>
                    ))}
                    <polygon className="rt-kum-isi"
                             points={[`${cx(0)},${Y1}`, ...kumulatif.map((v, i) => `${cx(i)},${yKum(v)}`), `${cx(jamKini)},${Y1}`].join(' ')} />
                    <polyline className="rt-kum" points={kumulatif.map((v, i) => `${cx(i)},${yKum(v)}`).join(' ')} />
                    <line className="rt-kini-garis" x1={titikKini.x} y1={titikKini.y} x2={titikKini.x} y2={Y1} />
                    <circle className="rt-kini-titik" cx={titikKini.x} cy={titikKini.y} r="5" />
                    <g transform={`translate(${labelKiri ? titikKini.x - 14 - lebarLabel : titikKini.x + 14},${Math.max(titikKini.y - 14, 4)})`}>
                      <rect className="rt-kini-label" width={lebarLabel} height="26" rx="13" />
                      <text className="rt-kini-teks" x={lebarLabel / 2} y="17" textAnchor="middle">{labelPenanda}</text>
                    </g>
                    {[0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22].map((i) => (
                      <text key={i} className="axis-t" x={cx(i)} y={Y1 + 20} textAnchor="middle">{dua(i)}.00</text>
                    ))}
                  </svg>
                </div>
              )}
        </section>

        <section className="card rt-blok rt-kanan">
          <div className="rt-kepala">
            <h2>Peringkat toko</h2>
            <span className="rt-spasi" />
            <nav className="rt-seg" aria-label="Peringkat menurut">
              <a href={qs({ per: 'toko' })} aria-current={per === 'toko' ? 'true' : undefined}>Toko</a>
              <a href={qs({ per: 'mp' })} aria-current={per === 'mp' ? 'true' : undefined}>Marketplace</a>
            </nav>
          </div>
          {!hari ? <Gagal judul="Peringkat toko" />
            : !peringkat.length ? <Kosong judul="Belum ada penjualan" anak="Peringkat muncul setelah pesanan pertama hari ini." />
            : (
              <>
                <div className="rt-porsi" role="img"
                     aria-label={`Porsi omzet: ${peringkat.map((x) => `${x.nama} ${pct((x.omzet / totalPeringkat) * 100)}`).join(', ')}`}>
                  {peringkat.map((x, i) => (
                    <i key={x.kunci} style={{ flexGrow: x.omzet, background: warnaKe(i) }} />
                  ))}
                </div>
                <div className="rt-porsi-ket">
                  <span>porsi omzet {peringkat.length} {per === 'mp' ? 'marketplace' : 'toko'}</span>
                  <span>vs kemarin jam yang sama</span>
                </div>
                <ol className="rt-rank">
                  {peringkat.map((x, i) => (
                    <li key={x.kunci}>
                      <span className="rt-no">{i + 1}</span>
                      <i className="rt-titik" style={{ background: warnaKe(i) }} aria-hidden="true" />
                      <span className="rt-r-nama">
                        <span className="rt-r-n">{x.nama}</span>
                        {x.laba && (
                          <span className={'rt-r-laba' + (x.laba.laba < 0 ? ' rugi' : '')}>
                            laba {rp(x.laba.laba)} · margin {pct(x.laba.margin)}
                          </span>
                        )}
                      </span>
                      <span className="rt-r-porsi">{pct((x.omzet / totalPeringkat) * 100)}</span>
                      <span className="rt-r-v num">{rpRingkas(x.omzet)}</span>
                      <Delta nilai={ubah(x.omzet, x.kmr)} />
                    </li>
                  ))}
                </ol>
              </>
            )}
        </section>
      </div>

      <div className="rt-baris">
        <section className="card rt-blok">
          <div className="rt-kepala">
            <h2>Produk terlaris hari ini <span className="rt-sumber">Shopee · per Master SKU</span></h2>
            <span className="rt-spasi" />
            {produkAda && (
              <>
                <form className="rt-cari" action="/realtime" role="search">
                  {Object.entries({ mp, toko: tokoSel?.kunci, tren: tren === 'pesanan' ? tren : null,
                                    per: per === 'mp' ? per : null, urut: urut === 'omzet' ? urut : null })
                    .filter(([, v]) => v).map(([kk, v]) => <input key={kk} type="hidden" name={kk} value={v} />)}
                  <label className="sr" htmlFor="rt-cari">Cari produk</label>
                  <input id="rt-cari" name="cari" type="search" defaultValue={cari} placeholder="Cari nama atau SKU" />
                </form>
                <nav className="rt-seg" aria-label="Urutkan produk">
                  <a href={qs({ urut: 'pcs' })} aria-current={urut === 'pcs' ? 'true' : undefined}>Pcs</a>
                  <a href={qs({ urut: 'omzet' })} aria-current={urut === 'omzet' ? 'true' : undefined}>Omzet</a>
                </nav>
              </>
            )}
          </div>
          {!produkAda ? (
            <Kosong judul="Produk TikTok belum tersedia di sini"
                    anak="Daftar ini baru membaca pesanan Shopee. Pilih Semua atau Shopee untuk melihat produk terlaris." />
          ) : hProduk.status === 'rejected' ? <Gagal judul="Produk terlaris" />
            : !produk.length ? (
              <Kosong judul={cari ? `Tidak ada produk yang cocok dengan "${cari}"` : 'Belum ada penjualan hari ini'}
                      anak={cari ? 'Coba kata lain atau kosongkan pencarian.' : 'Produk muncul setelah pesanan pertama hari ini.'} />
            ) : (
              <ol className="rt-produk">
                {produk.map((p, i) => {
                  const kmr = produkKmr.get(p.code);
                  const banding = urut === 'omzet' ? ubah(p.omzet, Number(kmr?.omzet) || 0) : ubah(p.unit, Number(kmr?.unit) || 0);
                  return (
                    <li key={p.code} className={i < 3 ? 'atas' : undefined}>
                      <span className={'rt-no' + (i < 3 ? ' atas' : '')}>{i + 1}</span>
                      {p.gambar
                        ? <img src={p.gambar} alt="" width={40} height={40} loading="lazy" className="rt-foto" />
                        : <span className="rt-foto thumb" aria-hidden="true">{String(p.code || '?').slice(0, 2).toUpperCase()}</span>}
                      <span className="rt-p-nama">
                        <span className="rt-p-n">{p.name}</span>
                        <span className="rt-p-sku">
                          <span className="mono">{p.code}</span>
                          {!p.tertaut && <span className="badge b-warn">belum tertaut</span>}
                        </span>
                      </span>
                      <span className="rt-p-angka">
                        <span><b className="num">{num(p.unit)}</b> pcs</span>
                        <span className="num">{rpRingkas(p.omzet)}</span>
                        <Delta nilai={banding} />
                      </span>
                    </li>
                  );
                })}
              </ol>
            )}
        </section>

        <div className="rt-kanan rt-tumpuk">
          <section className="card rt-blok">
            <div className="rt-kepala"><h2>7 hari terakhir</h2><span className="rt-spasi" /><span className="rt-sumber">omzet, juta rupiah</span></div>
            {!tujuh ? <Gagal judul="7 hari terakhir" />
              : !hari7.some((h) => h.omzet) ? <Kosong judul="Belum ada penjualan" anak="Belum ada omzet dalam 7 hari terakhir." />
              : (
                <ol className="rt-7">
                  {hari7.map((h, i) => (
                    <li key={i} className={i === 6 ? 'kini' : undefined} title={`${h.label}: ${rp(h.omzet)}`}>
                      <span className="rt-7-v num">{(h.omzet / 1e6).toLocaleString('id-ID', { maximumFractionDigits: 0 })}</span>
                      <span className="rt-7-trek"><i style={{ height: `${Math.max((h.omzet / mx7) * 100, h.omzet ? 3 : 0)}%` }} /></span>
                      <span className="rt-7-l">{h.label}</span>
                    </li>
                  ))}
                </ol>
              )}
          </section>

          <section className="card rt-blok">
            <div className="rt-kepala">
              <h2>Pengiriman</h2><span className="rt-spasi" />
              {k?.lewat > 0 && (
                <a className="badge b-neg" href={`/pesanan?s=semua&kadaluarsa=lewat${qsMp}`}>{num(k.lewat)} lewat batas kirim</a>
              )}
            </div>
            {!k ? <Gagal judul="Pengiriman" /> : (
              <div className="rt-kirim">
                <a href={`/pesanan?s=semua${qsMp}`}><b className="num">{num(k.masuk)}</b>Masuk hari ini</a>
                <a className="baru" href={`/pesanan?s=baru${qsMp}`}><b className="num">{num(k.baru)}</b>Belum diproses</a>
                <a className="jemput" href={`/pesanan?s=pickup${qsMp}`}><b className="num">{num(k.jemput)}</b>Siap dijemput</a>
                <a className="sudah" href={`/pesanan?s=semua${qsMp}`}><b className="num">{num(k.dijemput)}</b>Sudah dijemput</a>
              </div>
            )}
          </section>
        </div>
      </div>
    </Shell>
  );
}
