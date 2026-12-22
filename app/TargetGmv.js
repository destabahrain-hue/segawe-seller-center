'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

/** Isi atau ubah target omzet bulan berjalan. */
export default function TargetGmv({ bulan, nilai = null, boleh = false }) {
  const router = useRouter();
  const [buka, setBuka] = useState(false);
  const [isi, setIsi] = useState(nilai ? String(Math.round(nilai)) : '');
  const [sibuk, setSibuk] = useState(false);
  const [err, setErr] = useState('');

  if (!boleh) return null;

  async function simpan(e) {
    e.preventDefault();
    setSibuk(true); setErr('');
    try {
      const j = await fetch('/api/target', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bulan, nilai: Number(String(isi).replace(/\D/g, '')) }),
      }).then((r) => r.json());
      if (!j.ok) { setErr(j.error || 'Gagal menyimpan'); return; }
      setBuka(false);
      router.refresh();
    } catch { setErr('Tidak bisa menghubungi server'); }
    finally { setSibuk(false); }
  }

  if (!buka) {
    return (
      <button type="button" className="btn btn-sm" onClick={() => setBuka(true)}>
        {nilai ? 'Ubah target' : 'Isi target minimum'}
      </button>
    );
  }
  return (
    <form onSubmit={simpan} className="field" style={{ gap: 8 }}>
      <label htmlFor="target-gmv">Target omzet minimum bulan ini (Rp)</label>
      <input id="target-gmv" inputMode="numeric" autoComplete="off" value={isi}
             onChange={(e) => setIsi(e.target.value.replace(/[^\d.]/g, ''))}
             placeholder="mis. 2000000000" />
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button className="btn btn-sm btn-primary" disabled={sibuk || !isi}>
          {sibuk ? 'Menyimpan…' : 'Simpan target'}
        </button>
        <button type="button" className="btn btn-sm" onClick={() => setBuka(false)}>Batal</button>
      </div>
      {err && <p className="err" role="alert">{err}</p>}
    </form>
  );
}
