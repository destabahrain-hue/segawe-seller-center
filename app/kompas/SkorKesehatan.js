import { Panel, KotakAngka, Pil } from '../Gurita';
import { Kesimpulan, Tindakan, Arah } from '../Analitik';
import { jumlah, ringkasPer, huruf, NILAI_HURUF, arah, kelompokPerbaikan } from '@/lib/analitik-hitung';
import { rpRingkas, num, pct } from '@/lib/fmt';

/** Ukuran per periode yang dipakai skor, 12 angka kunci, dan alarm. */
function ukur(rows, rowsLalu, dos) {
  const J = jumlah(rows), L = jumlah(rowsLalu);
  const top = (kunci) => {
    const xs = ringkasPer(rows, kunci);
    return J.omzet && xs[0] ? (xs[0].omzet / J.omzet) * 100 : 0;
  };
  const perPembeli = new Map();
  for (const r of rows) if (!r.batal && r.pembeli_id) {
    const k = r.mp + r.shop_id + r.pembeli_id;
    if (!perPembeli.has(k)) perPembeli.set(k, new Set());
    perPembeli.get(k).add(r.oid);
  }
  const batalOid = new Map();
  for (const r of rows) if (r.batal) batalOid.set(r.mp + r.oid, r);
  const cegah = [...batalOid.values()].filter((r) => kelompokPerbaikan(r.alasan, r.mp).kelompok === 'Bisa dicegah toko').length;
  return {
    J,
    tumbuhOmzet: arah(J.omzet, L.omzet), tumbuhPesanan: arah(J.pesanan, L.pesanan),
    marginSisa: J.marginSisa, marginKotor: J.marginKotor, potongan: J.persenPotongan,
    topProduk: top((r) => r.produk), topToko: top((r) => r.kunciToko), topMp: top((r) => r.mp),
    ulang: perPembeli.size ? ([...perPembeli.values()].filter((s) => s.size >= 2).length / perPembeli.size) * 100 : 0,
    retur: J.tingkatRetur, batal: J.tingkatBatal, cegah: J.batal ? (cegah / J.batal) * 100 : 0,
    hpp: J.hppLengkap * 100,
    stokHabis: dos ? dos.filter((b) => b.status === 'habis' && Number(b.jual30) > 0).length : null,
  };
}

/** Enam pilar; tiap ukuran: [label, kunci, ambang A/B/C, makin kecil makin baik, format]. */
const PILAR = [
  ['Pertumbuhan', [['Pertumbuhan omzet', 'tumbuhOmzet', [10, 0, -10], false, pct], ['Pertumbuhan pesanan', 'tumbuhPesanan', [10, 0, -10], false, pct]]],
  ['Profitabilitas', [['Margin setelah potongan & HPP', 'marginSisa', [25, 15, 5], false, pct], ['Margin kotor', 'marginKotor', [45, 35, 25], false, pct],
                      ['Potongan marketplace', 'potongan', [15, 20, 25], true, pct]]],
  ['Diversifikasi', [['Porsi produk terbesar', 'topProduk', [20, 35, 50], true, pct], ['Porsi toko terbesar', 'topToko', [30, 45, 60], true, pct],
                     ['Porsi marketplace terbesar', 'topMp', [60, 75, 90], true, pct]]],
  ['Pelanggan dan Layanan', [['Pembeli ulang', 'ulang', [10, 6, 3], false, pct], ['Tingkat retur', 'retur', [2, 4, 6], true, pct]]],
  ['Operasional', [['Tingkat batal', 'batal', [8, 12, 18], true, pct], ['Batal yang bisa dicegah', 'cegah', [5, 10, 20], true, pct]]],
  ['Produk dan Stok', [['HPP lengkap', 'hpp', [99, 95, 85], false, pct], ['SKU laku yang stoknya habis', 'stokHabis', [0, 2, 5], true, num]]],
];
const BELUM = ['Respons chat', 'Rating toko', 'Poin penalti'];

/**
 * Skor kesehatan dan blok perluasan Kompas Bisnis (ANALITIK.md nomor 13).
 * Ukuran dari Kesehatan Toko Shopee belum tersedia dan dikeluarkan dari skor.
 */
export default function SkorKesehatan({ p0, p1, p2, dos, label, terbuka, kode }) {
  const u = [ukur(p0, p1, dos), ukur(p1, p2, null), ukur(p2, [], null)];
  if (!u[0].J.pesananSemua) return null;
  const pilar = PILAR.map(([nama, ukuran]) => {
    const isi = ukuran.map(([l, key, amb, rendah, f]) => ({ l, key, f, v: u[0][key], h: huruf(u[0][key], amb, rendah),
      tren: [u[2][key], u[1][key], u[0][key]], amb, rendah }));
    const dinilai = isi.filter((x) => x.h);
    const skor = dinilai.length ? Math.round(dinilai.reduce((s, x) => s + NILAI_HURUF[x.h], 0) / dinilai.length) : null;
    return { nama, isi, skor, h: skor === null ? null : skor >= 88 ? 'A' : skor >= 63 ? 'B' : skor >= 38 ? 'C' : 'D' };
  });
  const dinilai = pilar.filter((p) => p.skor !== null);
  const total = Math.round(dinilai.reduce((s, p) => s + p.skor, 0) / dinilai.length);
  const semuaUkuran = pilar.flatMap((p) => p.isi.map((x) => ({ ...x, pilar: p.nama }))).filter((x) => x.h);
  const terburuk = [...semuaUkuran].sort((a, b) => NILAI_HURUF[a.h] - NILAI_HURUF[b.h]);
  const J = u[0].J;
  const ringkas = `Omzet ${rpRingkas(J.omzet)} (${u[0].tumbuhOmzet === null ? 'tanpa pembanding' : `${u[0].tumbuhOmzet >= 0 ? 'naik' : 'turun'} ${pct(Math.abs(u[0].tumbuhOmzet))}`}), sisa setelah potongan dan HPP ${rpRingkas(J.sisa)} (${pct(J.marginSisa)}); kelemahan terbesar: ${terburuk[0]?.l.toLowerCase() || '—'}.`;

  const PENANGGUNG = { Pertumbuhan: 'Pemasaran', Profitabilitas: 'Pemilik', Diversifikasi: 'Pemasaran', 'Pelanggan dan Layanan': 'CS',
                       Operasional: 'Gudang', 'Produk dan Stok': 'Gudang / admin produk' };
  const keputusan = terburuk.filter((x) => x.h === 'D' || x.h === 'C').slice(0, 3).map((x) => ({
    kunci: `kompas:${x.key}:${kode}`, judul: `${x.l}: naikkan ke huruf B`, isi: `Pilar ${x.pilar}. Penanggung jawab: ${PENANGGUNG[x.pilar]}.`,
    sekarang: x.f(x.v), target: `${x.rendah ? '≤' : '≥'} ${x.f(x.amb[1])}`,
  }));
  const KUNCI12 = [['Omzet', (z) => z.J.omzet, rpRingkas], ['Pesanan', (z) => z.J.pesanan, num], ['Nilai/pesanan', (z) => z.J.rataPesanan, rpRingkas],
    ['Potongan', (z) => z.potongan, pct], ['HPP', (z) => z.J.hpp, rpRingkas], ['Sisa', (z) => z.J.sisa, rpRingkas],
    ['Margin sisa', (z) => z.marginSisa, pct], ['Batal', (z) => z.batal, pct], ['Retur', (z) => z.retur, pct],
    ['Pembeli ulang', (z) => z.ulang, pct], ['Produk terbesar', (z) => z.topProduk, pct], ['Toko terbesar', (z) => z.topToko, pct]];
  const laju = J.omzet;
  const proyeksi = [['Hemat', 0.9], ['Normal', 1], ['Promo', 1.2]].map(([n, f]) => [n, laju * f]);
  const efekBatal = Math.max(J.tingkatBatal - 10, 0) / 100 * J.kotor;
  const RISIKO = [
    ['Satu marketplace berhenti atau kena sanksi', u[0].topMp >= 75 ? 'sedang' : 'rendah', u[0].topMp >= 75 ? 'tinggi' : 'sedang'],
    ['Produk teratas kehabisan stok', (u[0].stokHabis || 0) > 0 ? 'tinggi' : 'sedang', u[0].topProduk >= 30 ? 'tinggi' : 'sedang'],
    ['Margin tergerus potongan dan iklan', u[0].potongan >= 20 ? 'tinggi' : 'sedang', u[0].marginSisa < 10 ? 'tinggi' : 'sedang'],
    ['Batal dan retur naik', u[0].batal >= 12 ? 'tinggi' : 'sedang', 'sedang'],
  ];
  const ALARM = [['Tingkat batal', u[0].batal, 15, true, pct, 'Gudang'], ['Margin sisa', u[0].marginSisa, 10, false, pct, 'Pemilik'],
    ['Porsi produk terbesar', u[0].topProduk, 40, true, pct, 'Pemasaran'], ['Tingkat retur', u[0].retur, 5, true, pct, 'CS'],
    ['Potongan marketplace', u[0].potongan, 22, true, pct, 'Pemilik']];
  const PANDUAN = [['Batal > 15%', 'Cek stok sebelum Pack, ganti kurir dengan gagal kirim tinggi, konfirmasi COD.'],
    ['Margin sisa < 10%', 'Naikkan harga produk bocor, hentikan iklan dengan ROAS di bawah ROAS minimal (Kalkulator Harga).'],
    ['Produk terbesar > 40%', 'Dorong 5 produk berikutnya lewat bundling dan iklan.'],
    ['Retur > 5%', 'Perbaiki packing dan cocokkan SKU saat Scan & Kirim.'],
    ['Omzet turun 2 periode', 'Bandingkan iklan, stok produk terlaris, dan harga pesaing.']];
  const pilarLemah = [...pilar].filter((p) => p.skor !== null).sort((a, b) => a.skor - b.skor);

  return (
    <>
      <Panel>
        <div style={{ display: 'flex', gap: 20, alignItems: 'center', flexWrap: 'wrap' }}>
          <div className="g-cincin" style={{ '--p': total }} role="img" aria-label={`Skor kesehatan ${total} dari 100`}><span>{total}</span></div>
          <div style={{ flex: '1 1 320px', minWidth: 0 }}>
            <div style={{ fontWeight: 600, fontSize: 15 }}>Skor kesehatan bisnis: {total} / 100</div>
            <p className="g-ket" style={{ fontSize: 12.5 }}>{label}. {ringkas}</p>
            <p className="g-ket">Belum tersedia dan tidak ikut dihitung: {BELUM.join(', ')} (butuh endpoint Kesehatan Toko Shopee yang belum diuji).</p>
          </div>
        </div>
        <div className="g-kotak-grup" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))' }}>
          {pilar.map((p) => (
            <div key={p.nama} className="g-kotak"><span className="g-label">{p.nama}</span>
              <span style={{ display: 'flex', gap: 8, alignItems: 'center' }}>{p.h && <span className={'a-huruf ' + p.h}>{p.h}</span>}<b className="num">{p.skor ?? '—'}</b></span></div>
          ))}
        </div>
      </Panel>

      <Panel judul="3 Keputusan Terpenting Minggu Ini" meta="dari ukuran terburuk">
        <Tindakan daftar={keputusan} sumber="kompas-bisnis" terbuka={terbuka} />
      </Panel>

      <Panel judul="12 Angka Kunci" meta="dua periode lalu → periode lalu → sekarang">
        <div className="g-kotak-grup" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(170px,1fr))' }}>
          {KUNCI12.map(([l, f, fmt]) => (
            <KotakAngka key={l} label={l} nilai={fmt(f(u[0]))} sub={`${fmt(f(u[2]))} → ${fmt(f(u[1]))}`} />
          ))}
        </div>
      </Panel>

      <Panel judul="Bedah Pilar" meta="ukuran × 3 periode × batas sehat × huruf">
        <div className="table-wrap">
          <table className="g-tabel" style={{ minWidth: 720 }}>
            <thead><tr><th>Pilar</th><th>Ukuran</th><th className="k">2 periode lalu</th><th className="k">Periode lalu</th><th className="k">Sekarang</th><th className="k">Batas sehat</th><th className="k">Huruf</th></tr></thead>
            <tbody>
              {pilar.flatMap((p) => p.isi.map((x, i) => (
                <tr key={p.nama + x.l}>
                  <td>{i === 0 ? <b>{p.nama}</b> : ''}</td><td>{x.l}</td>
                  {x.tren.map((v, j) => <td key={j} className="k">{v === null || v === undefined ? '—' : x.f(v)}</td>)}
                  <td className="k">{x.rendah ? '≤' : '≥'} {x.f(x.amb[1])}</td>
                  <td className="k">{x.h ? <span className={'a-huruf ' + x.h}>{x.h}</span> : '—'}</td>
                </tr>
              )))}
              {BELUM.map((b) => <tr key={b}><td /><td>{b}</td><td colSpan={5} className="t-mute">Belum tersedia</td></tr>)}
            </tbody>
          </table>
        </div>
      </Panel>

      <div className="g-baris-panel">
        <Panel className="g-sempit" judul="Proyeksi Periode Depan" meta="dari laju periode ini">
          <div className="g-daftar" style={{ gap: 6 }}>
            {proyeksi.map(([n, v]) => <div key={n} className="g-baris-atas"><span>{n}</span><b>{rpRingkas(v)}</b></div>)}
            <div className="g-baris-atas"><span>+ batal turun ke 10%</span><b>+{rpRingkas(efekBatal)}</b></div>
          </div>
          <Kesimpulan>Bukan cuma omzet: dari {rpRingkas(J.omzet)}, sisa setelah potongan dan HPP {rpRingkas(J.sisa)} ({pct(J.marginSisa)}), belum dikurangi iklan.</Kesimpulan>
        </Panel>
        <Panel className="g-lebar" judul="Peta Risiko" meta="kemungkinan × dampak">
          <div className="table-wrap">
            <table className="g-tabel">
              <thead><tr><th>Risiko</th><th>Kemungkinan</th><th>Dampak</th></tr></thead>
              <tbody>{RISIKO.map(([r, k, d]) => <tr key={r}><td>{r}</td><td><Pil nada={k === 'tinggi' ? 'tinggi' : k === 'sedang' ? 'sedang' : 'aman'}>{k}</Pil></td>
                <td><Pil nada={d === 'tinggi' ? 'tinggi' : 'sedang'}>{d}</Pil></td></tr>)}</tbody>
            </table>
          </div>
        </Panel>
      </div>

      <div className="g-baris-panel">
        <Panel className="g-lebar" judul="Alarm Ambang">
          <div className="table-wrap">
            <table className="g-tabel">
              <thead><tr><th>Ukuran</th><th className="k">Sekarang</th><th className="k">Ambang</th><th>Status</th><th>Penanggung jawab</th></tr></thead>
              <tbody>{ALARM.map(([l, v, a, rendah, f, pj]) => {
                const bunyi = rendah ? v > a : v < a;
                return <tr key={l}><td>{l}</td><td className="k">{f(v)}</td><td className="k">{rendah ? '>' : '<'} {f(a)}</td>
                  <td>{bunyi ? <Pil nada="tinggi">Berbunyi</Pil> : <Pil nada="aman">Aman</Pil>}</td><td>{pj}</td></tr>;
              })}</tbody>
            </table>
          </div>
        </Panel>
        <Panel className="g-sempit" judul="Kalau Angkanya Begini">
          <div className="g-daftar" style={{ gap: 8 }}>
            {PANDUAN.map(([a, b]) => <div key={a}><b style={{ fontSize: 12.5 }}>{a}</b><div className="g-sub">{b}</div></div>)}
          </div>
        </Panel>
      </div>

      <Panel judul="Peta Jalan 90 Hari" meta="dari pilar terlemah">
        <div className="a-kartu-grup">
          {[['Hari 1–30', pilarLemah[0]], ['Hari 31–60', pilarLemah[1]], ['Hari 61–90', pilarLemah[2]]].map(([w, p]) => p && (
            <div key={w} className="g-daftar" style={{ gap: 4 }}>
              <b>{w} · {p.nama}</b>
              {p.isi.filter((x) => x.h && x.h !== 'A').map((x) => (
                <span key={x.l} className="g-sub">{x.l}: {x.f(x.v)} → {x.rendah ? '≤' : '≥'} {x.f(x.amb[1])}</span>
              ))}
              {!p.isi.some((x) => x.h && x.h !== 'A') && <span className="g-sub">Pertahankan; semua ukuran sudah A.</span>}
            </div>
          ))}
        </div>
      </Panel>
    </>
  );
}
