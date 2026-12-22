'use client';
import { useState } from 'react';
import { useRouter, useSearchParams, usePathname } from 'next/navigation';
import { PILIHAN } from '@/lib/rentang';

/**
 * Daftar pilihannya bisa diganti lewat prop `pilihan` — halaman Pesanan
 * butuh "Semua waktu" sebagai bawaan, sedangkan halaman laporan tidak
 * boleh punya pilihan itu sama sekali.
 */
export default function RangePicker({ aktif = 'hari-ini', awal = '', akhir = '', pilihan = PILIHAN,
                                      jam = false, jamAwal = '', jamAkhir = '' }) {
  const router = useRouter();
  const path = usePathname();
  const sp = useSearchParams();
  const [a, setA] = useState(awal);
  const [b, setB] = useState(akhir);
  const [ja, setJa] = useState(jamAwal || '00:00');
  const [jb, setJb] = useState(jamAkhir || '23:59');
  // Tanggal yyyy-mm-dd dan jam HH:MM bisa dibandingkan sebagai teks.
  const terbalik = jam && !!a && `${b || a} ${jb}` < `${a} ${ja}`;

  function pilih(kode) {
    const p = new URLSearchParams(sp.toString());
    p.set('r', kode);
    p.delete('hal');   // rentang baru, jumlah halamannya lain
    if (kode !== 'custom') { p.delete('dari'); p.delete('sampai'); p.delete('jam_dari'); p.delete('jam_sampai'); }
    router.push(`${path}?${p.toString()}`);
  }

  function terapkan() {
    if (!a || terbalik) return;
    const p = new URLSearchParams(sp.toString());
    p.set('r', 'custom');
    p.delete('hal');
    p.set('dari', a);
    p.set('sampai', b || a);
    // Jam bawaan (00:00 s/d 23:59) sama dengan sehari penuh, jadi tidak ditulis ke alamat.
    if (jam && ja && ja !== '00:00') p.set('jam_dari', ja); else p.delete('jam_dari');
    if (jam && jb && jb !== '23:59') p.set('jam_sampai', jb); else p.delete('jam_sampai');
    router.push(`${path}?${p.toString()}`);
  }

  return (
    <div className="filter-vals" style={{ alignItems: 'center' }}>
      {pilihan.map(([kode, label]) => (
        <button key={kode} className="chip" aria-pressed={aktif === kode} onClick={() => pilih(kode)}>
          {label}
        </button>
      ))}

      {aktif === 'custom' && (
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, marginLeft: 4, flexWrap: 'wrap' }}>
          <input type="date" value={a} onChange={(e) => setA(e.target.value)} aria-label="Tanggal awal"
                 style={{ minHeight: 30, fontSize: 12.5 }} />
          {jam && <input type="time" value={ja} onChange={(e) => setJa(e.target.value || '00:00')} aria-label="Jam awal"
                         style={{ minHeight: 30, fontSize: 12.5 }} />}
          <span className="t-mute" style={{ fontSize: 12 }}>s/d</span>
          <input type="date" value={b} onChange={(e) => setB(e.target.value)} aria-label="Tanggal akhir"
                 style={{ minHeight: 30, fontSize: 12.5 }} />
          {jam && <input type="time" value={jb} onChange={(e) => setJb(e.target.value || '23:59')} aria-label="Jam akhir"
                         style={{ minHeight: 30, fontSize: 12.5 }} />}
          <button className="btn btn-sm btn-primary" onClick={terapkan} disabled={!a || terbalik}>Terapkan</button>
          {terbalik && <span role="alert" className="t-neg" style={{ fontSize: 12 }}>Waktu akhir lebih awal dari waktu awal.</span>}
        </span>
      )}
    </div>
  );
}
