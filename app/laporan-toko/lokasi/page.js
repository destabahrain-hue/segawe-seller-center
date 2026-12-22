import Shell from '../../Shell';
import { Galat } from '../../UI';
import { KepalaHalaman, Panel, KotakAngka, BarisBatang } from '../../Gurita';
import { KendaliAnalitik, Kesimpulan, Tindakan, Arah, tugasTerbuka } from '../../Analitik';
import UnduhCsv from '../../UnduhCsv';
import { ensureSchema, q } from '@/lib/db';
import { barisAnalitik, bacaKendali, daftarToko } from '@/lib/analitik';
import { jumlah, ringkasPer, arah } from '@/lib/analitik-hitung';
import { pulauDari, rapikanWilayah } from '@/lib/wilayah';
import { rpRingkas, num, pct } from '@/lib/fmt';

export const dynamic = 'force-dynamic';

const PATH = '/laporan-toko/lokasi';

/**
 * Penjualan per Lokasi, HANYA TikTok (ANALITIK.md nomor 6). Alamat pembeli
 * Shopee disensor untuk app ini, jadi tidak ditampilkan dan tidak dicoba
 * lewat API Shopee.
 */
export default async function PenjualanPerLokasi({ searchParams }) {
  const sp = searchParams || {};
  const k = bacaKendali(sp);
  const toko = k.toko && k.toko.startsWith('tt-') ? k.toko : null;
  let rows, rowsLalu, daftar, terbuka;
  try {
    await ensureSchema();
    rows = await barisAnalitik({ ...k.r, mp: 'tiktok', toko });
    rowsLalu = await barisAnalitik({ ...k.cmp, mp: 'tiktok', toko });
    [daftar, terbuka] = await Promise.all([daftarToko(), tugasTerbuka(q)]);
  } catch (e) {
    return <Shell judul="Penjualan per Lokasi" rute="/laporan-toko"><Galat pesan={e.message} /></Shell>;
  }
  const rapikan = (rs) => rs.map((r) => ({ ...r, prov: rapikanWilayah(r.provinsi), kotaR: rapikanWilayah(r.kota) }));
  rows = rapikan(rows); rowsLalu = rapikan(rowsLalu);
  const J = jumlah(rows);
  const tanpa = new Set(rows.filter((r) => !r.prov).map((r) => r.oid)).size;
  const ada = rows.filter((r) => r.prov);
  const prov = ringkasPer(ada, (r) => r.prov);
  const provLalu = new Map(ringkasPer(rowsLalu.filter((r) => r.prov), (r) => r.prov).map((p) => [p.kunci, p.omzet]));
  for (const p of prov) { p.lalu = provLalu.get(p.kunci) || 0; p.naik = arah(p.omzet, p.lalu); p.porsi = J.omzet ? (p.omzet / J.omzet) * 100 : 0; }
  const pulau = ringkasPer(ada, (r) => pulauDari(r.prov));
  const kota = ringkasPer(ada.filter((r) => r.kotaR), (r) => `${r.kotaR}|${r.prov}`).slice(0, 10);
  const kotaLalu = new Map(ringkasPer(rowsLalu.filter((r) => r.kotaR), (r) => `${r.kotaR}|${r.prov}`).map((x) => [x.kunci, x.omzet]));
  const baru = prov.filter((p) => !p.lalu && p.pesanan >= 3);
  const maks = Math.max(...prov.map((p) => p.omzet), 1);
  const tindakan = [];
  if (prov[0]) tindakan.push({ kunci: `lokasi-fokus:${prov[0].kunci}:${k.kode}`, judul: `Perkuat iklan TikTok di ${prov[0].kunci}`,
    isi: 'Provinsi dengan omzet terbesar; arahkan iklan GMV Max ke wilayah ini.', sekarang: pct(prov[0].porsi), target: 'pertahankan porsi' });
  const lemah = prov.filter((p) => p.pesananSemua >= 10 && p.tingkatBatal >= 20).sort((a, b) => b.tingkatBatal - a.tingkatBatal)[0];
  if (lemah) tindakan.push({ kunci: `lokasi-batal:${lemah.kunci}:${k.kode}`, judul: `Turunkan batal di ${lemah.kunci}`,
    isi: 'Cek kurir dan estimasi kirim ke wilayah ini.', sekarang: pct(lemah.tingkatBatal), target: '≤ 10%' });
  if (baru[0]) tindakan.push({ kunci: `lokasi-baru:${baru[0].kunci}:${k.kode}`, judul: `Uji pasar baru ${baru[0].kunci}`,
    isi: 'Mulai ada pesanan di periode ini; coba voucher ongkir khusus wilayah.', sekarang: `${num(baru[0].pesanan)} pesanan`, target: 'naik 2× periode depan' });

  return (
    <Shell judul="Penjualan per Lokasi" rute="/laporan-toko" judulDiHalaman>
      <div className="g-halaman">
        <KepalaHalaman atas={`${k.r.label} · hanya TikTok`} judul="Penjualan per Lokasi">
          <KendaliAnalitik path={PATH} sp={sp} k={k} toko={daftar.filter((t) => t.mp === 'tiktok')} tanpaMp />
        </KepalaHalaman>
        <p className="g-catatan" style={{ margin: 0 }}>
          Hanya pesanan TikTok. Alamat pembeli Shopee disensor untuk aplikasi ini, jadi wilayah Shopee tidak bisa ditampilkan.
          {tanpa ? ` ${num(tanpa)} pesanan TikTok di periode ini tidak punya kota/provinsi (biasanya pesanan lama sebelum alamat ditarik).` : ''}
        </p>
        {!ada.length ? <Panel><p className="g-kosong">Belum ada pesanan TikTok beralamat di periode ini.</p></Panel> : (<>
          <div className="g-kotak-grup">
            <KotakAngka label="Omzet TikTok" nilai={rpRingkas(J.omzet)} />
            <KotakAngka label="Provinsi terjangkau" nilai={num(prov.length)} sub={`${num(baru.length)} pasar baru`} />
            <KotakAngka label="Provinsi teratas" nilai={prov[0].kunci} sub={pct(prov[0].porsi)} />
            <KotakAngka label="Pulau teratas" nilai={pulau[0].kunci} sub={pct(J.omzet ? (pulau[0].omzet / J.omzet) * 100 : 0)} />
          </div>
          <div className="g-baris-panel">
            <Panel className="g-lebar" judul="Omzet per Provinsi" meta={<UnduhCsv nama={`provinsi-${k.kode}`} kolom={[['kunci', 'Provinsi'], ['omzet', 'Omzet'], ['pesanan', 'Pesanan'], ['tingkatBatal', '% batal']]}
              baris={prov.map((p) => ({ kunci: p.kunci, omzet: Math.round(p.omzet), pesanan: p.pesanan, tingkatBatal: p.tingkatBatal.toFixed(1) }))} />}>
              <div className="g-daftar">
                {prov.slice(0, 15).map((p) => (
                  <BarisBatang key={p.kunci} nama={p.kunci} nilai={rpRingkas(p.omzet)} persen={(p.omzet / maks) * 100}
                               sub={`${pct(p.porsi)} · ${num(p.pesanan)} pesanan · batal ${pct(p.tingkatBatal)} · ${p.naik === null ? 'baru' : `${p.naik >= 0 ? '▲' : '▼'} ${pct(Math.abs(p.naik))}`}`} />
                ))}
              </div>
              <Kesimpulan>{prov[0].kunci} memegang {pct(prov[0].porsi)} omzet TikTok; 3 provinsi teratas {pct(prov.slice(0, 3).reduce((s, p) => s + p.porsi, 0))}.</Kesimpulan>
            </Panel>
            <Panel className="g-sempit" judul="Per Pulau">
              <div className="g-daftar" style={{ gap: 8 }}>
                {pulau.map((p) => (
                  <div key={p.kunci} className="g-baris-atas"><span>{p.kunci}</span><b>{rpRingkas(p.omzet)} · {pct(J.omzet ? (p.omzet / J.omzet) * 100 : 0)}</b></div>
                ))}
              </div>
              <p className="g-ket">Zona pengiriman dari gudang belum bisa dihitung: lokasi gudang belum tercatat di Segawe.</p>
            </Panel>
          </div>
          <Panel judul="10 Kota Teratas dan Strateginya">
            <div className="table-wrap">
              <table className="g-tabel" style={{ minWidth: 560 }}>
                <thead><tr><th>Kota</th><th>Provinsi</th><th className="k">Omzet</th><th className="k">Pesanan</th><th className="k">Arah</th><th>Strategi</th></tr></thead>
                <tbody>
                  {kota.map((x) => {
                    const [nama, pr] = x.kunci.split('|');
                    const naik = arah(x.omzet, kotaLalu.get(x.kunci) || 0);
                    const strategi = naik === null ? 'Pasar baru: uji voucher ongkir'
                      : naik >= 20 ? 'Sedang naik: tambah anggaran iklan' : naik <= -20 ? 'Turun: cek kurir dan harga' : 'Stabil: pertahankan';
                    return (
                      <tr key={x.kunci}><td>{nama}</td><td className="t-mute">{pr}</td><td className="k">{rpRingkas(x.omzet)}</td>
                        <td className="k">{num(x.pesanan)}</td><td className="k"><Arah nilai={naik} /></td><td>{strategi}</td></tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Panel>
          {baru.length > 0 && (
            <Panel judul="Pasar Baru" meta="provinsi tanpa pesanan di periode sebelumnya">
              <p className="g-ket">{baru.map((p) => `${p.kunci} (${num(p.pesanan)} pesanan)`).join(' · ')}</p>
            </Panel>
          )}
          <Panel judul="Yang Harus Dilakukan"><Tindakan daftar={tindakan} sumber="penjualan-lokasi" terbuka={terbuka} /></Panel>
        </>)}
      </div>
    </Shell>
  );
}
