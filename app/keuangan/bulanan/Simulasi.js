'use client';
import { useState } from 'react';

const rp = (n) => `Rp ${Math.round(n).toLocaleString('id-ID')}`;

/** Simulasi laba dari persen HPP, potongan, iklan, dan operasional. Tidak mengubah laporan. */
export default function Simulasi({ pendapatan, awal }) {
  const [p, setP] = useState(awal);
  const ubah = (k) => (e) => setP({ ...p, [k]: Number(e.target.value) });
  const biaya = (p.hpp + p.potongan + p.iklan + p.opex) / 100;
  const laba = pendapatan * (1 - biaya);
  const lalu = pendapatan * (1 - (awal.hpp + awal.potongan + awal.iklan + awal.opex) / 100);
  const POS = [['hpp', 'HPP'], ['potongan', 'Potongan marketplace'], ['iklan', 'Iklan'], ['opex', 'Beban operasional']];
  return (
    <div className="sim">
      <div className="sim-isi">
        {POS.map(([k, label]) => (
          <div key={k} className="field">
            <label htmlFor={`sim-${k}`}>{label}: <b>{p[k].toFixed(1)}%</b> dari pendapatan</label>
            <input id={`sim-${k}`} type="range" min="0" max="80" step="0.5" value={p[k]} onChange={ubah(k)} />
          </div>
        ))}
      </div>
      <div className="sim-hasil" role="status">
        <div className="g-label">Laba bersih simulasi</div>
        <div className="g-nilai num" style={{ color: laba < 0 ? 'var(--neg)' : 'var(--pos)' }}>{rp(laba)}</div>
        <div className="g-sub">margin {(pendapatan ? (laba / pendapatan) * 100 : 0).toFixed(1)}% · selisih {laba >= lalu ? '+' : '−'}{rp(Math.abs(laba - lalu))} dari laporan</div>
        <button type="button" className="btn btn-sm" onClick={() => setP(awal)}>Kembalikan ke angka laporan</button>
      </div>
    </div>
  );
}
