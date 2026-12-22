import { Panel, KotakAngka, BarisBatang, Pil } from '../../Gurita';
import { Kesimpulan } from '../../Analitik';
import Balas from './Balas';
import { q, one } from '@/lib/db';
import { TEMA_ULASAN, temaKomentar, balasanGenerik } from '@/lib/ulasan-tema';
import { num, pct, tgl, namaPendek } from '@/lib/fmt';

const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const namaBulan = (s) => { const [y, m] = s.split('-'); return `${BULAN[Number(m) - 1]} ${y.slice(2)}`; };

/**
 * Lapisan analisa di atas daftar Ulasan (SELURUH-FITUR.md bagian 2).
 * Hanya membaca tabel ulasan; balasan tetap lewat tombol Balas yang sudah ada.
 */
export default async function AnalisaUlasan({ toko = null }) {
  const p = toko ? [Number(toko)] : [];
  const w = toko ? 'u.shop_id = $1' : 'TRUE';
  const BLN = `date_trunc('month', now() AT TIME ZONE 'Asia/Jakarta')`;
  const WAKTU = `(u.dibuat AT TIME ZONE 'Asia/Jakarta')`;

  const ringkas = await one(`
    SELECT COUNT(*)::int AS n, AVG(rating)::float AS rata,
           ${[5, 4, 3, 2, 1].map((b) => `COUNT(*) FILTER (WHERE rating = ${b})::int AS b${b}`).join(', ')},
           COUNT(*) FILTER (WHERE balasan IS NOT NULL)::int AS dibalas,
           COUNT(*) FILTER (WHERE NULLIF(TRIM(komentar), '') IS NOT NULL)::int AS bertulisan,
           COUNT(*) FILTER (WHERE rating <= 2 AND balasan IS NULL)::int AS mendesak,
           COUNT(*) FILTER (WHERE rating = 3 AND balasan IS NULL)::int AS tiga,
           COUNT(*) FILTER (WHERE balasan IS NULL AND rating <= 3 AND u.dibuat < now() - interval '30 days')::int AS lama,
           COUNT(*) FILTER (WHERE ${WAKTU} >= ${BLN})::int AS bulan_ini,
           COUNT(*) FILTER (WHERE ${WAKTU} >= ${BLN} AND balasan IS NOT NULL)::int AS bulan_ini_dibalas,
           COUNT(*) FILTER (WHERE ${WAKTU} >= ${BLN} - interval '1 month' AND ${WAKTU} < ${BLN})::int AS bulan_lalu
      FROM ulasan u WHERE ${w}`, p);
  if (!ringkas?.n) return null;

  const perBulan = await q(`
    SELECT to_char(${WAKTU}, 'YYYY-MM') AS bulan, COUNT(*)::int AS n,
           ${[5, 4, 3, 2, 1].map((b) => `COUNT(*) FILTER (WHERE rating = ${b})::int AS b${b}`).join(', ')},
           COUNT(*) FILTER (WHERE balasan IS NOT NULL)::int AS dibalas
      FROM ulasan u WHERE ${w} AND u.dibuat >= ${BLN} - interval '5 months'
     GROUP BY 1 ORDER BY 1`, p);
  const bertulisan = await q(`
    SELECT u.shop_id, u.item_id, u.rating, u.komentar, u.dibuat, pr.name AS produk
      FROM ulasan u LEFT JOIN products pr ON pr.shop_id = u.shop_id AND pr.item_id = u.item_id
     WHERE ${w} AND NULLIF(TRIM(u.komentar), '') IS NOT NULL AND u.dibuat > now() - interval '180 days'
     ORDER BY u.dibuat DESC LIMIT 5000`, p);
  const produkKeluhan = await q(`
    SELECT u.shop_id, u.item_id, MAX(pr.name) AS produk, MAX(s.shop_name) AS toko,
           COUNT(*) FILTER (WHERE u.rating <= 2)::int AS buruk,
           COUNT(*) FILTER (WHERE u.rating <= 3)::int AS keluhan,
           COUNT(*) FILTER (WHERE u.rating <= 3 AND u.balasan IS NULL)::int AS belum,
           COUNT(*)::int AS n
      FROM ulasan u
      LEFT JOIN products pr ON pr.shop_id = u.shop_id AND pr.item_id = u.item_id
      LEFT JOIN shops s ON s.shop_id = u.shop_id
     WHERE ${w} AND u.dibuat > now() - interval '180 days'
     GROUP BY 1, 2 HAVING COUNT(*) FILTER (WHERE u.rating <= 3) > 0
     ORDER BY keluhan DESC, buruk DESC LIMIT 8`, p);
  const butuhOrang = await q(`
    SELECT u.shop_id, u.comment_id, u.rating, u.komentar, u.dibuat, u.order_sn, pr.name AS produk, s.shop_name
      FROM ulasan u
      LEFT JOIN products pr ON pr.shop_id = u.shop_id AND pr.item_id = u.item_id
      LEFT JOIN shops s ON s.shop_id = u.shop_id
     WHERE ${w} AND u.rating <= 2 AND u.balasan IS NULL
     ORDER BY u.dibuat DESC NULLS LAST LIMIT 5`, p);
  const balasanAkhir = await q(`
    SELECT u.rating, u.balasan, u.balasan_waktu, u.balasan_oleh, s.shop_name
      FROM ulasan u LEFT JOIN shops s ON s.shop_id = u.shop_id
     WHERE ${w} AND u.balasan IS NOT NULL AND u.rating <= 3
     ORDER BY u.balasan_waktu DESC NULLS LAST LIMIT 6`, p);

  const R = ringkas;
  const negatif = R.b1 + R.b2 + R.b3;
  const tingkatBalas = (R.dibalas / R.n) * 100;

  // Tema: keluhan dari bintang 1–3, pujian dari bintang 4–5.
  const tema = new Map(TEMA_ULASAN.map((t) => [t.kunci, { ...t, keluh: 0, puji: 0, contohKeluh: null, contohPuji: null }]));
  for (const u of bertulisan) {
    for (const k of temaKomentar(u.komentar)) {
      const t = tema.get(k);
      if (u.rating <= 3) { t.keluh += 1; t.contohKeluh ||= u; } else { t.puji += 1; t.contohPuji ||= u; }
    }
  }
  const daftarTema = [...tema.values()].filter((t) => t.keluh + t.puji > 0).sort((a, b) => b.keluh - a.keluh || b.puji - a.puji);
  const maksTema = Math.max(...daftarTema.map((t) => t.keluh + t.puji), 1);
  const generik = balasanAkhir.filter((b) => b.rating <= 2 && balasanGenerik(b.balasan)).length;
  const maksBulan = Math.max(...perBulan.map((b) => b.n), 1);

  return (
    <div className="g-halaman" style={{ marginBottom: 'var(--s4)' }}>
      <div className="g-kotak-grup" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(180px,1fr))' }}>
        <KotakAngka label="Bintang 1–2 belum dibalas" nilai={num(R.mendesak)} pil={R.mendesak ? 'Mendesak' : null} nadaPil="tinggi" />
        <KotakAngka label="Bintang 3 belum dibalas" nilai={num(R.tiga)} pil={R.tiga ? 'Perlu dilihat' : null} nadaPil="sedang" />
        <KotakAngka label="Tumpukan lama" nilai={num(R.lama)} sub="bintang 1–3 > 30 hari, belum dibalas" />
        <KotakAngka label="Dibalas bulan ini" nilai={R.bulan_ini ? pct((R.bulan_ini_dibalas / R.bulan_ini) * 100) : '—'}
                    sub={`${num(R.bulan_ini_dibalas)} dari ${num(R.bulan_ini)} ulasan`} />
      </div>

      <div className="g-baris-panel">
        <Panel className="g-sempit" judul="Rating toko" meta={`${num(R.n)} ulasan`}>
          <div className="g-nilai num">{(R.rata || 0).toLocaleString('id-ID', { maximumFractionDigits: 2 })} ★</div>
          <div className="g-daftar" style={{ marginTop: 8 }}>
            {[5, 4, 3, 2, 1].map((b) => (
              <BarisBatang key={b} nama={`${b}★`} nilai={num(R[`b${b}`])} persen={(R[`b${b}`] / R.n) * 100}
                           warna={b <= 2 ? 'var(--neg)' : b === 3 ? 'var(--warn)' : undefined} />
            ))}
          </div>
        </Panel>
        <Panel className="g-lebar" judul="Angka ulasan">
          <div className="g-kotak-grup" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))' }}>
            <KotakAngka label="Porsi bintang 5" nilai={pct((R.b5 / R.n) * 100)} />
            <KotakAngka label="Ulasan negatif (1–3)" nilai={num(negatif)} sub={pct((negatif / R.n) * 100)} />
            <KotakAngka label="Tingkat balasan" nilai={pct(tingkatBalas)} sub="seluruh ulasan" />
            <KotakAngka label="Ada tulisan" nilai={pct((R.bertulisan / R.n) * 100)} />
            <KotakAngka label="Bulan ini" nilai={num(R.bulan_ini)} sub={`bulan lalu ${num(R.bulan_lalu)}`} />
          </div>
        </Panel>
      </div>

      {perBulan.length > 0 && (
        <Panel judul="Campuran bintang dan balasan per bulan" meta="6 bulan terakhir">
          <div className="table-wrap">
            <table className="g-tabel" style={{ minWidth: 560 }}>
              <thead><tr><th>Bulan</th><th>Campuran bintang</th><th className="k">Ulasan</th><th className="k">Dibalas</th></tr></thead>
              <tbody>
                {perBulan.map((b) => (
                  <tr key={b.bulan}>
                    <td>{namaBulan(b.bulan)}</td>
                    <td style={{ width: '45%' }}>
                      <div className="ul-campur" style={{ width: `${(b.n / maksBulan) * 100}%` }}
                           title={[5, 4, 3, 2, 1].map((x) => `${x}★ ${b[`b${x}`]}`).join(' · ')}>
                        {[5, 4, 3, 2, 1].map((x) => b[`b${x}`] > 0 && <i key={x} className={`ul-b${x}`} style={{ flex: b[`b${x}`] }} />)}
                      </div>
                    </td>
                    <td className="k">{num(b.n)}</td>
                    <td className="k">{pct((b.dibalas / b.n) * 100)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="ul-legenda">{[5, 4, 3, 2, 1].map((x) => <span key={x}><i className={`ul-b${x}`} />{x}★</span>)}</div>
          <Kesimpulan>
            {(() => {
              const a = perBulan[perBulan.length - 1], s = perBulan[perBulan.length - 2];
              if (!s) return `Baru ada data ${namaBulan(a.bulan)}.`;
              const ra = ((a.b1 + a.b2 + a.b3) / a.n) * 100, rs = ((s.b1 + s.b2 + s.b3) / s.n) * 100;
              return `Porsi bintang 1–3 ${namaBulan(a.bulan)} ${pct(ra)}, ${ra > rs ? 'naik' : 'turun'} dari ${pct(rs)} di ${namaBulan(s.bulan)}.`;
            })()}
          </Kesimpulan>
        </Panel>
      )}

      <div className="g-baris-panel">
        <Panel className="g-lebar" judul="Yang dibicarakan pembeli" meta={`${num(bertulisan.length)} ulasan bertulisan, 180 hari`}>
          {daftarTema.length ? (
            <div className="g-daftar" style={{ gap: 12 }}>
              {daftarTema.map((t) => (
                <div key={t.kunci}>
                  <BarisBatang nama={<>{t.nama} <span className="t-mute">· {t.tim}</span></>}
                               nilai={`${num(t.keluh)} keluhan · ${num(t.puji)} pujian`}
                               persen={((t.keluh + t.puji) / maksTema) * 100} warna={t.keluh > t.puji ? 'var(--neg)' : undefined} />
                  {t.contohKeluh && <p className="ul-kutip">"{namaPendek(t.contohKeluh.komentar, 140)}" <span className="t-mute">· {t.contohKeluh.rating}★</span></p>}
                  {!t.contohKeluh && t.contohPuji && <p className="ul-kutip">"{namaPendek(t.contohPuji.komentar, 140)}" <span className="t-mute">· {t.contohPuji.rating}★</span></p>}
                </div>
              ))}
            </div>
          ) : <p className="g-kosong">Belum ada ulasan bertulisan yang cocok dengan daftar kata kunci tema.</p>}
          <p className="g-ket">Dicocokkan dengan kata kunci di lib/ulasan-tema.js (tanpa AI); satu ulasan bisa masuk beberapa tema.</p>
        </Panel>
        <Panel className="g-sempit" judul="Produk dengan keluhan terbanyak" meta="180 hari">
          {produkKeluhan.length ? (
            <div className="g-daftar" style={{ gap: 10 }}>
              {produkKeluhan.map((x) => (
                <a key={`${x.shop_id}-${x.item_id}`} className="g-baris g-baris-tautan"
                   href={`/produk/ulasan?item=${x.item_id}&toko=${x.shop_id}&b=rendah`}>
                  <div className="g-baris-atas"><span className="g-baris-nama" title={x.produk}>{namaPendek(x.produk || `Produk ${x.item_id}`, 50)}</span>
                    <b>{num(x.keluhan)}</b></div>
                  <div className="g-baris-sub">{x.toko} · {num(x.buruk)} bintang 1–2 · {num(x.belum)} belum dibalas</div>
                </a>
              ))}
            </div>
          ) : <p className="g-kosong">Tidak ada keluhan bintang 1–3 dalam 180 hari.</p>}
        </Panel>
      </div>

      <div className="g-baris-panel">
        <Panel className="g-lebar" judul="Bintang 1–2 yang butuh orang" meta={<a href="/produk/ulasan?b=rendah&r=belum">semua yang belum dibalas</a>}>
          {butuhOrang.length ? (
            <div className="g-daftar" style={{ gap: 14 }}>
              {butuhOrang.map((u) => (
                <div key={u.comment_id} className="ul-butuh">
                  <div className="g-baris-atas">
                    <span className="g-baris-nama">{namaPendek(u.produk || 'Produk', 60)}</span>
                    <Pil nada="tinggi">{u.rating}★</Pil>
                  </div>
                  <div className="g-sub"><span className="badge b-info">{u.shop_name || `Toko ${u.shop_id}`}</span> {u.dibuat ? tgl(u.dibuat) : ''}{u.order_sn ? ` · ${u.order_sn}` : ''}</div>
                  {u.komentar && <p className="ul-kutip">"{u.komentar}"</p>}
                  <Balas shopId={String(u.shop_id)} commentId={String(u.comment_id)} toko={u.shop_name || `Toko ${u.shop_id}`} />
                </div>
              ))}
            </div>
          ) : <p className="g-kosong">Semua ulasan bintang 1–2 sudah dibalas.</p>}
        </Panel>
        <Panel className="g-sempit" judul="Mutu balasan" meta="balasan terakhir untuk bintang 1–3">
          {balasanAkhir.length ? (
            <div className="g-daftar" style={{ gap: 10 }}>
              {balasanAkhir.map((b, i) => (
                <div key={i}>
                  <div className="g-sub">{b.rating}★ · {b.shop_name} · {b.balasan_oleh || 'Seller Centre'}
                    {b.rating <= 2 && balasanGenerik(b.balasan) && <> <Pil nada="sedang">Tanpa tindakan</Pil></>}</div>
                  <p className="ul-kutip">"{namaPendek(b.balasan, 160)}"</p>
                </div>
              ))}
            </div>
          ) : <p className="g-kosong">Belum ada balasan untuk ulasan bintang 1–3.</p>}
          <Kesimpulan>
            {generik ? `${num(generik)} balasan bintang 1–2 hanya mengajak chat. ` : ''}
            Balasan bintang 1–2 sebaiknya menyebut tindakan nyata: kirim ulang, tukar, cek kalibrasi, atau langkah pemakaian.
          </Kesimpulan>
        </Panel>
      </div>
    </div>
  );
}
