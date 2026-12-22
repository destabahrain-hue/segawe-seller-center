'use client';
import { useState } from 'react';

/** Tombol tarik ulang Saldo Penjual dari Shopee. */
export default function TarikSaldo() {
  const [sibuk, setSibuk] = useState(false);
  return (
    <button className="btn btn-sm" disabled={sibuk} onClick={async () => {
      setSibuk(true);
      try {
        const r = await fetch('/api/saldo', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
        const j = await r.json();
        if (!j.ok) throw new Error(j.error || 'Gagal');
        location.reload();
      } catch (e) { alert(e.message); setSibuk(false); }
    }}>{sibuk ? 'Mengambil…' : 'Perbarui saldo'}</button>
  );
}
