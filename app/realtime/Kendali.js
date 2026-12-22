'use client';
import { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';

/** Saringan toko; pilihannya disimpan di query string supaya bertahan saat AutoSegar. */
export function PilihToko({ daftar, nilai }) {
  const router = useRouter();
  const sp = useSearchParams();
  function ganti(e) {
    const p = new URLSearchParams(sp.toString());
    if (e.target.value) p.set('toko', e.target.value); else p.delete('toko');
    const s = p.toString();
    router.push(s ? `/realtime?${s}` : '/realtime');
  }
  return (
    <label className="rt-pilih">
      <span className="sr">Saringan toko</span>
      <select value={nilai || ''} onChange={ganti}>
        <option value="">Semua toko</option>
        {daftar.map((t) => <option key={t.kunci} value={t.kunci}>{t.nama}</option>)}
      </select>
    </label>
  );
}

export function Segarkan() {
  const router = useRouter();
  return <button type="button" className="btn btn-sm" onClick={() => router.refresh()}>Segarkan</button>;
}

/** Menyembunyikan sidebar dan topbar untuk layar TV kantor; Esc mengembalikannya. */
export function LayarPenuh() {
  const [nyala, setNyala] = useState(false);

  useEffect(() => {
    document.documentElement.toggleAttribute('data-layar-penuh', nyala);
    if (!nyala) return undefined;
    const esc = (e) => { if (e.key === 'Escape') setNyala(false); };
    // Esc pada mode layar penuh peramban ditangkap peramban, jadi dengarkan juga saat ia keluar.
    const keluar = () => { if (!document.fullscreenElement) setNyala(false); };
    document.addEventListener('keydown', esc);
    document.addEventListener('fullscreenchange', keluar);
    return () => {
      document.removeEventListener('keydown', esc);
      document.removeEventListener('fullscreenchange', keluar);
    };
  }, [nyala]);

  useEffect(() => () => document.documentElement.removeAttribute('data-layar-penuh'), []);

  function alih() {
    if (nyala) {
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      setNyala(false);
    } else {
      document.documentElement.requestFullscreen?.().catch(() => {});
      setNyala(true);
    }
  }

  return (
    <button type="button" className="btn btn-sm btn-primary rt-layar" onClick={alih} aria-pressed={nyala}>
      {nyala ? 'Keluar layar penuh' : 'Layar penuh'}
    </button>
  );
}
