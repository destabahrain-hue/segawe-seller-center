'use client';
import { useState } from 'react';

/**
 * Tombol balas ulasan.
 *
 * Dua langkah, sengaja: tulis → periksa → kirim. Balasan tampil publik di
 * halaman produk, hanya bisa sekali, dan tidak bisa diubah dari sini —
 * jadi salah ketik atau salah ulasan harus tertangkap SEBELUM terkirim.
 *
 * Semua handler dibungkus panah. Fungsi berparameter yang dipasang
 * langsung sebagai onClick menerima objek event React sebagai argumennya.
 */
const MAKS = 500;

export default function Balas({ shopId, commentId, toko }) {
  const [buka, setBuka] = useState(false);
  const [teks, setTeks] = useState('');
  const [periksa, setPeriksa] = useState(false);
  const [sibuk, setSibuk] = useState(false);
  const [err, setErr] = useState('');
  const [terkirim, setTerkirim] = useState(null);

  const isi = teks.trim();
  const panjang = [...isi].length;
  const lewat = panjang > MAKS;

  async function kirim() {
    setSibuk(true); setErr('');
    try {
      const r = await fetch('/api/ulasan/balas', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ shop_id: String(shopId), comment_id: String(commentId), teks: isi }),
      });
      const mentah = await r.text();
      let j;
      try { j = JSON.parse(mentah); }
      catch { throw new Error(`Balasan server tidak terbaca (HTTP ${r.status}). `
        + 'Periksa di Seller Centre apakah balasannya terkirim sebelum mencoba lagi.'); }
      if (!j.ok) throw new Error(j.error || 'Gagal mengirim balasan');
      setTerkirim(isi);
    } catch (e) { setErr(e.message); setPeriksa(false); }
    finally { setSibuk(false); }
  }

  const kotak = { marginTop: 8, padding: '8px 10px', borderRadius: 8,
                  background: 'var(--surface-sunken)', border: '1px solid var(--line)' };
  const label = { fontSize: 10, fontWeight: 800, letterSpacing: '.08em',
                  textTransform: 'uppercase', color: 'var(--ink-300)' };

  if (terkirim) {
    return (
      <div style={kotak}>
        <div style={label}>Balasan toko · baru saja terkirim</div>
        <div style={{ fontSize: 12.5, lineHeight: 1.5, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
          {terkirim}</div>
      </div>
    );
  }

  if (!buka) {
    return (
      <div style={{ marginTop: 8 }}>
        <button className="btn btn-sm" onClick={() => setBuka(true)}>Balas ulasan</button>
      </div>
    );
  }

  return (
    <div style={kotak}>
      <div style={label}>Balas sebagai {toko || 'toko'}</div>
      {periksa ? (
        <div style={{ fontSize: 12.5, lineHeight: 1.5, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere',
                      margin: '6px 0' }}>{isi}</div>
      ) : (
        <textarea value={teks} onChange={(e) => setTeks(e.target.value)} rows={3} autoFocus
                  placeholder="Tulis balasan untuk pembeli…" aria-label="Isi balasan"
                  style={{ width: '100%', margin: '6px 0', resize: 'vertical', fontSize: 13 }} />
      )}
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        {periksa ? (
          <>
            <button className="btn btn-sm btn-primary" disabled={sibuk} onClick={() => kirim()}>
              {sibuk ? 'Mengirim…' : 'Ya, kirim ke Shopee'}</button>
            <button className="btn btn-sm" disabled={sibuk} onClick={() => setPeriksa(false)}>Ubah lagi</button>
          </>
        ) : (
          <>
            <button className="btn btn-sm btn-primary" disabled={!isi || lewat}
                    onClick={() => { setErr(''); setPeriksa(true); }}>Periksa balasan</button>
            <button className="btn btn-sm" onClick={() => { setBuka(false); setErr(''); }}>Batal</button>
          </>
        )}
        <span className="t-mute" style={{ fontSize: 11.5, color: lewat ? 'var(--neg)' : undefined }}>
          {panjang}/{MAKS} huruf</span>
      </div>
      <div className="t-mute" style={{ fontSize: 11.5, marginTop: 6 }}>
        {periksa
          ? 'Setelah dikirim, balasan tampil publik di halaman produk dan tidak bisa diubah atau dihapus dari sini.'
          : 'Balasan tampil publik dan hanya bisa satu kali per ulasan.'}
      </div>
      {err && <div className="err" role="alert">{err}</div>}
    </div>
  );
}
