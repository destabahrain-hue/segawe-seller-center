import Shell from '../../Shell';
import { Galat } from '../../UI';
import { KepalaHalaman, Panel } from '../../Gurita';
import { KendaliAnalitik, Kesimpulan, Tindakan, tugasTerbuka } from '../../Analitik';
import { ensureSchema, q } from '@/lib/db';
import { barisAnalitik, bacaKendali, daftarToko } from '@/lib/analitik';
import { kelompok, indeksKecocokan } from '@/lib/analitik-hitung';
import { rapikanWilayah } from '@/lib/wilayah';
import { num, namaPendek } from '@/lib/fmt';

export const dynamic = 'force-dynamic';

const PATH = '/laporan-toko/kecocokan-wilayah';

/**
 * Kecocokan Produk × Wilayah, HANYA TikTok (ANALITIK.md nomor 7).
 * Indeks 100 = produk laku sebanding ukuran wilayah; > 120 cocok,
 * < 80 belum tergarap. Sel bersampel kecil ditarik ke 100.
 */
export default async function KecocokanWilayah({ searchParams }) {
  const sp = searchParams || {};
  const k = bacaKendali(sp, '90h');
  const toko = k.toko && k.toko.startsWith('tt-') ? k.toko : null;
  let rows, daftar, terbuka;
  try {
    await ensureSchema();
    rows = await barisAnalitik({ ...k.r, mp: 'tiktok', toko });
    [daftar, terbuka] = await Promise.all([daftarToko(), tugasTerbuka(q)]);
  } catch (e) {
    return <Shell judul="Kecocokan Produk × Wilayah" rute="/laporan-toko"><Galat pesan={e.message} /></Shell>;
  }
  const sah = rows.filter((r) => !r.batal && r.provinsi).map((r) => ({ ...r, prov: rapikanWilayah(r.provinsi), kunciP: r.kode || r.sku }));
  const total = sah.reduce((s, r) => s + r.qty, 0);
  const perProduk = [...kelompok(sah, (r) => r.kunciP).entries()]
    .map(([kk, rs]) => ({ kunci: kk, nama: rs[0].nama_master || rs[0].nama, pcs: rs.reduce((s, r) => s + r.qty, 0), rs }))
    .sort((a, b) => b.pcs - a.pcs).slice(0, 10);
  const perProv = [...kelompok(sah, (r) => r.prov).entries()]
    .map(([kk, rs]) => ({ kunci: kk, pcs: rs.reduce((s, r) => s + r.qty, 0) })).sort((a, b) => b.pcs - a.pcs).slice(0, 10);
  const sel = new Map();
  for (const r of sah) sel.set(`${r.kunciP}|${r.prov}`, (sel.get(`${r.kunciP}|${r.prov}`) || 0) + r.qty);
  const indeks = (p, w) => indeksKecocokan(sel.get(`${p.kunci}|${w.kunci}`) || 0, p.pcs, w.pcs, total);

  const sorotan = [];
  for (const p of perProduk) for (const w of perProv) {
    const v = indeks(p, w);
    sorotan.push({ p, w, v, pcs: sel.get(`${p.kunci}|${w.kunci}`) || 0 });
  }
  const cocok = sorotan.filter((x) => x.v > 120 && x.pcs >= 5).sort((a, b) => b.v - a.v).slice(0, 5);
  const belum = sorotan.filter((x) => x.v < 80).sort((a, b) => a.v - b.v).slice(0, 5);
  const tindakan = [
    ...cocok.slice(0, 2).map((x) => ({ kunci: `cocok:${x.p.kunci}:${x.w.kunci}:${k.kode}`, judul: `Iklankan ${namaPendek(x.p.nama, 35)} di ${x.w.kunci}`,
      isi: 'Produk ini laku jauh di atas ukuran wilayahnya.', sekarang: `indeks ${Math.round(x.v)}`, target: 'pertahankan > 120' })),
    ...belum.slice(0, 1).map((x) => ({ kunci: `belum:${x.p.kunci}:${x.w.kunci}:${k.kode}`, judul: `Uji ${namaPendek(x.p.nama, 35)} di ${x.w.kunci}`,
      isi: 'Wilayah besar tapi produk ini belum tergarap.', sekarang: `indeks ${Math.round(x.v)}`, target: '≥ 80' })),
  ];

  return (
    <Shell judul="Kecocokan Produk × Wilayah" rute="/laporan-toko" judulDiHalaman>
      <div className="g-halaman">
        <KepalaHalaman atas={`${k.r.label} · hanya TikTok`} judul="Kecocokan Produk × Wilayah">
          <KendaliAnalitik path={PATH} sp={sp} k={k} toko={daftar.filter((t) => t.mp === 'tiktok')} tanpaMp
                           rentang={[['30h', '30 hari'], ['90h', '90 hari'], ['bulan-lalu', 'Bulan lalu'], ['custom', 'Kustom']]} />
        </KepalaHalaman>
        <p className="g-catatan" style={{ margin: 0 }}>Hanya TikTok; alamat Shopee disensor. Bawaan 90 hari supaya sel cukup terisi.</p>
        {total < 50 ? <Panel><p className="g-kosong">Data sedikit: kurang dari 50 pcs TikTok beralamat di periode ini. Pilih rentang yang lebih panjang.</p></Panel> : (<>
          <Panel judul="Peta Kecocokan" meta="indeks 100 = sebanding ukuran wilayah · > 120 cocok · < 80 belum tergarap">
            <div className="table-wrap">
              <table className="a-panas">
                <thead><tr><th>Produk</th>{perProv.map((w) => <th key={w.kunci} title={w.kunci}>{namaPendek(w.kunci, 12)}</th>)}</tr></thead>
                <tbody>
                  {perProduk.map((p) => (
                    <tr key={p.kunci}>
                      <th scope="row" title={p.nama}>{namaPendek(p.nama, 26)}</th>
                      {perProv.map((w) => {
                        const v = Math.round(indeks(p, w));
                        const latar = v > 120 ? 'var(--pos-tint)' : v < 80 ? 'var(--neg-tint)' : 'var(--surface-sunken)';
                        return <td key={w.kunci} style={{ background: latar }} title={`${p.nama} · ${w.kunci}: ${sel.get(`${p.kunci}|${w.kunci}`) || 0} pcs`}>{v}</td>;
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Kesimpulan>
              {cocok[0] ? `Paling cocok: ${namaPendek(cocok[0].p.nama, 40)} di ${cocok[0].w.kunci} (indeks ${Math.round(cocok[0].v)}).` : 'Belum ada pasangan dengan indeks di atas 120 dan minimal 5 pcs.'}
            </Kesimpulan>
          </Panel>
          <Panel judul="Profil Produk" meta="provinsi terkuat per produk">
            <div className="g-daftar" style={{ gap: 6 }}>
              {perProduk.map((p) => {
                const terkuat = [...perProv].sort((a, b) => indeks(p, b) - indeks(p, a))[0];
                return (
                  <div key={p.kunci} className="g-baris-atas"><span className="g-baris-nama" title={p.nama}>{namaPendek(p.nama, 45)}</span>
                    <b>{terkuat ? `${terkuat.kunci} · ${Math.round(indeks(p, terkuat))}` : '—'} · {num(p.pcs)} pcs</b></div>
                );
              })}
            </div>
          </Panel>
          <Panel judul="Yang Harus Dilakukan"><Tindakan daftar={tindakan} sumber="kecocokan-wilayah" terbuka={terbuka} /></Panel>
        </>)}
      </div>
    </Shell>
  );
}
