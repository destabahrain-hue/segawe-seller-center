'use client';
import { useEffect, useState } from 'react';

/**
 * Tombol notifikasi chat per perangkat. Langganan push disimpan di server
 * atas nama akun yang sedang masuk; matikan hanya berlaku untuk browser ini.
 */

async function postJson(body) {
  const r = await fetch('/api/chat/notif', { method: 'POST', headers: { 'Content-Type': 'application/json' },
                                             body: JSON.stringify(body) });
  try { return await r.json(); } catch { return { ok: false, error: `HTTP ${r.status}` }; }
}

function keBytes(b64) {
  const s = (b64 + '='.repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
}

function namaPerangkat() {
  const ua = navigator.userAgent;
  const os = /iphone|ipad/i.test(ua) ? 'iPhone/iPad' : /android/i.test(ua) ? 'Android'
    : /windows/i.test(ua) ? 'Windows' : /mac os/i.test(ua) ? 'Mac' : 'Lainnya';
  const br = /edg\//i.test(ua) ? 'Edge' : /chrome|crios/i.test(ua) ? 'Chrome' : /firefox|fxios/i.test(ua) ? 'Firefox'
    : /safari/i.test(ua) ? 'Safari' : 'Browser';
  return `${os} · ${br}`;
}

const iOSBelumDipasang = () => /iphone|ipad|ipod/i.test(navigator.userAgent)
  && !(window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true);

export default function TombolNotif({ kelas = '' }) {
  const [keadaan, setKeadaan] = useState('memuat');
  const [buka, setBuka] = useState(false);
  const [sibuk, setSibuk] = useState(false);
  const [pesan, setPesan] = useState('');

  useEffect(() => {
    (async () => {
      if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
        setKeadaan(iOSBelumDipasang() ? 'pasang-ios' : 'tidak-didukung'); return;
      }
      if (Notification.permission === 'denied') { setKeadaan('ditolak'); return; }
      try {
        const reg = await navigator.serviceWorker.ready;
        const l = await reg.pushManager.getSubscription();
        if (!l || Notification.permission !== 'granted') { setKeadaan('mati'); return; }
        // Langganan ada di browser; pastikan juga tercatat atas nama akun ini.
        const j = await postJson({ aksi: 'cek', endpoint: l.endpoint });
        if (!j.terdaftar) await postJson({ aksi: 'daftar', langganan: l.toJSON(), perangkat: namaPerangkat() });
        setKeadaan('aktif');
      } catch { setKeadaan('mati'); }
    })();
  }, []);

  async function nyalakan() {
    setSibuk(true); setPesan('');
    try {
      const izin = await Notification.requestPermission();
      if (izin !== 'granted') { setKeadaan(izin === 'denied' ? 'ditolak' : 'mati'); setBuka(izin === 'denied'); return; }
      const k = await (await fetch('/api/chat/notif')).json();
      if (!k.ok) throw new Error(k.error || 'Kunci notifikasi tidak terbaca');
      const reg = await navigator.serviceWorker.ready;
      const l = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keBytes(k.publik) });
      const j = await postJson({ aksi: 'daftar', langganan: l.toJSON(), perangkat: namaPerangkat() });
      if (!j.ok) throw new Error(j.error || 'Gagal mendaftarkan perangkat');
      setKeadaan('aktif'); setBuka(true); setPesan('Notifikasi menyala di perangkat ini.');
    } catch (e) {
      setBuka(true); setPesan(`Gagal menyalakan: ${e.message}`);
    } finally { setSibuk(false); }
  }

  async function matikan() {
    setSibuk(true); setPesan('');
    try {
      const reg = await navigator.serviceWorker.ready;
      const l = await reg.pushManager.getSubscription();
      if (l) { await postJson({ aksi: 'hapus', endpoint: l.endpoint }); await l.unsubscribe(); }
      setKeadaan('mati'); setBuka(false);
    } catch (e) { setPesan(`Gagal mematikan: ${e.message}`); } finally { setSibuk(false); }
  }

  async function uji() {
    setSibuk(true); setPesan('');
    const j = await postJson({ aksi: 'uji' });
    setPesan(j.ok ? 'Notifikasi uji dikirim. Kalau tidak muncul dalam beberapa detik, cek pengaturan notifikasi browser dan Windows/HP.'
                  : `Gagal: ${j.error || 'tidak diketahui'}`);
    setSibuk(false);
  }

  if (keadaan === 'memuat' || keadaan === 'tidak-didukung') return null;

  const label = keadaan === 'aktif' ? 'Notifikasi aktif' : keadaan === 'ditolak' ? 'Notifikasi diblokir' : 'Nyalakan notifikasi';
  return (
    <span className={kelas}>
      <button className="btn btn-sm" aria-pressed={keadaan === 'aktif'} disabled={sibuk}
              onClick={() => (keadaan === 'mati' ? nyalakan() : setBuka(true))}>
        {sibuk && keadaan === 'mati' ? 'Menyalakan…' : label}
      </button>
      {buka && (
        <div className="lapis" onClick={(e) => e.target === e.currentTarget && setBuka(false)}>
          <div className="card lembar" style={{ width: 'min(400px,100%)' }} role="dialog" aria-label="Notifikasi chat">
            <div className="card-head"><h2>Notifikasi chat</h2></div>
            <div className="card-body" style={{ display: 'grid', gap: 10, fontSize: 13.5 }}>
              {keadaan === 'aktif' && <>
                <div>Setiap pesan baru dari pembeli muncul sebagai notifikasi di perangkat ini, termasuk saat Segawe tidak sedang dibuka.</div>
                <button className="btn" disabled={sibuk} onClick={() => uji()}>Kirim notifikasi uji</button>
                <button className="btn" disabled={sibuk} onClick={() => matikan()}>Matikan di perangkat ini</button>
              </>}
              {keadaan === 'ditolak' && <div>
                Browser ini memblokir notifikasi dari Segawe. Buka ikon gembok di samping alamat situs, ubah <b>Notifikasi</b> ke <b>Izinkan</b>, lalu muat ulang halaman ini.
              </div>}
              {keadaan === 'pasang-ios' && <div>
                Di iPhone, notifikasi hanya bisa dinyalakan dari Segawe yang sudah dipasang: buka di <b>Safari</b>, tekan <b>Bagikan</b>, pilih <b>Tambah ke Layar Utama</b>, lalu buka Segawe dari ikon itu.
              </div>}
              {pesan && <div role="status" className={pesan.startsWith('Gagal') ? 't-neg' : ''}>{pesan}</div>}
              <button className="btn btn-primary" onClick={() => setBuka(false)}>Tutup</button>
            </div>
          </div>
        </div>
      )}
    </span>
  );
}
