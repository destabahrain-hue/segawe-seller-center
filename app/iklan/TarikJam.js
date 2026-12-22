'use client';
import { useEffect, useRef, useState } from 'react';

/**
 * Tombol tarik performa per jam. Penarikannya berjalan di latar server
 * (app/api/iklan-jam/route.js); tombol ini memulai lalu memantau tiap 4
 * detik sampai selesai, kemudian memuat ulang halaman.
 */
async function bacaJson(r) {
  const teks = await r.text();
  try { return JSON.parse(teks); }
  catch {
    throw new Error(r.status >= 500
      ? `Server sedang sibuk atau terputus (HTTP ${r.status}). Coba lagi sebentar lagi.`
      : `Balasan server tidak terbaca (HTTP ${r.status}).`);
  }
}

export default function TarikJam() {
  const [hari, setHari] = useState(7);
  const [sibuk, setSibuk] = useState(false);
  const [pesan, setPesan] = useState('');
  const [err, setErr] = useState('');
  const pantau = useRef(null);

  function berhentiPantau() {
    if (pantau.current) { clearInterval(pantau.current); pantau.current = null; }
  }

  function mulaiPantau() {
    berhentiPantau();
    const awal = Date.now();
    pantau.current = setInterval(async () => {
      try {
        const j = await fetch('/api/iklan-jam', { cache: 'no-store' }).then(bacaJson);
        if (!j.ok) return;
        if (j.berjalan) {
          setPesan(`Sedang menarik data per jam di latar… ${Math.round((Date.now() - awal) / 1000)} detik`);
          return;
        }
        berhentiPantau();
        setSibuk(false);
        if (/^GAGAL/.test(j.catatan || '')) { setErr(j.catatan); return; }
        setPesan(j.catatan || 'Selesai.');
        setTimeout(() => location.reload(), 1500);
      } catch { /* sambungan sesaat putus — coba lagi di detik berikutnya */ }
    }, 4000);
  }

  useEffect(() => {
    fetch('/api/iklan-jam', { cache: 'no-store' }).then(bacaJson)
      .then((j) => {
        if (j.ok && j.berjalan) { setSibuk(true); setPesan('Sedang menarik data per jam di latar…'); mulaiPantau(); }
      })
      .catch(() => {});
    return berhentiPantau;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function jalan() {
    setSibuk(true); setErr(''); setPesan('');
    try {
      const j = await fetch('/api/iklan-jam', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ hari: Number(hari) }),
      }).then(bacaJson);
      if (!j.ok) { setErr(j.error || 'Gagal memulai'); setSibuk(false); return; }
      setPesan(j.sudahJalan ? 'Penarikan sudah berjalan — memantau…' : 'Penarikan dimulai — memantau…');
      mulaiPantau();
    } catch (e) { setErr(e.message); setSibuk(false); }
  }

  return (
    <div className="note" style={{ alignItems: 'center', flexWrap: 'wrap' }}>
      <div style={{ flex: 1, minWidth: 260 }}>
        <b>Data per jam ditarik sendiri tiap 30 menit</b> untuk hari ini dan kemarin.
        Untuk hari-hari sebelumnya, tarik sekali lewat tombol ini.
        {pesan && <div className="ok" style={{ marginTop: 6 }}>{pesan}</div>}
        {err && <div className="err" style={{ marginTop: 6, whiteSpace: 'pre-wrap' }}>{err}</div>}
      </div>
      <div className="form-row" style={{ gap: 6, alignItems: 'center' }}>
        <select value={hari} onChange={(e) => setHari(e.target.value)}
                aria-label="Rentang data per jam" style={{ minHeight: 30, fontSize: 12.5 }}>
          <option value={7}>7 hari</option>
          <option value={14}>14 hari</option>
          <option value={30}>30 hari</option>
        </select>
        <button className="btn btn-sm btn-primary" onClick={() => jalan()} disabled={sibuk}>
          {sibuk ? 'Menarik…' : 'Tarik data per jam'}
        </button>
      </div>
    </div>
  );
}
