'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';

/**
 * Pengajuan pembatalan pembeli di kartu "Pesanan pembeli" (status IN_CANCEL).
 * Terima = pesanan BENAR-BENAR dibatalkan di Shopee dan tidak bisa
 * dikembalikan; Tolak = pesanan lanjut diproses, pembeli masih bisa
 * mengajukan lagi. Keduanya wajib dikonfirmasi di lembar sebelum dikirim.
 */
export default function TanggapiBatalChat({ shopId, orderSn, alasan = '', boleh = false }) {
  const router = useRouter();
  const [yakin, setYakin] = useState(null);
  const [sibuk, setSibuk] = useState(false);
  const [galat, setGalat] = useState('');
  const [selesai, setSelesai] = useState('');
  const lembar = useRef(null);

  useEffect(() => {
    if (!yakin) return undefined;
    const esc = (e) => { if (e.key === 'Escape' && !sibuk) setYakin(null); };
    document.addEventListener('keydown', esc);
    requestAnimationFrame(() => lembar.current?.focus());
    return () => document.removeEventListener('keydown', esc);
  }, [yakin, sibuk]);

  async function kirim() {
    if (sibuk || !yakin) return;
    setSibuk(true); setGalat('');
    try {
      const r = await fetch('/api/chat/batal', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ shop_id: shopId, order_sn: orderSn, keputusan: yakin }),
      });
      const j = await r.json().catch(() => ({ ok: false, error: `Balasan server tidak terbaca (HTTP ${r.status})` }));
      if (!j.ok) { setGalat(j.error || 'Gagal mengirim keputusan'); return; }
      setSelesai(yakin === 'ACCEPT' ? 'Pembatalan diterima. Pesanan dibatalkan di Shopee.' : 'Pembatalan ditolak. Pesanan lanjut diproses.');
      setYakin(null);
      router.refresh();
    } catch (e) {
      setGalat(e.message);
    } finally {
      setSibuk(false);
    }
  }

  const terima = yakin === 'ACCEPT';
  return (
    <div className="ch-batal">
      <p className="ch-batal-judul"><b>Pengajuan pembatalan</b> · Pembeli mengajukan pembatalan pesanan</p>
      <p className="ch-batal-alasan">{alasan ? `“${alasan}”` : 'Alasan pembeli belum tersimpan di Segawe.'}</p>
      {selesai ? <p className="ch-ok" role="status">{selesai}</p> : boleh ? (
        <div className="ch-batal-aksi">
          <button type="button" className="btn btn-sm" disabled={sibuk} onClick={() => { setGalat(''); setYakin('REJECT'); }}>Tolak</button>
          <button type="button" className="btn btn-sm btn-danger" disabled={sibuk} onClick={() => { setGalat(''); setYakin('ACCEPT'); }}>Terima</button>
        </div>
      ) : (
        <p className="t-mute ch-batal-catatan">Hanya akun dengan akses halaman Pesanan yang bisa menanggapi.</p>
      )}
      {galat && !yakin && <p className="ch-galat" role="status">{galat}</p>}
      {yakin && (
        <div className="ch-lembar-latar" onClick={(e) => { if (e.target === e.currentTarget && !sibuk) setYakin(null); }}>
          <div className="ch-lembar" role="alertdialog" aria-modal="true" aria-labelledby="ch-batal-judul"
               aria-describedby="ch-batal-isi" tabIndex={-1} ref={lembar}>
            <h2 id="ch-batal-judul">{terima ? 'Terima pembatalan?' : 'Tolak pembatalan?'}</h2>
            <div id="ch-batal-isi">
              <p>Pesanan <b>{orderSn}</b>{alasan ? <> · alasan pembeli: “{alasan}”</> : null}</p>
              {terima
                ? <p><b>Pesanan akan benar-benar dibatalkan di Shopee</b> dan tidak bisa dikembalikan, baik di Segawe maupun di Seller Centre.</p>
                : <p>Pesanan kembali diproses seperti biasa dan harus tetap dikirim. Pembeli masih bisa mengajukan lagi.</p>}
            </div>
            {galat && <p className="ch-galat" role="status">{galat}</p>}
            <div className="ch-lembar-aksi">
              <button type="button" className="btn" disabled={sibuk} onClick={() => setYakin(null)}>Batal</button>
              <button type="button" className={'btn ' + (terima ? 'btn-danger' : 'btn-primary')} disabled={sibuk} onClick={() => kirim()}>
                {sibuk ? 'Mengirim…' : terima ? 'Ya, terima pembatalan' : 'Ya, tolak pembatalan'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
