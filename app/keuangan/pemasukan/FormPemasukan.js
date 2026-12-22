'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

async function kirim(badan) {
  const j = await fetch('/api/pemasukan', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(badan) }).then((r) => r.json()).catch(() => ({ ok: false, error: 'Tidak bisa menghubungi server' }));
  return j;
}

/** Catat satu pemasukan di luar marketplace. */
export function FormPemasukan({ kategori, hariIni }) {
  const router = useRouter();
  const kosong = { tanggal: hariIni, kategori: kategori[0], nominal: '', sumber: '', catatan: '' };
  const [isi, setIsi] = useState(kosong);
  const [sibuk, setSibuk] = useState(false);
  const [pesan, setPesan] = useState('');
  const ubah = (k) => (e) => setIsi({ ...isi, [k]: e.target.value });

  async function simpan(e) {
    e.preventDefault();
    setSibuk(true); setPesan('');
    const j = await kirim({ ...isi, nominal: Number(String(isi.nominal).replace(/[^\d]/g, '')) });
    setSibuk(false);
    if (!j.ok) { setPesan(j.error || 'Gagal menyimpan'); return; }
    setIsi({ ...kosong, tanggal: isi.tanggal, kategori: isi.kategori });
    setPesan('Tersimpan');
    router.refresh();
  }

  return (
    <form className="pm-form" onSubmit={simpan}>
      <div className="field"><label htmlFor="pm-tgl">Tanggal</label>
        <input id="pm-tgl" type="date" required value={isi.tanggal} onChange={ubah('tanggal')} /></div>
      <div className="field"><label htmlFor="pm-kat">Kategori</label>
        <select id="pm-kat" value={isi.kategori} onChange={ubah('kategori')}>
          {kategori.map((k) => <option key={k} value={k}>{k}</option>)}
        </select></div>
      <div className="field"><label htmlFor="pm-nom">Nominal (Rp)</label>
        <input id="pm-nom" inputMode="numeric" required value={isi.nominal} onChange={ubah('nominal')} placeholder="mis. 1500000" /></div>
      <div className="field"><label htmlFor="pm-sum">Sumber</label>
        <input id="pm-sum" value={isi.sumber} onChange={ubah('sumber')} placeholder="mis. Klinik Sehat, bank" /></div>
      <div className="field pm-lebar"><label htmlFor="pm-cat">Catatan</label>
        <input id="pm-cat" value={isi.catatan} onChange={ubah('catatan')} placeholder="opsional" /></div>
      <div className="pm-aksi">
        <button className="btn btn-primary" disabled={sibuk}>{sibuk ? 'Menyimpan…' : 'Simpan pemasukan'}</button>
        {pesan && <span className="g-sub" role="status">{pesan}</span>}
      </div>
    </form>
  );
}

/** Hapus satu baris; dua langkah supaya tidak terhapus tak sengaja. */
export function HapusPemasukan({ id }) {
  const router = useRouter();
  const [yakin, setYakin] = useState(false);
  const [sibuk, setSibuk] = useState(false);
  if (!yakin) return <button type="button" className="btn btn-sm" onClick={() => setYakin(true)}>Hapus</button>;
  return (
    <span style={{ display: 'inline-flex', gap: 6 }}>
      <button type="button" className="btn btn-sm btn-danger" disabled={sibuk}
              onClick={async () => { setSibuk(true); const j = await kirim({ aksi: 'hapus', id }); setSibuk(false); if (j.ok) router.refresh(); }}>
        {sibuk ? 'Menghapus…' : 'Ya, hapus'}</button>
      <button type="button" className="btn btn-sm" onClick={() => setYakin(false)}>Batal</button>
    </span>
  );
}
