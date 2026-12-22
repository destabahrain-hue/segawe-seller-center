import { Panel, KotakAngka, BarisBatang, Pil } from '../Gurita';
import { Kesimpulan } from '../Analitik';
import { rpRingkas, num, pct } from '@/lib/fmt';

const nama = (r) => r.username || `P-${String(r.pembeli_id).slice(0, 8)}`;
const desimal = (x) => x.toLocaleString('id-ID', { maximumFractionDigits: 2 });

/** Blok tambahan Data Pelanggan; datanya dari analisaPelanggan(). */
export default function AnalisaPelanggan({ a }) {
  const { J, tangga, perToko, borongan, setia, rawan, mutu } = a;
  if (!J.pelanggan) return null;
  const maksTangga = Math.max(...tangga.map((t) => t.n), 1);
  const porsi = (n) => (J.pembeli ? (n / J.pembeli) * 100 : 0);
  const lagi = tangga[1].n + tangga[2].n;
  const segmen = [
    { nama: 'Sekali beli', n: tangga[0].n, target: 'turun ke ≤ 75% pembeli',
      cara: 'Kartu ucapan dan voucher pembelian kedua di paket; ingatkan isi ulang strip atau baterai.' },
    { nama: 'Beli lagi', n: lagi, target: '≥ 25% pembeli',
      cara: 'Tawarkan paket hemat dan produk pelengkap yang biasa dibeli bersama.' },
    { nama: 'Setia (5+)', n: tangga[2].n, target: '≥ 5% pembeli',
      cara: 'Prioritaskan kemas dan balas chat; beri voucher pengikut toko.' },
    { nama: 'Pembelanja besar', n: tangga[3].n, target: 'pertahankan',
      cara: 'Cek apakah reseller atau klinik; tawarkan harga grosir lewat chat.' },
    { nama: 'Rawan batal', n: rawan.length, target: '≤ 2% pelanggan', persenDari: J.pelanggan,
      cara: 'Konfirmasi lewat chat sebelum mengirim pesanan COD.' },
  ];
  return (
    <div className="g-halaman" style={{ marginBottom: 'var(--s4)' }}>
      <div className="g-kotak-grup" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(180px,1fr))' }}>
        <KotakAngka label="Nilai per pelanggan" nilai={rpRingkas(J.nilaiPer)} sub="belanja sah ÷ pembeli" />
        <KotakAngka label="Pesanan per pelanggan" nilai={desimal(J.pesananPer)} />
        <KotakAngka label="Tingkat batal" nilai={pct(J.tingkatBatal)} pil={J.tingkatBatal > 10 ? 'Tinggi' : null} nadaPil="tinggi" />
        <KotakAngka label="Pernah batal" nilai={num(J.pernahBatal)} sub={`${pct((J.pernahBatal / J.pelanggan) * 100)} pelanggan`} />
      </div>

      <div className="g-baris-panel">
        <Panel className="g-sempit" judul="Tangga loyalitas" meta={`${num(J.pembeli)} pembeli`}>
          <div className="g-daftar">
            {tangga.map((t) => (
              <BarisBatang key={t.kunci} nama={t.nama} nilai={num(t.n)} persen={(t.n / maksTangga) * 100} sub={pct(porsi(t.n))} />
            ))}
          </div>
          <Kesimpulan>{pct(porsi(lagi))} pembeli membeli lagi di periode ini; sisanya baru sekali.</Kesimpulan>
        </Panel>
        <Panel className="g-lebar" judul="Pelanggan per toko">
          <div className="table-wrap">
            <table className="g-tabel" style={{ minWidth: 520 }}>
              <thead><tr><th>Toko</th><th className="k">Pelanggan</th><th className="k">Beli lagi</th>
                <th className="k">Pesanan/pelanggan</th><th className="k">Nilai/pelanggan</th><th className="k">Batal</th></tr></thead>
              <tbody>
                {perToko.map((t) => (
                  <tr key={t.nama}>
                    <td>{t.nama}</td><td className="k">{num(t.pelanggan)}</td>
                    <td className="k">{pct(t.pembeli ? (t.bisaLagi / t.pembeli) * 100 : 0)}</td>
                    <td className="k">{desimal(t.pesananPer)}</td>
                    <td className="k">{rpRingkas(t.nilaiPer)}</td>
                    <td className="k" style={t.tingkatBatal > 10 ? { color: 'var(--neg)' } : undefined}>{pct(t.tingkatBatal)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      </div>

      <div className="g-baris-panel">
        <Panel className="g-lebar" judul="Jenis pembeli teratas" meta="frekuensi × nilai pesanan">
          <div className="pl-dua">
            <div>
              <h3 className="pl-sub">Borongan atau reseller</h3>
              {borongan.length ? borongan.map((r) => (
                <a key={r.pembeli_id + r.shop_id} className="pl-baris" href={`/pelanggan/${r.pembeli_id}`}>
                  <span><b>{nama(r)}</b><span className="g-sub"> · {r.toko}</span></span>
                  <span className="num">{rpRingkas(r.nilaiPesanan)}/pesanan · {desimal(r.qtyPesanan)} pcs</span>
                </a>
              )) : <p className="g-kosong">Tidak ada pembeli dengan nilai pesanan ≥ 3× median.</p>}
            </div>
            <div>
              <h3 className="pl-sub">Pelanggan setia</h3>
              {setia.length ? setia.map((r) => (
                <a key={r.pembeli_id + r.shop_id} className="pl-baris" href={`/pelanggan/${r.pembeli_id}`}>
                  <span><b>{nama(r)}</b><span className="g-sub"> · {r.toko}</span></span>
                  <span className="num">{num(r.sah)} pesanan · {rpRingkas(r.belanja)}</span>
                </a>
              )) : <p className="g-kosong">Belum ada pembeli dengan 5 pesanan atau lebih di periode ini.</p>}
            </div>
          </div>
          <p className="g-ket">Borongan: nilai per pesanan ≥ 3× median ({rpRingkas(a.ambang.medianNilai)}) atau rata-rata ≥ 5 pcs per pesanan.</p>
        </Panel>
        <Panel className="g-sempit" judul="Pembeli rawan batal" meta={<a href="/pelanggan?tab=batal">lihat semua</a>}>
          {rawan.length ? rawan.slice(0, 8).map((r) => (
            <a key={r.pembeli_id + r.shop_id} className="pl-baris" href={`/pelanggan/${r.pembeli_id}`}>
              <span><b>{nama(r)}</b><span className="g-sub"> · {r.toko}</span></span>
              <span style={{ color: 'var(--neg)' }}>{num(r.batal)}/{num(r.pesanan)} · {pct((r.batal / r.pesanan) * 100)}</span>
            </a>
          )) : <p className="g-kosong">Tidak ada pembeli yang batal 2 kali atau lebih di periode ini.</p>}
          <Kesimpulan>Ditandai bila batal ≥ 2 kali atau ≥ 30% pesanannya. Konfirmasi lewat chat sebelum kirim COD.</Kesimpulan>
        </Panel>
      </div>

      <div className="g-baris-panel">
        <Panel className="g-lebar" judul="Strategi per segmen" meta="target awal, ubah sesuai keputusan tim">
          <div className="table-wrap">
            <table className="g-tabel" style={{ minWidth: 560 }}>
              <thead><tr><th>Segmen</th><th className="k">Sekarang</th><th>Target</th><th>Langkah</th></tr></thead>
              <tbody>
                {segmen.map((s) => (
                  <tr key={s.nama}>
                    <td>{s.nama}</td>
                    <td className="k">{num(s.n)} · {pct(s.persenDari ? (s.n / s.persenDari) * 100 : porsi(s.n))}</td>
                    <td>{s.target}</td><td className="g-sub">{s.cara}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
        <Panel className="g-sempit" judul="Mutu data pelanggan">
          <div className="g-daftar" style={{ gap: 10 }}>
            <div className="g-baris-atas"><span>Nomor HP tersamar</span><b>{num(mutu.tersamar)}</b></div>
            <div className="g-baris-atas"><span>Kemungkinan pelanggan ganda</span><b>{num(mutu.ganda)}</b></div>
          </div>
          <p className="g-ket">Shopee menyamarkan nomor dan alamat; Segawe tidak mencoba membukanya. Ganda berarti username yang sama muncul
            di lebih dari satu toko; tetap dihitung terpisah karena akunnya per toko.</p>
        </Panel>
      </div>
    </div>
  );
}

/** Lencana label otomatis di daftar pelanggan. */
export function LabelPelanggan({ label = [] }) {
  return (<>
    {label.includes('besar') && <Pil nada="info">Pembelanja besar</Pil>}
    {label.includes('borongan') && <Pil nada="sedang">Borongan</Pil>}
    {label.includes('rawan') && <Pil nada="tinggi">Rawan batal</Pil>}
  </>);
}
