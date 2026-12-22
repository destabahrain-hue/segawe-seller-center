'use client';
import { useEffect, useState } from 'react';
import { IEye } from './Icons';

const KEY = 'nsc.sembunyi';

/** Kaburkan angka di layar, untuk saat layar dibagikan. Hanya tampilan; data tidak berubah. */
export default function SembunyiNominal() {
  const [aktif, setAktif] = useState(false);
  useEffect(() => { setAktif(localStorage.getItem(KEY) === '1'); }, []);
  function ganti() {
    const n = !aktif;
    setAktif(n);
    localStorage.setItem(KEY, n ? '1' : '0');
    if (n) document.documentElement.setAttribute('data-sembunyi', '');
    else document.documentElement.removeAttribute('data-sembunyi');
  }
  return (
    <button type="button" className="ikon-btn ikon-tipis" onClick={ganti} aria-pressed={aktif}
            aria-label={aktif ? 'Tampilkan nominal' : 'Sembunyikan nominal'}
            title={aktif ? 'Tampilkan nominal' : 'Sembunyikan nominal'}>
      <IEye width={18} height={18} aria-hidden="true" />
      {aktif && <span className="ikon-coret" aria-hidden="true" />}
    </button>
  );
}
