'use client';
import { useMemo, useState } from 'react';

const rp = (n) => (Number.isFinite(n) ? `Rp ${Math.round(n).toLocaleString('id-ID')}` : '—');
const angka = (s) => Number(String(s).replace(/[^\d,.-]/g, '').replace(/\./g, '').replace(',', '.')) || 0;
const persen = (n, d = 1) => (Number.isFinite(n) ? `${n.toLocaleString('id-ID', { maximumFractionDigits: d })}%` : '—');

function Isian({ id, label, nilai, ubah, akhiran, bantuan }) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="kh-isian">
        <input id={id} inputMode="decimal" value={nilai} onChange={(e) => ubah(e.target.value)} autoComplete="off" />
        {akhiran && <span>{akhiran}</span>}
      </div>
      {bantuan && <span className="g-sub">{bantuan}</span>}
    </div>
  );
}

export default function Kalkulator({ tarif, sku }) {
  const [mp, setMp] = useState(tarif.shopee ? 'shopee' : 'tiktok');
  const [skuId, setSkuId] = useState('');
  const [hpp, setHpp] = useState('');
  const [harga, setHarga] = useState('');
  const [pot, setPot] = useState(tarif.shopee ? String(tarif.shopee.nilai.toFixed(1)).replace('.', ',') : '20');
  const [iklan, setIklan] = useState('10');
  const [lain, setLain] = useState('0');
  const [target, setTarget] = useState('10');

  function pilihMp(x) {
    setMp(x);
    if (tarif[x]) setPot(String(tarif[x].nilai.toFixed(1)).replace('.', ','));
  }
  function pilihSku(id) {
    setSkuId(id);
    const s = sku.find((x) => x.id === id);
    if (s) setHpp(String(Math.round(s.hpp)));
  }

  const h = useMemo(() => {
    const H = angka(harga), M = angka(hpp), P = angka(pot) / 100, I = angka(iklan) / 100,
          L = angka(lain), T = angka(target) / 100;
    const potongan = H * P;
    const biayaIklan = H * I;
    const laba = H - potongan - biayaIklan - M - L;
    const margin = H ? (laba / H) * 100 : NaN;
    const sisaTanpaIklan = H - potongan - M - L;
    const pembagiTarget = 1 - P - I - T;
    const pembagiImpas = 1 - P - I;
    return {
      potongan, biayaIklan, laba, margin,
      hargaTarget: pembagiTarget > 0 ? (M + L) / pembagiTarget : NaN,
      hargaImpas: pembagiImpas > 0 ? (M + L) / pembagiImpas : NaN,
      roasImpas: sisaTanpaIklan > 0 ? H / sisaTanpaIklan : NaN,
      siap: H > 0,
    };
  }, [harga, hpp, pot, iklan, lain, target]);

  const nilaiMargin = !h.siap ? null : h.margin < 0 ? ['Rugi', 'b-neg'] : h.margin < 5 ? ['Tipis', 'b-warn'] : h.margin < 15 ? ['Cukup', 'b-info'] : ['Sehat', 'b-pos'];

  return (
    <div className="g-baris-panel">
      <section className="g-panel g-sempit" aria-labelledby="kh-isi">
        <div className="g-panel-kepala"><h2 id="kh-isi">Masukan</h2></div>
        <div className="filter-vals" role="group" aria-label="Marketplace">
          {[['shopee', 'Shopee'], ['tiktok', 'TikTok']].map(([k, l]) => (
            <button key={k} type="button" className="chip" aria-pressed={mp === k} onClick={() => pilihMp(k)}>{l}</button>
          ))}
        </div>
        {sku.length > 0 && (
          <div className="field">
            <label htmlFor="kh-sku">Ambil HPP dari Master SKU (opsional)</label>
            <select id="kh-sku" value={skuId} onChange={(e) => pilihSku(e.target.value)}>
              <option value="">Isi HPP sendiri</option>
              {sku.map((s) => <option key={s.id} value={s.id}>{s.kode} · {s.nama}</option>)}
            </select>
          </div>
        )}
        <Isian id="kh-hpp" label="HPP per unit" nilai={hpp} ubah={setHpp} akhiran="Rp" />
        <Isian id="kh-harga" label="Harga jual setelah diskon" nilai={harga} ubah={setHarga} akhiran="Rp"
               bantuan="Harga yang dibayar pembeli sebelum voucher marketplace" />
        <Isian id="kh-pot" label="Potongan marketplace" nilai={pot} ubah={setPot} akhiran="%"
               bantuan={tarif[mp] ? `${tarif[mp].asal}: ${persen(tarif[mp].nilai)}` : 'Belum ada data terukur'} />
        <Isian id="kh-iklan" label="Iklan per penjualan" nilai={iklan} ubah={setIklan} akhiran="%"
               bantuan="Biaya iklan dibagi omzet (1 ÷ ROAS)" />
        <Isian id="kh-lain" label="Biaya lain per unit" nilai={lain} ubah={setLain} akhiran="Rp"
               bantuan="Packing, bonus, ongkir yang ditanggung toko" />
        <Isian id="kh-target" label="Target margin bersih" nilai={target} ubah={setTarget} akhiran="%" />
      </section>

      <section className="g-panel g-lebar" aria-labelledby="kh-hasil" aria-live="polite">
        <div className="g-panel-kepala"><h2 id="kh-hasil">Hasil per unit</h2>
          {nilaiMargin && <span className={'badge ' + nilaiMargin[1]} style={{ marginLeft: 'auto' }}>{nilaiMargin[0]}</span>}
        </div>
        {!h.siap ? (
          <p className="g-kosong">Isi harga jual untuk melihat laba per unit.</p>
        ) : (
          <>
            <div className="g-kotak-grup">
              <div className="g-kotak"><span className="g-label">Laba bersih</span>
                <span className="g-nilai num" style={{ color: h.laba < 0 ? 'var(--neg)' : 'var(--pos)' }}>{rp(h.laba)}</span>
                <span className="g-sub">margin {persen(h.margin)}</span></div>
              <div className="g-kotak"><span className="g-label">Harga untuk target</span>
                <span className="g-nilai num">{rp(h.hargaTarget)}</span>
                <span className="g-sub">margin {target || 0}% setelah semua biaya</span></div>
              <div className="g-kotak"><span className="g-label">Harga impas</span>
                <span className="g-nilai num">{rp(h.hargaImpas)}</span>
                <span className="g-sub">laba nol</span></div>
              <div className="g-kotak"><span className="g-label">ROAS minimal</span>
                <span className="g-nilai num">{Number.isFinite(h.roasImpas) ? `${h.roasImpas.toLocaleString('id-ID', { maximumFractionDigits: 1 })}×` : '—'}</span>
                <span className="g-sub">di bawah ini iklan membuat rugi</span></div>
            </div>
            <table className="g-tabel">
              <tbody>
                <tr><td>Harga jual</td><td className="k">{rp(angka(harga))}</td></tr>
                <tr><td>Potongan marketplace ({pot || 0}%)</td><td className="k">− {rp(h.potongan)}</td></tr>
                <tr><td>Iklan ({iklan || 0}%)</td><td className="k">− {rp(h.biayaIklan)}</td></tr>
                <tr><td>HPP</td><td className="k">− {rp(angka(hpp))}</td></tr>
                <tr><td>Biaya lain</td><td className="k">− {rp(angka(lain))}</td></tr>
                <tr><td><b>Laba bersih per unit</b></td>
                  <td className="k" style={{ fontWeight: 600, color: h.laba < 0 ? 'var(--neg)' : undefined }}>{rp(h.laba)}</td></tr>
              </tbody>
            </table>
            <p className="g-ket">Belum termasuk beban operasional bulanan (gaji, sewa). Tidak ada yang disimpan dari halaman ini.</p>
          </>
        )}
      </section>
    </div>
  );
}
