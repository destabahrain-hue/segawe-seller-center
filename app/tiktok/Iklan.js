'use client';
import { useState } from 'react';

/**
 * Biaya iklan TikTok (GMV Max) per hari.
 *
 * Sejak TikTok Ads terhubung, angkanya masuk otomatis dari API (label "API").
 * Input manual tetap bisa dipakai untuk hari yang belum ada angka API-nya
 * (label "manual"). Mengisi manual di hari yang sudah ber-API tidak menimpa
 * angka API — ketikannya disimpan dan ditampilkan sebagai catatan.
 */
function hariIniWib() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());
}

const rupiah = (n) => Number(n || 0).toLocaleString('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 });

export default function Iklan({ shopId, baris }) {
  const [hari, setHari] = useState(hariIniWib());
  const [biaya, setBiaya] = useState('');
  const [sibuk, setSibuk] = useState(false);
  const [err, setErr] = useState('');
  const [buka, setBuka] = useState(false);

  async function simpan() {
    setSibuk(true); setErr('');
    const r = await fetch('/api/tiktok/iklan', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ shop_id: shopId, hari, biaya: Number(biaya) || 0 }),
    });
    const j = await r.json().catch(() => ({}));
    setSibuk(false);
    if (!j.ok) return setErr(j.error || 'Gagal menyimpan');
    if (j.sumber === 'api') {
      setErr('Tersimpan sebagai catatan manual. Hari ini sudah punya angka API, dan angka API yang dipakai laporan.');
      setTimeout(() => location.reload(), 1800);
    } else location.reload();
  }

  const daftar = baris || [];
  const total = daftar.reduce((a, b) => a + Number(b.biaya || 0), 0);
  const nApi = daftar.filter((b) => b.sumber === 'api').length;
  return (
    <div style={{ display: 'grid', gap: 8 }}>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <span className="t-mute" style={{ fontSize: 12.5 }}>Biaya iklan manual:</span>
        <input type="date" value={hari} onChange={(e) => setHari(e.target.value)}
               max={hariIniWib()} style={{ minHeight: 32, fontSize: 12.5 }} />
        <input type="number" value={biaya} onChange={(e) => setBiaya(e.target.value)}
               placeholder="rupiah hari itu" style={{ minHeight: 32, width: 150, fontSize: 12.5 }} />
        <button className="btn btn-sm" disabled={sibuk || !biaya} onClick={simpan}>
          {sibuk ? '…' : 'Simpan'}
        </button>
        {daftar.length > 0 && (
          <button className="btn btn-sm btn-ghost" onClick={() => setBuka(!buka)} style={{ fontSize: 12 }}>
            {daftar.length} hari terisi ({nApi} API, {daftar.length - nApi} manual) · total {rupiah(total)} {buka ? '▲' : '▼'}
          </button>
        )}
        {err && <span className="err" style={{ fontSize: 12.5 }}>{err}</span>}
      </div>
      {buka && daftar.length > 0 && (
        <div className="table-wrap"><table>
          <thead><tr><th>Hari</th><th>Biaya dipakai</th><th>Sumber</th><th>Ketikan manual</th></tr></thead>
          <tbody>
            {daftar.slice(0, 31).map((b) => {
              const tgl = typeof b.day === 'string' ? b.day.slice(0, 10)
                : new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date(b.day));
              const manualBeda = b.sumber === 'api' && b.biaya_manual !== null && b.biaya_manual !== undefined;
              return (
                <tr key={tgl}>
                  <td className="mono">{tgl}</td>
                  <td className="t-num">{rupiah(b.biaya)}</td>
                  <td><span className={'badge ' + (b.sumber === 'api' ? 'b-pos' : 'b-mute')}>{b.sumber === 'api' ? 'API' : 'manual'}</span></td>
                  <td className="t-mute">{manualBeda ? `${rupiah(b.biaya_manual)} (tidak dipakai)` : '—'}</td>
                </tr>
              );
            })}
          </tbody>
        </table></div>
      )}
    </div>
  );
}
