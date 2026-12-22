'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

const rp = (n) => (n === null || n === undefined ? '—' : `Rp ${Math.round(n).toLocaleString('id-ID')}`);

/** Ekspor HPP ke Excel, lalu impor balik: periksa dulu, baru simpan. */
export default function ImporHpp() {
  const router = useRouter();
  const [berkas, setBerkas] = useState(null);
  const [hasil, setHasil] = useState(null);
  const [sibuk, setSibuk] = useState(false);
  const [galat, setGalat] = useState('');

  async function kirim(mode) {
    if (!berkas) return;
    setSibuk(true); setGalat('');
    const fd = new FormData();
    fd.append('file', berkas);
    fd.append('mode', mode);
    try {
      const j = await fetch('/api/master-sku/hpp', { method: 'POST', body: fd }).then((r) => r.json());
      if (!j.ok) { setGalat(j.error || 'Gagal'); return; }
      setHasil(j);
      if (mode === 'simpan') { setBerkas(null); router.refresh(); }
    } catch { setGalat('Tidak bisa menghubungi server'); }
    finally { setSibuk(false); }
  }

  return (
    <div className="hpp-impor">
      <a className="btn btn-sm" href="/api/master-sku/hpp">Ekspor HPP (Excel)</a>
      <label className="btn btn-sm" htmlFor="hpp-berkas">{berkas ? berkas.name : 'Pilih berkas impor'}</label>
      <input id="hpp-berkas" type="file" accept=".xlsx,.xls,.csv" className="sr"
             onChange={(e) => { setBerkas(e.target.files?.[0] || null); setHasil(null); }} />
      <button type="button" className="btn btn-sm" disabled={!berkas || sibuk} onClick={() => kirim('periksa')}>
        {sibuk ? 'Membaca…' : 'Periksa'}</button>
      {galat && <span className="g-sub" style={{ color: 'var(--neg)' }} role="alert">{galat}</span>}
      {hasil && (
        <div className="hpp-hasil" role="status">
          {hasil.mode === 'simpan'
            ? <b>{hasil.ubah.length} HPP tersimpan sebagai riwayat baru.</b>
            : <b>{hasil.ubah.length} SKU akan diubah, {hasil.lewati.length} dilewati.</b>}
          {hasil.ubah.length > 0 && (
            <ul>{hasil.ubah.slice(0, 8).map((u) => <li key={u.kode}>{u.kode}: {rp(u.lama)} → {rp(u.baru)} mulai {u.berlaku}</li>)}
              {hasil.ubah.length > 8 && <li>dan {hasil.ubah.length - 8} lainnya</li>}</ul>
          )}
          {hasil.lewati.length > 0 && (
            <details><summary>Dilewati ({hasil.lewati.length})</summary>
              <ul>{hasil.lewati.slice(0, 30).map((l, i) => <li key={i}>{l.kode}: {l.sebab}</li>)}</ul></details>
          )}
          {hasil.mode === 'periksa' && hasil.ubah.length > 0 && (
            <button type="button" className="btn btn-sm btn-primary" disabled={sibuk} onClick={() => kirim('simpan')}>
              Simpan {hasil.ubah.length} HPP</button>
          )}
        </div>
      )}
    </div>
  );
}
