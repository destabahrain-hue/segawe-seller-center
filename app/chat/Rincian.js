'use client';
import { useState } from 'react';

/**
 * Tombol Rincian di panel Pesanan pembeli. Dibuka di tempat: kartu pesanan
 * berganti jadi status pengiriman (CSS .ch-ord:has(.ch-ord-rinci[open])),
 * halaman tetap di Chat. Shopee: riwayat perjalanan sudah ikut dari server.
 * TikTok: riwayat dimuat dari /api/chat/lacak saat pertama dibuka.
 */
const jam = (d) => (d ? new Date(d).toLocaleString('id-ID', { day: 'numeric', month: 'short', year: 'numeric',
  hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' }) : '—');

export default function Rincian({ tiktok = false, shopId, orderId, jejakAwal = [], atas, children }) {
  const [jejak, setJejak] = useState(Array.isArray(jejakAwal) ? jejakAwal : []);
  const [muat, setMuat] = useState(false);
  const [galat, setGalat] = useState('');
  const [sudah, setSudah] = useState(!tiktok);

  function buka(e) {
    if (e.currentTarget.open && !sudah && !muat) ambil();
  }

  async function ambil() {
    setMuat(true); setGalat('');
    try {
      const r = await fetch('/api/chat/lacak', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ shop_id: shopId, order_id: orderId }),
      });
      const j = await r.json().catch(() => ({ ok: false, error: `HTTP ${r.status}` }));
      if (j.ok) { setJejak(j.jejak || []); setSudah(true); if (j.pesan) setGalat(j.pesan); }
      else setGalat(j.error || 'Gagal memuat perjalanan paket');
    } catch (err) { setGalat(err.message); }
    setMuat(false);
  }

  return (
    <details className="ch-ord-rinci" onToggle={buka}>
      <summary className="btn btn-sm">
        <span className="ch-rinci-buka">Rincian</span><span className="ch-rinci-tutup">Kembali</span>
      </summary>
      <div className="ch-rinci-isi">
        {atas}
        {muat && <p className="ch-rinci-kosong">Memuat perjalanan paket…</p>}
        {!muat && jejak.length > 0 && (
          <ol className="ch-rinci-jejak">
            {jejak.map((t, i) => (
              <li key={i}><time>{jam(t.waktu)}</time><span>{t.catatan || t.status}</span></li>
            ))}
          </ol>
        )}
        {!muat && !jejak.length && (
          <p className="ch-rinci-kosong">
            {galat || (sudah ? 'Riwayat perjalanan paket belum tersedia.' : '')}
            {galat && tiktok && !String(galat).startsWith('Belum ada resi') && (
              <> <button type="button" className="ch-rinci-ulang" onClick={ambil}>Coba lagi</button></>
            )}
          </p>
        )}
        {children}
      </div>
    </details>
  );
}
