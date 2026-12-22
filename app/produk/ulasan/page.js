import Shell from '../../Shell';
import AutoSegar from '../../AutoSegar';
import { Kpi, Kosong, Catatan, Galat } from '../../UI';
import Paginasi, { bacaPer } from '../../Paginasi';
import TarikUlasan from './TarikUlasan';
import Balas from './Balas';
import AnalisaUlasan from './AnalisaUlasan';
import { ensureSchema, q, one } from '@/lib/db';
import { statusSapuan } from '@/lib/ulasan';
import { num, jam, tgl } from '@/lib/fmt';

export const dynamic = 'force-dynamic';

/**
 * Ulasan produk dari semua toko Shopee.
 *
 * Rutenya di bawah /produk supaya izin peran ikut otomatis — siapa pun
 * yang boleh membuka Produk boleh membuka Ulasan.
 *
 * Satu-satunya tindakan di halaman ini adalah MEMBALAS ulasan (Balas.js →
 * /api/ulasan/balas). Balasan tampil publik, hanya sekali per ulasan, dan
 * tidak bisa diubah — karena itu tombolnya dua langkah dan hanya muncul
 * pada ulasan yang belum berbalasan.
 *
 * Dua tampilan dari data yang sama:
 *   - Daftar ulasan  : satu kartu per ulasan, terbaru di atas.
 *   - Per produk     : satu baris per produk, yang paling banyak
 *                      bintang 1–3 di atas — di situlah keluhan berkumpul.
 */

const BINTANG = [
  ['semua',  'Semua'],
  ['rendah', 'Bintang 1–3'],
  ['5', '5★'], ['4', '4★'], ['3', '3★'], ['2', '2★'], ['1', '1★'],
];
const KONDISI_BINTANG = {
  semua: 'TRUE', rendah: 'u.rating <= 3',
  5: 'u.rating = 5', 4: 'u.rating = 4', 3: 'u.rating = 3', 2: 'u.rating = 2', 1: 'u.rating = 1',
};
/** Kunci chip dipakai sebagai nama kolom SQL — tidak boleh diawali angka. */
const kolomBintang = (k) => (/^\d$/.test(k) ? `b${k}` : k);

const BALASAN = [['semua', 'Semua'], ['belum', 'Belum dibalas'], ['sudah', 'Sudah dibalas']];
const KONDISI_BALASAN = { semua: 'TRUE', belum: 'u.balasan IS NULL', sudah: 'u.balasan IS NOT NULL' };

const ISI = [['semua', 'Semua'], ['teks', 'Ada komentar'], ['foto', 'Ada foto']];
const KONDISI_ISI = { semua: 'TRUE', teks: 'u.komentar IS NOT NULL',
                      foto: 'jsonb_array_length(u.gambar) > 0' };

const WAKTU = [['semua', 'Semua waktu'], ['7', '7 hari'], ['30', '30 hari'], ['90', '90 hari']];

const URUT = [
  ['rendah', 'Terbanyak bintang 1–3', 'rendah DESC, n DESC'],
  ['rata',   'Rata-rata terendah',    'rata ASC NULLS LAST, n DESC'],
  ['jumlah', 'Terbanyak ulasan',      'n DESC'],
  ['baru',   'Ulasan terbaru',        'terakhir DESC NULLS LAST'],
];

const DARI = `FROM ulasan u
              LEFT JOIN products p ON p.shop_id = u.shop_id AND p.item_id = u.item_id`;

function Bintang({ n }) {
  const k = Math.max(0, Math.min(5, Number(n) || 0));
  return (
    <span aria-label={`${k} dari 5 bintang`} title={`${k} dari 5 bintang`}
          style={{ letterSpacing: 1, fontSize: 14, whiteSpace: 'nowrap',
                   color: k <= 2 ? 'var(--neg)' : k === 3 ? 'var(--warn)' : 'var(--pos)' }}>
      {'★'.repeat(k)}<span style={{ color: 'var(--line)' }}>{'★'.repeat(5 - k)}</span>
    </span>
  );
}

const satuDesimal = (x) => (x === null || x === undefined ? '—'
  : Number(x).toLocaleString('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 1 }));

export default async function Ulasan({ searchParams }) {
  const sp = searchParams || {};
  const lihat = sp.v === 'produk' ? 'produk' : 'daftar';
  const bintang = KONDISI_BINTANG[sp.b] ? String(sp.b) : 'semua';
  const balasan = KONDISI_BALASAN[sp.r] ? sp.r : 'semua';
  const isi = KONDISI_ISI[sp.isi] ? sp.isi : 'semua';
  const waktu = WAKTU.some(([k]) => k === sp.w) ? sp.w : 'semua';
  const urut = URUT.some(([k]) => k === sp.urut) ? sp.urut : 'rendah';
  const toko = /^\d+$/.test(String(sp.toko ?? '')) ? String(sp.toko) : null;
  const item = /^\d+$/.test(String(sp.item ?? '')) ? String(sp.item) : null;
  // String(): parameter yang dikirim dua kali tiba sebagai larik, dan .trim() pada larik melempar galat.
  const cari = String(sp.cari ?? '').trim() || null;
  const perHalaman = bacaPer(sp.per);
  const halaman = Math.max(Number(sp.hal) || 1, 1);

  // Syarat SELAIN bintang dikumpulkan terpisah: angka di chip bintang
  // harus mengikuti toko/waktu/pencarian yang sedang dipilih, tapi tidak
  // boleh ikut tersaring oleh pilihan bintang itu sendiri.
  const p = [];
  const lain = [KONDISI_BALASAN[balasan], KONDISI_ISI[isi]];
  if (toko) { p.push(Number(toko)); lain.push(`u.shop_id = $${p.length}`); }
  if (item) { p.push(Number(item)); lain.push(`u.item_id = $${p.length}`); }
  if (waktu !== 'semua') {
    p.push(Number(waktu)); lain.push(`u.dibuat > now() - make_interval(days => $${p.length})`);
  }
  if (cari) {
    p.push(`%${cari}%`);
    lain.push(`(u.komentar ILIKE $${p.length} OR p.name ILIKE $${p.length}
                OR u.order_sn ILIKE $${p.length})`);
  }
  const wLain = lain.join(' AND ');
  const wPenuh = `${wLain} AND ${KONDISI_BINTANG[bintang]}`;
  const geser = `LIMIT ${perHalaman} OFFSET ${(halaman - 1) * perHalaman}`;

  const pToko = toko ? [Number(toko)] : [];
  const wToko = toko ? 'WHERE u.shop_id = $1' : '';

  let baris = [], total = 0, h = {}, tokoList = [], kpi = {}, sapuan = {}, produkDipilih = null;
  let galat = null;
  try {
    await ensureSchema();
    const kueriBaris = lihat === 'produk'
      ? q(`SELECT u.shop_id, u.item_id, s.shop_name, p.name AS produk, p.image_url,
                  COUNT(*)::int AS n, AVG(u.rating) AS rata,
                  COUNT(*) FILTER (WHERE u.rating <= 3)::int AS rendah,
                  COUNT(*) FILTER (WHERE u.rating <= 3 AND u.balasan IS NULL)::int AS rendah_belum,
                  ${[5, 4, 3, 2, 1].map((n) =>
                    `COUNT(*) FILTER (WHERE u.rating = ${n})::int AS b${n}`).join(', ')},
                  MAX(u.dibuat) AS terakhir,
                  bool_or(sp.terpotong) AS terpotong
             ${DARI}
             LEFT JOIN shops s ON s.shop_id = u.shop_id
             LEFT JOIN ulasan_sapuan sp ON sp.shop_id = u.shop_id AND sp.item_id = u.item_id
            WHERE ${wLain}
            GROUP BY u.shop_id, u.item_id, s.shop_name, p.name, p.image_url
            ORDER BY ${URUT.find(([k]) => k === urut)[2]}, u.item_id
            ${geser}`, p)
      : q(`SELECT u.*, s.shop_name, p.name AS produk, p.image_url,
                  (SELECT string_agg(m.model_name, ', ' ORDER BY m.model_name)
                     FROM product_models m
                    WHERE m.product_id = p.id
                      AND m.model_id::text IN (SELECT jsonb_array_elements_text(u.model_ids))) AS varian
             ${DARI}
             LEFT JOIN shops s ON s.shop_id = u.shop_id
            WHERE ${wPenuh}
            ORDER BY u.dibuat DESC NULLS LAST, u.comment_id DESC
            ${geser}`, p);
    const kueriTotal = lihat === 'produk'
      ? one(`SELECT COUNT(*)::int AS n FROM (
               SELECT 1 ${DARI} WHERE ${wLain} GROUP BY u.shop_id, u.item_id) x`, p)
      : one(`SELECT COUNT(*)::int AS n ${DARI} WHERE ${wPenuh}`, p);

    let nTotal;
    [baris, nTotal, h, tokoList, kpi, sapuan, produkDipilih] = await Promise.all([
      kueriBaris, kueriTotal,
      one(`SELECT ${BINTANG.map(([k]) =>
             `COUNT(*) FILTER (WHERE ${KONDISI_BINTANG[k]})::int AS ${kolomBintang(k)}`).join(', ')}
             ${DARI} WHERE ${wLain}`, p),
      q(`SELECT s.shop_id, s.shop_name, COUNT(u.*)::int AS n
           FROM shops s JOIN ulasan u ON u.shop_id = s.shop_id
          GROUP BY 1, 2 ORDER BY 3 DESC`),
      one(`SELECT COUNT(*)::int AS n, AVG(u.rating) AS rata,
                  COUNT(*) FILTER (WHERE u.dibuat > now() - interval '30 days')::int AS n30,
                  COUNT(*) FILTER (WHERE u.rating <= 3
                                     AND u.dibuat > now() - interval '30 days')::int AS rendah30,
                  COUNT(*) FILTER (WHERE u.rating <= 3 AND u.balasan IS NULL)::int AS rendah_belum
             FROM ulasan u ${wToko}`, pToko),
      statusSapuan(),
      item ? one(`SELECT p.name, p.image_url, s.shop_name
                    FROM products p LEFT JOIN shops s ON s.shop_id = p.shop_id
                   WHERE p.item_id = $1 ${toko ? 'AND p.shop_id = $2' : ''} LIMIT 1`,
                 toko ? [Number(item), Number(toko)] : [Number(item)]) : null,
    ]);
    total = nTotal?.n || 0;
    h = h || {}; kpi = kpi || {};
  } catch (e) {
    galat = { pesan: e.message, detail: [e.code && `kode: ${e.code}`, e.detail, e.hint,
              e.position && `posisi: ${e.position}`].filter(Boolean).join('\n') || null };
  }

  const qs = (ubah = {}) => {
    const v = { v: lihat === 'daftar' ? null : lihat,
                b: bintang === 'semua' ? null : bintang,
                r: balasan === 'semua' ? null : balasan,
                isi: isi === 'semua' ? null : isi,
                w: waktu === 'semua' ? null : waktu,
                urut: urut === 'rendah' ? null : urut,
                toko, item, cari,
                per: perHalaman === 50 ? null : perHalaman,
                hal: halaman === 1 ? null : halaman, ...ubah };
    const u = new URLSearchParams();
    for (const [k, x] of Object.entries(v)) if (x) u.set(k, String(x));
    const s = u.toString();
    return '/produk/ulasan' + (s ? '?' + s : '');
  };

  const adaData = (kpi.n || 0) > 0;
  const persenRendah = kpi.n30 ? Math.round((kpi.rendah30 / kpi.n30) * 100) : 0;

  return (
    <Shell judul="Ulasan Produk" rute="/produk"
           kanan={<><a className="btn btn-sm" href="/produk">Kembali ke Produk</a>
                   <AutoSegar detik={300} /></>}>
      {galat && <Galat judul="Halaman Ulasan gagal dimuat" pesan={galat.pesan} detail={galat.detail} />}
      {!galat && <>

      <div className="kpi-row">
        <Kpi label="Ulasan tersimpan" nilai={num(kpi.n || 0)}
             sub={toko ? 'toko yang dipilih' : 'semua toko Shopee'} />
        <Kpi label="Rata-rata bintang" nilai={satuDesimal(kpi.rata)} sub="dari seluruh ulasan tersimpan" />
        <Kpi label="Bintang 1–3, 30 hari" nilai={num(kpi.rendah30 || 0)}
             warna={kpi.rendah30 ? 'var(--warn)' : undefined}
             sub={kpi.n30 ? `${persenRendah}% dari ${num(kpi.n30)} ulasan 30 hari` : 'belum ada ulasan 30 hari'} />
        <Kpi label="Bintang 1–3 belum dibalas" nilai={num(kpi.rendah_belum || 0)}
             warna={kpi.rendah_belum ? 'var(--neg)' : undefined}
             sub="keluhan yang belum dijawab" />
      </div>

      <div className="card" style={{ marginBottom: 'var(--s4)' }}>
        <div className="card-body">
          <TarikUlasan />
          <p className="t-mute" style={{ fontSize: 12.5, marginTop: 8, marginBottom: 0 }}>
            {sapuan.terakhir
              ? <>Sapuan toko terakhir {jam(sapuan.terakhir)}. </>
              : <>Belum pernah ditarik. </>}
            Penjadwal menarik sendiri tiap 15 menit; tombol ini untuk mempercepat.
            {sapuan.toko_belum > 0 && <> {num(sapuan.toko_belum)} dari {num(sapuan.toko)} toko belum pernah disapu.</>}
            {sapuan.toko_galat > 0 && (
              <span style={{ color: 'var(--neg)' }}> {num(sapuan.toko_galat)} toko gagal ditarik —
                rinciannya di <a href="/api/diagnosa-ulasan">/api/diagnosa-ulasan</a>.</span>
            )}
          </p>
        </div>
      </div>

      {halaman === 1 && !item && <AnalisaUlasan toko={toko} />}

      <div className="filter-vals" style={{ flexWrap: 'wrap', marginBottom: 'var(--s3)' }} aria-label="Tab cepat">
        {[['Perlu tindakan', { b: 'rendah', r: 'belum', isi: null }], ['Belum dibalas', { b: null, r: 'belum', isi: null }],
          ['Ada tulisan', { b: null, r: null, isi: 'teks' }], ['Bintang 1–3', { b: 'rendah', r: null, isi: null }],
          ['Ada foto', { b: null, r: null, isi: 'foto' }]].map(([label, ubah]) => (
          <a key={label} className="chip" href={qs({ v: null, hal: null, ...ubah })}
             aria-pressed={lihat === 'daftar' && bintang === (ubah.b || 'semua') && balasan === (ubah.r || 'semua') && isi === (ubah.isi || 'semua')}>
            {label}</a>
        ))}
      </div>

      {/* Batas Shopee ditampilkan terang-terangan: "sudah ditarik" tidak
          sama dengan "sudah lengkap". */}
      {sapuan.toko_terpotong > 0 && (
        <Catatan>
          <b>Shopee memotong hasil per sapuan (500–1.000 ulasan).</b>{' '}
          {num(sapuan.toko_terpotong)} toko ulasannya melebihi batas itu, jadi produknya disapu
          satu per satu: {num((sapuan.produk_antre || 0) - (sapuan.produk_belum || 0))} dari{' '}
          {num(sapuan.produk_antre || 0)} produk sudah disapu.
          {sapuan.produk_terpotong > 0 && <> {num(sapuan.produk_terpotong)} produk ulasannya sendiri
            masih melebihi batas — untuk produk itu hanya sebagian ulasan yang bisa ditarik lewat API.</>}
          {sapuan.toko_lama_dulu > 0 && <> Di {num(sapuan.toko_lama_dulu)} toko Shopee memulangkan
            ulasan terlama lebih dulu, jadi ulasan terbaru toko itu datang lewat sapuan per produk
            (diulang tiap hari).</>}
        </Catatan>
      )}

      <div className="filter-bar">
        <div className="filter-row">
          <div className="filter-key">Tampilan</div>
          <div className="filter-vals">
            <a className="chip" href={qs({ v: null, hal: null })} aria-pressed={lihat === 'daftar'}>
              Daftar ulasan</a>
            <a className="chip" href={qs({ v: 'produk', hal: null, item: null })}
               aria-pressed={lihat === 'produk'}>Per produk</a>
          </div>
        </div>
        {lihat === 'daftar' ? (
          <div className="filter-row">
            <div className="filter-key">Bintang</div>
            <div className="filter-vals">
              {BINTANG.map(([k, label]) => (
                <a key={k} className="chip" href={qs({ b: k === 'semua' ? null : k, hal: null })}
                   aria-pressed={bintang === k}>
                  {label}<span className="n">{num(h[kolomBintang(k)] ?? 0)}</span>
                </a>
              ))}
            </div>
          </div>
        ) : (
          <div className="filter-row">
            <div className="filter-key">Urutkan</div>
            <div className="filter-vals">
              {URUT.map(([k, label]) => (
                <a key={k} className="chip" href={qs({ urut: k === 'rendah' ? null : k, hal: null })}
                   aria-pressed={urut === k}>{label}</a>
              ))}
            </div>
          </div>
        )}
        <div className="filter-row">
          <div className="filter-key">Balasan</div>
          <div className="filter-vals">
            {BALASAN.map(([k, label]) => (
              <a key={k} className="chip" href={qs({ r: k === 'semua' ? null : k, hal: null })}
                 aria-pressed={balasan === k}>{label}</a>
            ))}
          </div>
        </div>
        <div className="filter-row">
          <div className="filter-key">Isi</div>
          <div className="filter-vals">
            {ISI.map(([k, label]) => (
              <a key={k} className="chip" href={qs({ isi: k === 'semua' ? null : k, hal: null })}
                 aria-pressed={isi === k}>{label}</a>
            ))}
          </div>
        </div>
        <div className="filter-row">
          <div className="filter-key">Waktu</div>
          <div className="filter-vals">
            {WAKTU.map(([k, label]) => (
              <a key={k} className="chip" href={qs({ w: k === 'semua' ? null : k, hal: null })}
                 aria-pressed={waktu === k}>{label}</a>
            ))}
          </div>
        </div>
        {tokoList.length > 1 && (
          <div className="filter-row">
            <div className="filter-key">Toko</div>
            <div className="filter-vals">
              <a className="chip" href={qs({ toko: null, item: null, hal: null })} aria-pressed={!toko}>Semua</a>
              {tokoList.map((t) => (
                <a key={t.shop_id} className="chip" href={qs({ toko: t.shop_id, item: null, hal: null })}
                   aria-pressed={String(toko) === String(t.shop_id)}>
                  {t.shop_name || `Toko ${t.shop_id}`}<span className="n">{num(t.n)}</span>
                </a>
              ))}
            </div>
          </div>
        )}
        {item && (
          <div className="filter-row">
            <div className="filter-key">Produk</div>
            <div className="filter-vals" style={{ alignItems: 'center' }}>
              <span className="chip" aria-pressed="true" style={{ maxWidth: '100%', height: 'auto',
                    whiteSpace: 'normal', padding: '5px 10px' }}>
                {produkDipilih?.name || `Produk ${item}`}
              </span>
              <a className="btn btn-sm" href={qs({ item: null, hal: null })}>Lepas saringan produk</a>
            </div>
          </div>
        )}
      </div>

      <div className="card">
        <div className="card-head">
          <h2>{lihat === 'produk' ? 'Ulasan per produk'
                : BINTANG.find(([k]) => k === bintang)?.[1] === 'Semua' ? 'Semua ulasan'
                : `Ulasan ${BINTANG.find(([k]) => k === bintang)?.[1]}`}</h2>
          <span className="badge b-mute">{num(total)}{lihat === 'produk' ? ' produk' : ''}</span>
        </div>

        <div className="card-body" style={{ paddingBottom: 0 }}>
          <Paginasi halaman={halaman} perHalaman={perHalaman} total={total} qs={qs}
                    aksi="/produk/ulasan" cari={cari}
                    saring={{ v: lihat === 'daftar' ? null : lihat, b: bintang === 'semua' ? null : bintang,
                              r: balasan === 'semua' ? null : balasan, isi: isi === 'semua' ? null : isi,
                              w: waktu === 'semua' ? null : waktu, urut: urut === 'rendah' ? null : urut,
                              toko, item, per: perHalaman === 50 ? null : perHalaman }}
                    cariPlaceholder="Cari isi ulasan, nama produk, atau no. pesanan" />
        </div>

        {!baris.length ? (
          <div className="card-body">
            <Kosong judul={adaData ? 'Tidak ada ulasan yang cocok dengan saringan ini'
                                   : 'Belum ada ulasan tersimpan'}
                    anak={adaData
                      ? <>Longgarkan saringan di atas{cari ? <>, atau <a href={qs({ cari: null, hal: null })}>hapus pencarian</a></> : null}.</>
                      : 'Tekan "Tarik ulasan" di atas. Penarikan pertama berjalan di latar dan bisa beberapa menit.'} />
          </div>
        ) : lihat === 'produk' ? (
          <div className="table-wrap">
            <table>
              <thead><tr>
                <th>Produk</th><th>Toko</th>
                <th style={{ textAlign: 'right' }}>Ulasan</th>
                <th style={{ textAlign: 'right' }}>Rata-rata</th>
                <th style={{ textAlign: 'right' }}>Bintang 1–3</th>
                <th>Sebaran 5★ → 1★</th>
                <th>Terakhir</th><th></th>
              </tr></thead>
              <tbody>
                {baris.map((r) => (
                  <tr key={`${r.shop_id}-${r.item_id}`}>
                    <td style={{ minWidth: 260 }}>
                      <span style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                        {r.image_url
                          ? <img src={r.image_url} alt="" width={38} height={38} loading="lazy"
                                 style={{ borderRadius: 6, objectFit: 'cover', flex: 'none',
                                          border: '1px solid var(--line)' }} />
                          : <span style={{ width: 38, height: 38, borderRadius: 6, flex: 'none',
                                           background: 'var(--surface-sunken)' }} />}
                        <span>
                          {r.produk || <span className="t-mute">Produk {String(r.item_id ?? '—')} (belum ada di katalog)</span>}
                          {r.terpotong && <div><span className="badge b-warn">Ulasan terpotong batas Shopee</span></div>}
                        </span>
                      </span>
                    </td>
                    <td className="t-mute">{r.shop_name || `Toko ${r.shop_id}`}</td>
                    <td className="num" style={{ textAlign: 'right' }}>{num(r.n)}</td>
                    <td className="num" style={{ textAlign: 'right', fontWeight: 700,
                          color: Number(r.rata) < 4 ? 'var(--neg)' : Number(r.rata) < 4.5 ? 'var(--warn)' : undefined }}>
                      {satuDesimal(r.rata)}
                    </td>
                    <td className="num" style={{ textAlign: 'right' }}>
                      {r.rendah ? <b style={{ color: 'var(--neg)' }}>{num(r.rendah)}</b> : <span className="t-mute">0</span>}
                      {r.rendah_belum > 0 && <div className="t-mute" style={{ fontSize: 11 }}>
                        {num(r.rendah_belum)} belum dibalas</div>}
                    </td>
                    <td className="num t-mute" style={{ whiteSpace: 'nowrap' }}>
                      {[r.b5, r.b4, r.b3, r.b2, r.b1].map((x) => num(x)).join(' · ')}
                    </td>
                    <td className="t-mute" style={{ whiteSpace: 'nowrap' }}>{tgl(r.terakhir)}</td>
                    <td style={{ whiteSpace: 'nowrap', textAlign: 'right' }}>
                      {r.item_id && (
                        <a className="btn btn-sm"
                           href={qs({ v: null, item: r.item_id, toko: r.shop_id, hal: null,
                                      b: r.rendah ? 'rendah' : null, urut: null })}>
                          {r.rendah ? 'Lihat keluhan' : 'Lihat ulasan'}
                        </a>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : baris.map((r) => {
          const gambar = Array.isArray(r.gambar) ? r.gambar : [];
          const video = Array.isArray(r.video) ? r.video : [];
          const rendah = Number(r.rating) <= 3;
          return (
            <article key={`${r.shop_id}-${r.comment_id}`} className="order"
                     style={rendah && !r.balasan ? { borderColor: 'var(--neg)' } : undefined}>
              <div className="order-head">
                <Bintang n={r.rating} />
                <span className="badge b-info" title="Toko">{r.shop_name || `Toko ${r.shop_id}`}</span>
                <span className="t-mute">{jam(r.dibuat)}</span>
                {r.balasan
                  ? <span className="badge b-pos">Sudah dibalas</span>
                  : rendah ? <span className="badge b-neg">Belum dibalas</span>
                  : <span className="badge b-mute">Belum dibalas</span>}
                {r.tersembunyi && <span className="badge b-mute">Disembunyikan Shopee</span>}
                {r.editable === 'HAVE_EDIT_ONCE' && <span className="badge b-mute">Pernah diubah pembeli</span>}
                <div className="spacer" style={{ flex: 1 }} />
                {r.order_sn && (
                  <a className="btn btn-sm" href={`/pesanan?s=semua&cari=${encodeURIComponent(r.order_sn)}`}>
                    Lihat pesanan
                  </a>
                )}
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--s4)', padding: 'var(--s4)',
                            alignItems: 'flex-start' }}>
                <div className="stack" style={{ flex: '1 1 240px', minWidth: 0 }}>
                  <span className="k">Produk</span>
                  <span className="s" style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                    {r.image_url && <img src={r.image_url} alt="" width={38} height={38} loading="lazy"
                                         style={{ borderRadius: 6, objectFit: 'cover', flex: 'none',
                                                  border: '1px solid var(--line)' }} />}
                    <span style={{ minWidth: 0 }}>
                      {r.item_id
                        ? <a href={qs({ item: r.item_id, toko: r.shop_id, hal: null })}
                             style={{ color: 'var(--ink)', fontWeight: 600 }}>
                            {r.produk || `Produk ${r.item_id}`}</a>
                        : <span className="t-mute">—</span>}
                      {r.varian && <div className="t-mute">Varian: {r.varian}</div>}
                    </span>
                  </span>
                </div>

                <div className="stack" style={{ flex: '3 1 360px', minWidth: 0 }}>
                  <span className="k">Ulasan pembeli</span>
                  {r.komentar
                    ? <span style={{ fontSize: 13, lineHeight: 1.55, color: 'var(--ink)',
                                     whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{r.komentar}</span>
                    : <span className="s t-mute">Hanya memberi bintang, tanpa komentar.</span>}
                  {(gambar.length > 0 || video.length > 0) && (
                    <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
                      {gambar.slice(0, 6).map((url, i) => (
                        <a key={i} href={url} target="_blank" rel="noreferrer" title="Buka foto">
                          <img src={url} alt={`Foto ulasan ${i + 1}`} width={56} height={56} loading="lazy"
                               style={{ borderRadius: 6, objectFit: 'cover', border: '1px solid var(--line)' }} />
                        </a>
                      ))}
                      {gambar.length > 6 && <span className="s t-mute" style={{ alignSelf: 'center' }}>
                        +{gambar.length - 6} foto</span>}
                      {video.map((url, i) => (
                        <a key={`v${i}`} className="btn btn-sm" href={url} target="_blank" rel="noreferrer"
                           style={{ alignSelf: 'center' }}>Buka video {video.length > 1 ? i + 1 : ''}</a>
                      ))}
                    </span>
                  )}
                  {r.balasan && (
                    <div style={{ marginTop: 8, padding: '8px 10px', borderRadius: 8,
                                  background: 'var(--surface-sunken)', border: '1px solid var(--line)' }}>
                      <div className="k" style={{ fontSize: 10, fontWeight: 800, letterSpacing: '.08em',
                             textTransform: 'uppercase', color: 'var(--ink-300)' }}>
                        Balasan toko{r.balasan_waktu ? ` · ${jam(r.balasan_waktu)}` : ''}
                        {r.balasan_oleh ? ` · oleh ${r.balasan_oleh}` : ''}
                        {r.balasan_tersembunyi ? ' · disembunyikan' : ''}
                      </div>
                      <div style={{ fontSize: 12.5, lineHeight: 1.5, whiteSpace: 'pre-wrap',
                                    overflowWrap: 'anywhere' }}>{r.balasan}</div>
                    </div>
                  )}
                  {!r.balasan && (
                    <Balas shopId={String(r.shop_id)} commentId={String(r.comment_id)}
                           toko={r.shop_name || `Toko ${r.shop_id}`} />
                  )}
                </div>

                {r.order_sn && (
                  <div className="stack" style={{ flex: '1 1 150px', minWidth: 0 }}>
                    <span className="k">No. pesanan</span>
                    <span className="s mono">{r.order_sn}</span>
                  </div>
                )}
              </div>
            </article>
          );
        })}

        {total > 0 && (
          <div className="card-body" style={{ paddingTop: 0 }}>
            <Paginasi halaman={halaman} perHalaman={perHalaman} total={total} qs={qs}
                      aksi="/produk/ulasan" bawah />
          </div>
        )}
      </div>
      </>}
    </Shell>
  );
}
