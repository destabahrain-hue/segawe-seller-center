'use client';
import { useEffect, useState } from 'react';
import { IBell } from './Icons';

/** Lonceng topbar: jumlah hal yang perlu dilihat, dibaca dari /api/notifikasi. */
export default function Lonceng() {
  const [isi, setIsi] = useState(null);
  useEffect(() => {
    let hidup = true;
    const ambil = () => fetch('/api/notifikasi').then((r) => r.json())
      .then((j) => { if (hidup && j.ok) setIsi(j.isi); }).catch(() => {});
    ambil();
    const t = setInterval(ambil, 60e3);
    return () => { hidup = false; clearInterval(t); };
  }, []);
  const ada = (isi || []).filter((x) => x.n > 0);
  const total = ada.reduce((s, x) => s + x.n, 0);
  return (
    <details className="lonceng">
      <summary className="ikon-btn ikon-tipis" aria-label={total ? `${total} notifikasi` : 'Notifikasi'}>
        <IBell width={18} height={18} aria-hidden="true" />
        {total > 0 && <span className="lonceng-n">{total > 99 ? '99+' : total}</span>}
      </summary>
      <div className="lonceng-isi" role="region" aria-label="Notifikasi">
        <div className="lonceng-judul">Perlu dilihat</div>
        {isi === null ? <p className="g-sub">Memuat…</p>
          : ada.length ? ada.map((x) => (
            <a key={x.kunci} className="lonceng-baris" href={x.href}>
              <b className={x.nada === 'tinggi' ? 't-neg' : 't-warn'}>{x.n.toLocaleString('id-ID')}</b>
              <span>{x.judul}</span>
            </a>
          )) : <p className="g-sub">Tidak ada yang mendesak: chat terbalas, pesanan terkirim tepat waktu, retur tertangani, ulasan buruk terbalas, stok cukup.</p>}
      </div>
    </details>
  );
}
