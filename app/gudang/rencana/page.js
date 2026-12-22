import Shell from '../../Shell';
import { Galat } from '../../UI';
import { KepalaHalaman, Panel, KotakAngka, Pil } from '../../Gurita';
import { Kolom, Kesimpulan, Tindakan, tugasTerbuka } from '../../Analitik';
import UnduhCsv from '../../UnduhCsv';
import { ensureSchema, q } from '@/lib/db';
import { hitungDOS, kecepatanTertimbang } from '@/lib/dos';
import { barisAnalitik } from '@/lib/analitik';
import { rentang } from '@/lib/rentang';
import { rpRingkas, num, hariJakarta, namaPendek } from '@/lib/fmt';
import { peranSekarang, bolehUang } from '@/lib/auth';

export const dynamic = 'force-dynamic';

const SKENARIO = [['hemat', 'Hemat −10%', 0.9], ['normal', 'Normal', 1], ['promo', 'Promo +20%', 1.2]];
const PENYANGGA = [0, 7, 14];
const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

/**
 * Rencana Stok bulan depan (ANALITIK.md nomor 9). Kecepatan jual diambil dari
 * hitungDOS (hari berstok saja), jadi angkanya sejalan dengan Days of Supply.
 */
export default async function RencanaStok({ searchParams }) {
  const sp = searchParams || {};
  const sk = SKENARIO.find(([k]) => k === sp.skenario) || SKENARIO[1];
  const buffer = PENYANGGA.includes(Number(sp.penyangga)) ? Number(sp.penyangga) : 7;
  let dos, hpp, harga, bulanan, uang, terbuka;
  try {
    await ensureSchema();
    uang = bolehUang(await peranSekarang());
    dos = await hitungDOS();
    const hari = hariJakarta();
    hpp = new Map((await q(`SELECT id, hpp_pada(id, $1::date)::float AS hpp FROM master_sku WHERE kind <> 'paket'`, [hari]))
      .map((r) => [String(r.id), r.hpp || 0]));
    // Harga jual rata-rata 30 hari per Master SKU, untuk omzet yang diharapkan.
    const rows = await barisAnalitik({ ...rentang('30h') });
    harga = new Map();
    for (const r of rows) if (!r.batal && r.kode) {
      const x = harga.get(r.kode) || { nilai: 0, qty: 0 };
      x.nilai += r.nilai; x.qty += r.qty; harga.set(r.kode, x);
    }
    // Permintaan per bulan dari sumber yang sama dengan DOS (stock_moves keluar jual).
    bulanan = await q(`
      SELECT to_char(date_trunc('month', moved_at AT TIME ZONE 'Asia/Jakarta'), 'YYYY-MM') AS bulan, SUM(qty)::int AS pcs
        FROM stock_moves
       WHERE direction = 'out' AND (ref_type = 'order' OR jenis IN ('tiktok','offline','terpakai'))
         AND moved_at >= date_trunc('month', now() AT TIME ZONE 'Asia/Jakarta') - interval '2 months'
       GROUP BY 1 ORDER BY 1`);
    terbuka = await tugasTerbuka(q);
  } catch (e) {
    return <Shell judul="Rencana Stok" rute="/gudang"><Galat pesan={e.message} /></Shell>;
  }

  const kini = new Date();
  const ymd = hariJakarta().split('-').map(Number);
  const hariBulanDepan = new Date(Date.UTC(ymd[0], ymd[1] + 1, 0)).getUTCDate();
  const namaBulanDepan = BULAN[ymd[1] % 12];
  const baris = dos.map((b) => {
    const kec = kecepatanTertimbang(b);
    const perkiraan = Math.ceil(kec * hariBulanDepan * sk[2]);
    const penyangga = Math.ceil(kec * buffer);
    const siapkan = Math.max(perkiraan + penyangga - b.saldo, 0);
    const h = harga.get(b.code);
    const hargaRata = h && h.qty ? h.nilai / h.qty : 0;
    return { ...b, kec, perkiraan, penyangga, siapkan, biaya: siapkan * (hpp.get(String(b.id)) || 0),
             omzetHarap: perkiraan * hargaRata, berhenti: !Number(b.jual30) };
  }).filter((b) => b.kec > 0 || b.saldo > 0);
  // Kelas A = SKU yang bersama-sama memegang 80% omzet yang diharapkan.
  const urut = [...baris].sort((a, b) => b.omzetHarap - a.omzetHarap);
  const totalHarap = urut.reduce((s, b) => s + b.omzetHarap, 0);
  let jalan = 0;
  for (const b of urut) { jalan += b.omzetHarap; b.kelas = totalHarap && jalan - b.omzetHarap < totalHarap * 0.8 ? 'A' : 'B'; }
  const kirim = urut.filter((b) => b.siapkan > 0);
  const total = { pcs: kirim.reduce((s, b) => s + b.siapkan, 0), biaya: kirim.reduce((s, b) => s + b.biaya, 0),
                  omzet: baris.reduce((s, b) => s + b.omzetHarap, 0), perkiraan: baris.reduce((s, b) => s + b.perkiraan, 0) };
  const berhenti = baris.filter((b) => b.berhenti && b.saldo > 0);
  const titik = [...bulanan.map((x) => ({ label: BULAN[Number(x.bulan.slice(5)) - 1], v: x.pcs })),
    { label: `${namaBulanDepan}*`, v: total.perkiraan }];
  const taut = (ubah) => {
    const p = new URLSearchParams({ skenario: sk[0], penyangga: String(buffer), ...ubah });
    return `/gudang/rencana?${p.toString()}`;
  };
  const tindakan = [];
  const kritis = kirim.filter((b) => b.kelas === 'A' && (b.status === 'habis' || b.status === 'pesan'));
  if (kritis[0]) tindakan.push({ kunci: `stok-pesan:${kritis[0].code}:${hariJakarta().slice(0, 7)}`,
    judul: `Pesan ${num(kritis[0].siapkan)} pcs ${kritis[0].code} sekarang`, isi: 'Kelas A dan sudah di bawah titik pesan.',
    sekarang: `${num(kritis[0].saldo)} pcs`, target: `${num(kritis[0].perkiraan + kritis[0].penyangga)} pcs` });
  if (berhenti[0]) tindakan.push({ kunci: `stok-berhenti:${hariJakarta().slice(0, 7)}`,
    judul: `Habiskan stok ${num(berhenti.length)} SKU yang berhenti terjual`, isi: 'Tanpa penjualan 30 hari; promosi atau bundling.',
    sekarang: `${num(berhenti.reduce((s, b) => s + b.saldo, 0))} pcs diam`, target: '0' });
  const kolomCsv = [['code', 'Kode'], ['name', 'Nama'], ['kelas', 'Kelas'], ['saldo', 'Stok'], ['perkiraan', 'Perkiraan'],
    ['penyangga', 'Penyangga'], ['siapkan', 'Siapkan'], ['biaya', 'Biaya'], ['supplier', 'Supplier']];

  return (
    <Shell judul="Rencana Stok" rute="/gudang" judulDiHalaman>
      <div className="g-halaman">
        <KepalaHalaman atas={`Bulan depan · ${namaBulanDepan} · ${hariBulanDepan} hari`} judul="Rencana Stok">
          <div className="filter-vals" style={{ flex: 'none' }}>
            {SKENARIO.map(([kk, l]) => <a key={kk} className="chip" aria-pressed={sk[0] === kk} href={taut({ skenario: kk })}>{l}</a>)}
          </div>
          <div className="filter-vals" style={{ flex: 'none' }}>
            {PENYANGGA.map((d) => <a key={d} className="chip" aria-pressed={buffer === d} href={taut({ penyangga: String(d) })}>Penyangga {d} hari</a>)}
          </div>
        </KepalaHalaman>

        <div className="g-kotak-grup">
          <KotakAngka label="Siapkan" nilai={`${num(total.pcs)} pcs`} sub={`${num(kirim.length)} SKU perlu dikirim`} />
          {uang && <KotakAngka label="Biaya stok" nilai={rpRingkas(total.biaya)} sub="HPP × pcs" />}
          {uang && <KotakAngka label="Omzet diharapkan" nilai={rpRingkas(total.omzet)} sub={`skenario ${sk[1].toLowerCase()}`} />}
          <KotakAngka label="SKU berhenti" nilai={num(berhenti.length)} sub="tanpa penjualan 30 hari, masih ada stok" />
        </div>

        <div className="g-baris-panel">
          <Panel className="g-lebar" judul="Kinerja Empat Titik" meta="pcs keluar terjual per bulan · * perkiraan">
            <Kolom data={titik} tanda={[titik.length - 1]} format={num} label="Pcs per bulan" />
            <Kesimpulan>Perkiraan {namaBulanDepan} {num(total.perkiraan)} pcs dengan skenario {sk[1].toLowerCase()}.</Kesimpulan>
          </Panel>
          <Panel className="g-sempit" judul="Rumus Perkiraan">
            <ol className="g-sub" style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 6, fontSize: 12.5 }}>
              <li>Kecepatan jual = 50% × laju 7 hari + 30% × laju 30 hari + 20% × laju 60 hari. Laju dihitung dari hari yang stoknya ada, sama dengan Days of Supply.</li>
              <li>Tanpa penjualan 30 hari = berhenti (kecepatan 0).</li>
              <li>Perkiraan = kecepatan × {hariBulanDepan} hari × skenario ({sk[2]}).</li>
              <li>Penyangga = kecepatan × {buffer} hari.</li>
              <li>Siapkan = perkiraan + penyangga − stok sekarang (tidak kurang dari 0).</li>
            </ol>
          </Panel>
        </div>

        <Panel judul="Yang Harus Dilakukan"><Tindakan daftar={tindakan} sumber="rencana-stok" terbuka={terbuka} /></Panel>

        <Panel judul="Daftar Kirim Stok" meta={<UnduhCsv nama={`rencana-stok-${namaBulanDepan}`} kolom={kolomCsv}
               baris={kirim.map((b) => Object.fromEntries(kolomCsv.map(([kk]) => [kk, typeof b[kk] === 'number' ? Math.round(b[kk]) : b[kk]])))} />}>
          {kirim.length ? (
            <div className="table-wrap">
              <table className="g-tabel" style={{ minWidth: 720 }}>
                <thead><tr><th>Kode</th><th>Kelas</th><th className="k">Stok</th><th className="k">Laju/hari</th><th className="k">Perkiraan</th>
                  <th className="k">Penyangga</th><th className="k">Siapkan</th>{uang && <th className="k">Biaya</th>}<th>Supplier</th></tr></thead>
                <tbody>
                  {kirim.map((b) => (
                    <tr key={b.id}>
                      <td title={b.name}><b>{b.code}</b> <span className="t-mute">{namaPendek(b.name, 30)}</span></td>
                      <td><Pil nada={b.kelas === 'A' ? 'info' : 'b-mute'}>{b.kelas}</Pil></td>
                      <td className="k">{num(b.saldo)}</td>
                      <td className="k">{b.kec.toLocaleString('id-ID', { maximumFractionDigits: 1 })}</td>
                      <td className="k">{num(b.perkiraan)}</td>
                      <td className="k">{num(b.penyangga)}</td>
                      <td className="k"><b>{num(b.siapkan)}</b></td>
                      {uang && <td className="k">{rpRingkas(b.biaya)}</td>}
                      <td className="t-mute">{b.supplier || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <p className="g-kosong">Stok sekarang cukup untuk perkiraan bulan depan dengan pilihan ini.</p>}
        </Panel>
      </div>
    </Shell>
  );
}
