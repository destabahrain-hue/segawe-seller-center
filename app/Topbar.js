'use client';
import { useState } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import ThemeToggle from './ThemeToggle';
import PWA from './PWA';
import Lonceng from './Lonceng';
import SembunyiNominal from './SembunyiNominal';
import { IRefresh, IExit, IMenu } from './Icons';
import { posisiMenu } from './menu';

export default function Topbar({ judul, kanan = null, onMenu, menuBuka = false, sinkron = '',
                                 nama = '', peran = '', judulDiHalaman = false }) {
  const [sibuk, setSibuk] = useState(false);
  const [pesan, setPesan] = useState('');
  const path = usePathname();
  const cari = useSearchParams();
  const pos = posisiMenu(path, cari);

  async function sinkronkan() {
    setSibuk(true); setPesan('');
    try {
      const r = await fetch('/api/sync', { method: 'POST' });

      // Beberapa detik setelah deploy, Railway bisa membalas dengan halaman
      // error HTML; r.json() lalu melempar pesan yang tidak berarti apa-apa.
      const tipe = r.headers.get('content-type') || '';
      if (!tipe.includes('json')) {
        setPesan(r.status >= 500
          ? 'Server sedang tidak siap — coba lagi sebentar lagi'
          : `Gagal (HTTP ${r.status})`);
        return;
      }

      const j = await r.json();
      setPesan(j.ok ? 'Sinkron selesai' : (j.error || 'Gagal'));
      if (j.ok) location.reload();
    } catch {
      setPesan('Tidak bisa menghubungi server — periksa koneksi, lalu coba lagi');
    } finally { setSibuk(false); }
  }

  const inisial = (nama || 'P').trim().charAt(0).toUpperCase();
  // Remah roti: grup › menu › sub-menu. Judul halaman dipakai kalau
  // halamannya tidak ada di menu (mis. rincian pelanggan).
  const remah = [pos?.grup, pos?.item, pos?.sub || (pos?.item === judul ? null : judul)]
    .filter((x, i, a) => x && a.indexOf(x) === i);
  if (!remah.length) remah.push(judul);

  return (
    <header className="topbar">
      <button type="button" className="ikon-btn menu-btn" onClick={onMenu}
              aria-label="Buka menu" aria-expanded={menuBuka} aria-controls="menu-utama">
        <IMenu width={20} height={20} />
      </button>
      <div className="crumb-wrap">
        {!judulDiHalaman && <h1 className="sr">{judul}</h1>}
        <nav className="crumb" aria-label="Posisi halaman">
          {remah.map((x, i) => (
            <span key={x} className={i === remah.length - 1 ? 'crumb-judul' : 'crumb-grup'}
                  {...(i === remah.length - 1 ? { 'aria-current': 'page' } : {})}>
              {x}{i < remah.length - 1 ? ' ›' : ''}
            </span>
          ))}
        </nav>
        <div className="crumb-hp-judul" aria-hidden="true">{remah[remah.length - 1]}</div>
        {sinkron && <div className="crumb-hp">{sinkron}</div>}
      </div>
      <div className="spacer" />
      {pesan && <span className="badge b-mute" role="status">{pesan}</span>}
      {kanan}
      {sinkron && <span className="topbar-sinkron">{sinkron}</span>}
      <SembunyiNominal />
      <Lonceng />
      <button className="btn btn-sm btn-primary" onClick={sinkronkan} disabled={sibuk}
              aria-label="Sinkron sekarang">
        <IRefresh width={14} height={14} aria-hidden="true" />
        <span className="sembunyi-hp">{sibuk ? 'Menyinkron…' : 'Sinkron'}</span>
      </button>
      <details className="akun">
        <summary className="avatar" aria-label={`Akun ${nama || ''}`.trim()}>{inisial}</summary>
        <div className="akun-isi">
          <div className="akun-nama">{nama || 'Pengguna'}</div>
          <div className="akun-peran">{peran}</div>
          <div className="akun-aksi">
            <ThemeToggle berlabel />
            <PWA />
            <form action="/api/logout" method="post">
              <button className="btn btn-sm">
                <IExit width={14} height={14} aria-hidden="true" /> Keluar
              </button>
            </form>
          </div>
        </div>
      </details>
    </header>
  );
}
