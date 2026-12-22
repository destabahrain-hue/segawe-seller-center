'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

/**
 * Tombol Tutup Buku / Buka kembali.
 * Menutup meminta konfirmasi; membuka kembali wajib menulis alasan.
 */
export default function TutupBuku({ bulan, namaBulan, tertutup, bisaTutup, alasanTidakBisa, boleh }) {
  const router = useRouter();
  const [sibuk, setSibuk] = useState(false);
  const [err, setErr] = useState('');
  const [bukaForm, setBukaForm] = useState(false);
  const [alasan, setAlasan] = useState('');

  async function kirim(aksi) {
    setSibuk(true); setErr('');
    try {
      const j = await fetch('/api/keuangan/tutup-buku', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bulan, aksi, alasan }),
      }).then((r) => r.json());
      if (!j.ok) { setErr(j.error || 'Gagal'); return; }
      setBukaForm(false); setAlasan('');
      router.refresh();
    } catch { setErr('Tidak bisa menghubungi server'); }
    finally { setSibuk(false); }
  }

  if (!boleh) return null;

  if (tertutup) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'flex-end' }}>
        {!bukaForm ? (
          <button type="button" className="btn" onClick={() => setBukaForm(true)}>Buka kembali</button>
        ) : (
          <form className="field" style={{ minWidth: 260 }} onSubmit={(e) => { e.preventDefault(); kirim('buka'); }}>
            <label htmlFor="alasan-buka">Alasan membuka kembali buku {namaBulan}</label>
            <input id="alasan-buka" value={alasan} onChange={(e) => setAlasan(e.target.value)}
                   placeholder="mis. HPP SKU paket baru diperbaiki" autoFocus />
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="btn btn-sm btn-danger" disabled={sibuk || alasan.trim().length < 5}>
                {sibuk ? 'Membuka…' : 'Buka kembali'}
              </button>
              <button type="button" className="btn btn-sm" onClick={() => setBukaForm(false)}>Batal</button>
            </div>
          </form>
        )}
        {err && <p className="err" role="alert">{err}</p>}
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, alignItems: 'flex-end' }}>
      <button type="button" className="btn btn-primary" disabled={!bisaTutup || sibuk}
              title={bisaTutup ? undefined : alasanTidakBisa}
              onClick={() => {
                if (window.confirm(`Tutup buku ${namaBulan}?\n\nAngka laporan disimpan sebagai potret. `
                  + 'Kalau data mentah berubah sesudahnya, halaman ini akan memperingatkan. '
                  + 'Membuka kembali harus disertai alasan dan tercatat.')) kirim('tutup');
              }}>
        {sibuk ? 'Menutup…' : `Tutup buku ${namaBulan}`}
      </button>
      {!bisaTutup && <span className="g-sub" style={{ textAlign: 'right' }}>{alasanTidakBisa}</span>}
      {err && <p className="err" role="alert">{err}</p>}
    </div>
  );
}
