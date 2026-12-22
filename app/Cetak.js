'use client';

/** Tombol cetak; "Simpan sebagai PDF" di dialog cetak peramban menghasilkan berkas PDF. */
export default function Cetak({ label = 'Cetak / PDF' }) {
  return <button type="button" className="btn btn-sm" onClick={() => window.print()}>{label}</button>;
}
