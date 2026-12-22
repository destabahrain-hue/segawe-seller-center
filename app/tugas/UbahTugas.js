'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

const STATUS = [['belum', 'Belum mulai'], ['berjalan', 'Berjalan'], ['terhambat', 'Terhambat']];

/** Ubah PIC, tenggat, status, dan target satu tugas; atau tandai selesai. */
export default function UbahTugas({ t }) {
  const router = useRouter();
  const [isi, setIsi] = useState({ pic: t.pic || '', tenggat: t.tenggat || '', status: t.status || 'belum', target: t.target || '' });
  const [sibuk, setSibuk] = useState(false);
  const [pesan, setPesan] = useState('');

  async function kirim(badan) {
    setSibuk(true); setPesan('');
    try {
      const j = await fetch('/api/tugas', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(badan) }).then((r) => r.json());
      if (!j.ok) { setPesan(j.error || 'Gagal'); return; }
      setPesan('Tersimpan');
      router.refresh();
    } catch { setPesan('Tidak bisa menghubungi server'); }
    finally { setSibuk(false); }
  }

  const id = `tugas-${t.id}`;
  return (
    <form className="tt-form" onSubmit={(e) => { e.preventDefault(); kirim({ aksi: 'ubah', id: t.id, ...isi }); }}>
      <div className="field"><label htmlFor={id + '-pic'}>PIC</label>
        <input id={id + '-pic'} value={isi.pic} onChange={(e) => setIsi({ ...isi, pic: e.target.value })} placeholder="Nama penanggung jawab" /></div>
      <div className="field"><label htmlFor={id + '-tg'}>Tenggat</label>
        <input id={id + '-tg'} type="date" value={isi.tenggat} onChange={(e) => setIsi({ ...isi, tenggat: e.target.value })} /></div>
      <div className="field"><label htmlFor={id + '-st'}>Status</label>
        <select id={id + '-st'} value={isi.status} onChange={(e) => setIsi({ ...isi, status: e.target.value })}>
          {STATUS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select></div>
      <div className="field"><label htmlFor={id + '-tr'}>Target angka</label>
        <input id={id + '-tr'} value={isi.target} onChange={(e) => setIsi({ ...isi, target: e.target.value })} placeholder="mis. batal ≤ 10%" /></div>
      <div className="tt-aksi">
        <button className="btn btn-sm btn-primary" disabled={sibuk}>{sibuk ? 'Menyimpan…' : 'Simpan'}</button>
        <button type="button" className="btn btn-sm" disabled={sibuk}
                onClick={() => kirim({ id: t.id, selesai: true })}>Tandai selesai</button>
        {pesan && <span className="g-sub" role="status">{pesan}</span>}
      </div>
    </form>
  );
}
