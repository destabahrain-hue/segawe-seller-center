'use client';

/** Tombol unduh CSV untuk tabel utama. Dibuat di peramban dari data yang sudah tampil. */
export default function UnduhCsv({ nama = 'laporan', kolom, baris }) {
  function unduh() {
    const sel = (v) => {
      const s = v === null || v === undefined ? '' : String(v);
      return /[",;\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const isi = [kolom.map(([, judul]) => sel(judul)).join(','),
      ...baris.map((b) => kolom.map(([k]) => sel(b[k])).join(','))].join('\n');
    // BOM supaya Excel membaca huruf Indonesia dengan benar.
    const blob = new Blob(['﻿' + isi], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${nama}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  return (
    <button type="button" className="btn btn-sm" onClick={unduh} disabled={!baris?.length}>
      Unduh CSV
    </button>
  );
}
