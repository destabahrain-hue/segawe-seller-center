import Shell from '../Shell';
import { Galat } from '../UI';
import { KepalaHalaman, Panel, KotakAngka, Pil } from '../Gurita';
import { Kesimpulan, Tindakan, tugasTerbuka } from '../Analitik';
import UnduhCsv from '../UnduhCsv';
import { ensureSchema, q } from '@/lib/db';
import { produkGerbang, peranGerbang } from '@/lib/tambahan';
import { median } from '@/lib/analitik-hitung';
import { num, pct, namaPendek } from '@/lib/fmt';

export const dynamic = 'force-dynamic';

const JENDELA = [60, 90];
const KOHORT = [90, 180];
const NADA = { bintang: 'baik', magnet: 'info', penjaga: 'sedang', tinjau: 'tinggi' };

/**
 * Produk Gerbang (ANALITIK.md nomor 8): produk pertama pembeli baru, dan
 * apakah pembelinya kembali dalam jendela 60 atau 90 hari. Hanya pembeli
 * yang sudah matang (pesanan pertamanya lebih tua dari jendela) dihitung.
 */
export default async function ProdukGerbang({ searchParams }) {
  const sp = searchParams || {};
  const jendela = JENDELA.includes(Number(sp.jendela)) ? Number(sp.jendela) : 60;
  const kohort = KOHORT.includes(Number(sp.kohort)) ? Number(sp.kohort) : 90;
  const sampai = new Date(Date.now() - jendela * 86400e3);
  const dari = new Date(sampai.getTime() - kohort * 86400e3);

  let rows, terbuka;
  try {
    await ensureSchema();
    rows = await produkGerbang({ dari, sampai, jendela, batas: 40 });
    terbuka = await tugasTerbuka(q);
  } catch (e) {
    return <Shell judul="Produk Gerbang" rute="/produk-gerbang"><Galat judul="Produk Gerbang gagal dimuat" pesan={e.message} /></Shell>;
  }

  const baru = rows.reduce((a, x) => a + x.pembeli_baru, 0);
  const kembali = rows.reduce((a, x) => a + x.kembali, 0);
  const rata = baru ? (kembali / baru) * 100 : 0;
  const siap = rows.filter((x) => x.pembeli_baru >= 10);
  const ambangBaru = median(siap.map((x) => x.pembeli_baru)) || 10;
  const diberi = rows.map((x) => {
    const p = x.pembeli_baru ? (x.kembali / x.pembeli_baru) * 100 : 0;
    return { ...x, p, peran: x.pembeli_baru >= 10 ? peranGerbang(x.pembeli_baru, p, ambangBaru, rata) : null };
  });
  const jedaSemua = median(diberi.filter((x) => x.jeda_median !== null).map((x) => x.jeda_median));
  const bintang = diberi.filter((x) => x.peran?.kunci === 'bintang').sort((a, b) => b.p - a.p);
  const fmtTgl = (d) => new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Jakarta' }).format(d);
  const taut = (ubah) => `/produk-gerbang?${new URLSearchParams({ jendela: String(jendela), kohort: String(kohort), ...ubah }).toString()}`;

  const tindakan = [];
  const magnet = diberi.filter((x) => x.peran?.kunci === 'magnet').sort((a, b) => b.pembeli_baru - a.pembeli_baru)[0];
  if (magnet) tindakan.push({ kunci: `gerbang-magnet:${magnet.sku}:${jendela}`, judul: `Ajak pembeli ${namaPendek(magnet.nama, 40)} kembali`,
    isi: `Sisipkan voucher beli lagi; kirim pengingat sekitar hari ke-${Math.round(jedaSemua || 30)}.`,
    sekarang: `${pct(magnet.p)} kembali`, target: `${pct(Math.max(rata, magnet.p + 2))} kembali` });
  if (bintang[0]) tindakan.push({ kunci: `gerbang-bintang:${bintang[0].sku}:${jendela}`, judul: `Jadikan ${namaPendek(bintang[0].nama, 40)} iklan akuisisi`,
    isi: 'Menarik pembeli baru dan menahan mereka.', sekarang: `${num(bintang[0].pembeli_baru)} pembeli baru`, target: `${num(Math.round(bintang[0].pembeli_baru * 1.2))} pembeli baru` });
  const tinjau = diberi.filter((x) => x.peran?.kunci === 'tinjau')[0];
  if (tinjau) tindakan.push({ kunci: `gerbang-tinjau:${tinjau.sku}:${jendela}`, judul: `Tinjau ${namaPendek(tinjau.nama, 40)}`,
    isi: 'Jarang jadi pintu masuk dan pembelinya jarang kembali.', sekarang: `${pct(tinjau.p)} kembali`, target: `${pct(rata)} kembali` });

  const kolomCsv = [['nama', 'Produk'], ['sku', 'SKU'], ['pembeli_baru', 'Pembeli baru'], ['kembali', 'Kembali'], ['p', '% kembali'], ['jeda_median', 'Jeda median (hari)']];

  return (
    <Shell judul="Produk Gerbang" rute="/produk-gerbang" judulDiHalaman>
      <div className="g-halaman">
        <KepalaHalaman atas={`Pembeli baru ${fmtTgl(dari)} – ${fmtTgl(sampai)} · kembali ≤ ${jendela} hari`} judul="Produk Gerbang">
          <div className="filter-vals" style={{ flex: 'none' }}>
            {JENDELA.map((j) => <a key={j} className="chip" aria-pressed={jendela === j} href={taut({ jendela: String(j) })}>Jendela {j} hari</a>)}
          </div>
          <div className="filter-vals" style={{ flex: 'none' }}>
            {KOHORT.map((kk) => <a key={kk} className="chip" aria-pressed={kohort === kk} href={taut({ kohort: String(kk) })}>Kohort {kk} hari</a>)}
          </div>
        </KepalaHalaman>

        <Panel judul="Alur Pembeli Baru">
          <div className="g-kotak-grup" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(160px,1fr))' }}>
            {[['1. Pembeli baru datang', num(baru)], ['2. Lewat produk gerbang', `${num(rows.length)} produk`],
              [`3. Tunggu ≤ ${jendela} hari`, jedaSemua ? `jeda median ${Math.round(jedaSemua)} hari` : '—'],
              ['4. Beli lagi', `${num(kembali)} (${pct(rata)})`]].map(([l, v]) => (
              <div key={l} className="g-kotak"><span className="g-label">{l}</span><span className="g-nilai num" style={{ fontSize: 18 }}>{v}</span></div>
            ))}
          </div>
          <Kesimpulan>Hanya pembeli yang pesanan pertamanya sudah lebih dari {jendela} hari lalu, supaya pembeli baru kemarin tidak terbaca "tidak kembali".</Kesimpulan>
        </Panel>

        <div className="g-kotak-grup">
          <KotakAngka label="Pembeli baru" nilai={num(baru)} sub="dijumlah per produk" />
          <KotakAngka label={`Kembali ≤ ${jendela} hari`} nilai={num(kembali)} sub={pct(rata)} />
          <KotakAngka label="Belum kembali" nilai={num(baru - kembali)} />
          <KotakAngka label="Jeda median" nilai={jedaSemua ? `${Math.round(jedaSemua)} hari` : '—'} sub="dari beli pertama ke kedua" />
          <KotakAngka label="Produk bintang" nilai={num(bintang.length)} />
          <KotakAngka label="Siap dinilai" nilai={num(siap.length)} sub="≥ 10 pembeli matang" />
        </div>

        <Panel judul="Empat Peran Produk" meta="menarik (pembeli baru) × menahan (kembali)">
          <div className="g-kompas">
            {['bintang', 'magnet', 'penjaga', 'tinjau'].map((kk) => {
              const isi = diberi.filter((x) => x.peran?.kunci === kk);
              const contoh = peranGerbang(kk === 'bintang' || kk === 'magnet' ? 1e9 : 0, kk === 'bintang' || kk === 'penjaga' ? 100 : -1, 1, 0);
              return (
                <div key={kk} className={'g-kompas-sel ' + ({ bintang: 'andalan', magnet: 'tumbuh', penjaga: 'waspada', tinjau: 'tinjau' })[kk]}>
                  <div className="g-kompas-kepala"><Pil nada={NADA[kk]}>{contoh.label}</Pil><span className="g-sub">{isi.length} produk</span></div>
                  <p className="g-ket">{contoh.saran}</p>
                  <ul>{isi.slice(0, 5).map((x) => (
                    <li key={x.sku}><span title={x.nama}>{namaPendek(x.nama, 32)}</span><span className="num">{num(x.pembeli_baru)}</span><span className="t-mute num">{pct(x.p)}</span></li>
                  ))}{!isi.length && <li className="t-mute">Tidak ada</li>}</ul>
                </div>
              );
            })}
          </div>
        </Panel>

        <Panel judul="Kapan Pembeli Kembali" meta="jeda median per produk → kapan kirim pengingat">
          <div className="g-daftar" style={{ gap: 6 }}>
            {diberi.filter((x) => x.jeda_median !== null && x.kembali >= 3).sort((a, b) => a.jeda_median - b.jeda_median).slice(0, 10).map((x) => (
              <div key={x.sku} className="g-baris-atas"><span className="g-baris-nama" title={x.nama}>{namaPendek(x.nama, 50)}</span>
                <b>hari ke-{Math.round(x.jeda_median)} · ingatkan hari ke-{Math.max(Math.round(x.jeda_median) - 3, 1)}</b></div>
            ))}
          </div>
        </Panel>

        <Panel judul="Rencana Tindakan" meta="ukuran sekarang dan target tersimpan di tugas">
          <Tindakan daftar={tindakan} sumber="produk-gerbang" terbuka={terbuka} />
          <p className="g-ket">Cara mengukur: buka halaman ini lagi {jendela} hari setelah tindakan dimulai dan bandingkan % kembali produk itu dengan angka "sekarang" di tugasnya.</p>
        </Panel>

        <Panel judul="Semua Produk Gerbang" meta={<UnduhCsv nama={`produk-gerbang-${jendela}`} kolom={kolomCsv}
               baris={diberi.map((x) => ({ ...x, p: x.p.toFixed(1), jeda_median: x.jeda_median === null ? '' : x.jeda_median.toFixed(1) }))} />}>
          {rows.length ? (
            <div className="table-wrap">
              <table className="g-tabel" style={{ minWidth: 640 }}>
                <thead><tr><th>Produk</th><th className="k">Pembeli baru</th><th className="k">Kembali</th><th className="k">% kembali</th><th className="k">Jeda</th><th>Peran</th><th>Kecukupan data</th></tr></thead>
                <tbody>
                  {diberi.map((x) => (
                    <tr key={x.sku}>
                      <td title={x.nama}>{namaPendek(x.nama, 45)}<div className="g-sub">SKU {x.sku}</div></td>
                      <td className="k">{num(x.pembeli_baru)}</td><td className="k">{num(x.kembali)}</td><td className="k">{pct(x.p)}</td>
                      <td className="k">{x.jeda_median === null ? '—' : `${Math.round(x.jeda_median)} hr`}</td>
                      <td>{x.peran ? <Pil nada={NADA[x.peran.kunci]}>{x.peran.label}</Pil> : <span className="t-mute">data sedikit</span>}</td>
                      <td style={{ minWidth: 90 }}><div className="g-trek"><i style={{ width: `${Math.min(x.pembeli_baru / 10, 1) * 100}%` }} /></div></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <p className="g-kosong">Belum cukup pembeli baru yang matang. Coba kohort 180 hari.</p>}
        </Panel>
      </div>
    </Shell>
  );
}
