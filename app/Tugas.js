'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

/** Tombol "+ Jadikan tugas" untuk satu temuan. */
export function JadikanTugas({ judul, isi, kunci, sumber = 'insight', sudah = false, lebar = false }) {
  const router = useRouter();
  const [status, setStatus] = useState(sudah ? 'ada' : 'siap');

  async function buat() {
    setStatus('sibuk');
    try {
      const j = await fetch('/api/tugas', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ judul, isi, kunci, sumber }),
      }).then((r) => r.json());
      if (!j.ok) { setStatus('gagal'); return; }
      setStatus('ada');
      router.refresh();
    } catch { setStatus('gagal'); }
  }

  if (status === 'ada') return <span className="badge b-pos" role="status">Sudah jadi tugas</span>;
  return (
    <button type="button" className={'btn btn-sm btn-garis' + (lebar ? ' g-lebar-penuh' : '')}
            onClick={buat} disabled={status === 'sibuk'}>
      {status === 'sibuk' ? 'Membuat…' : status === 'gagal' ? 'Gagal, coba lagi' : '+ Jadikan tugas'}
    </button>
  );
}

/** Tandai satu tugas selesai. */
export function SelesaikanTugas({ id }) {
  const router = useRouter();
  const [sibuk, setSibuk] = useState(false);
  async function selesai() {
    setSibuk(true);
    await fetch('/api/tugas', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, selesai: true }),
    }).catch(() => {});
    router.refresh();
  }
  return (
    <button type="button" className="btn btn-sm" onClick={selesai} disabled={sibuk}>
      {sibuk ? 'Menyimpan…' : 'Tandai selesai'}
    </button>
  );
}
