'use client';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

/**
 * Pop-over media di halaman Chat: gambar dan video dibuka di atas halaman,
 * bukan di tab baru. Isinya selalu utuh di dalam layar (object-fit
 * contain), tidak dipotong atau diperbesar. Esc, tombol Tutup, atau klik
 * di luar media menutupnya.
 */
function Sorot({ judul, tautan, tutup, children }) {
  const tombol = useRef(null);
  useEffect(() => {
    const sebelum = document.activeElement;
    const esc = (e) => { if (e.key === 'Escape') tutup(); };
    document.addEventListener('keydown', esc);
    const gulir = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    tombol.current?.focus();
    return () => {
      document.removeEventListener('keydown', esc);
      document.body.style.overflow = gulir;
      if (sebelum && typeof sebelum.focus === 'function') sebelum.focus();
    };
  }, [tutup]);

  return createPortal(
    <div className="ch-sorot-latar" role="dialog" aria-modal="true" aria-label={judul}
         onClick={(e) => { if (e.target === e.currentTarget) tutup(); }}>
      <div className="ch-sorot-alat">
        {tautan && <a className="btn btn-sm" href={tautan} target="_blank" rel="noreferrer">Buka di tab baru</a>}
        <button ref={tombol} type="button" className="btn btn-sm" onClick={() => tutup()}>Tutup</button>
      </div>
      {children}
    </div>,
    document.body,
  );
}

export function GambarChat({ src, alt = 'Gambar dari chat' }) {
  const [buka, setBuka] = useState(false);
  return (
    <>
      <button type="button" className="ch-media-buka" aria-label="Perbesar gambar" onClick={() => setBuka(true)}>
        <img className="ch-gambar" src={src} alt={alt} loading="lazy" />
      </button>
      {buka && (
        <Sorot judul="Gambar dari chat" tautan={src} tutup={() => setBuka(false)}>
          <img className="ch-sorot-isi" src={src} alt={alt} />
        </Sorot>
      )}
    </>
  );
}

export function VideoChat({ src, poster }) {
  const [buka, setBuka] = useState(false);
  return (
    <span className="ch-video-bungkus">
      <video className="ch-video" src={src} poster={poster || undefined} controls preload="none" playsInline />
      <button type="button" className="ch-video-besar" onClick={() => setBuka(true)}>Perbesar</button>
      {buka && (
        <Sorot judul="Video dari chat" tautan={src} tutup={() => setBuka(false)}>
          <video className="ch-sorot-isi" src={src} poster={poster || undefined} controls autoPlay playsInline />
        </Sorot>
      )}
    </span>
  );
}
