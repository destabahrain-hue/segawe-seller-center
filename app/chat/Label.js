'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';

async function postJson(url, body) {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
  const t = await r.text();
  try { return JSON.parse(t); } catch { return { ok: false, error: `Balasan server tidak terbaca (HTTP ${r.status})` }; }
}

/** Titik warna + nama label. Warna hanya penanda; nama selalu tertulis. */
export function ChipLabel({ l }) {
  return <span className="ch-label"><i style={{ background: l.warna }} aria-hidden="true" />{l.nama}</span>;
}

/**
 * Tombol "Label" di kepala percakapan dan lembar "Pilih daftar".
 * Usulan (saran) baru dibuat sebagai label saat dicentang lalu disimpan.
 */
export function PilihLabel({ shopId, conv, semua = [], terpasang = [], saran = [], warna = [] }) {
  const router = useRouter();
  const [buka, setBuka] = useState(false);
  const [pilih, setPilih] = useState(() => new Set(terpasang.map((l) => l.id)));
  const [pilihSaran, setPilihSaran] = useState(() => new Set());
  const [baru, setBaru] = useState('');
  const [warnaBaru, setWarnaBaru] = useState(warna[0] || '#1a73e8');
  const [tambahan, setTambahan] = useState([]);
  const [sibuk, setSibuk] = useState(false);
  const [galat, setGalat] = useState('');
  const lembar = useRef(null);

  useEffect(() => {
    if (!buka) return undefined;
    setPilih(new Set(terpasang.map((l) => l.id)));
    setPilihSaran(new Set());
    setGalat('');
    const tutupEsc = (e) => { if (e.key === 'Escape') setBuka(false); };
    document.addEventListener('keydown', tutupEsc);
    requestAnimationFrame(() => lembar.current?.focus());
    return () => document.removeEventListener('keydown', tutupEsc);
  }, [buka, terpasang]);

  const daftar = [...semua, ...tambahan.filter((t) => !semua.some((s) => s.id === t.id))];
  const saranTampil = saran.filter(([n]) => !daftar.some((l) => l.nama.toLowerCase() === n.toLowerCase()));

  const alih = (set, setSet, k) => setSet(() => { const s = new Set(set); if (s.has(k)) s.delete(k); else s.add(k); return s; });

  async function buatBaru() {
    const nama = baru.trim();
    if (!nama || sibuk) return;
    setSibuk(true); setGalat('');
    const j = await postJson('/api/chat/label', { aksi: 'buat', nama, warna: warnaBaru });
    setSibuk(false);
    if (!j.ok) { setGalat(j.error || 'Gagal membuat label'); return; }
    setTambahan((t) => [...t, j.label]);
    setPilih((p) => new Set(p).add(j.label.id));
    setBaru('');
  }

  async function simpan() {
    if (sibuk) return;
    setSibuk(true); setGalat('');
    try {
      const ids = new Set(pilih);
      for (const nama of pilihSaran) {
        const [n, w] = saran.find(([x]) => x === nama) || [nama];
        const j = await postJson('/api/chat/label', { aksi: 'buat', nama: n, warna: w });
        if (!j.ok) throw new Error(j.error || `Gagal membuat label ${n}`);
        ids.add(j.label.id);
      }
      const j = await postJson('/api/chat/label', { aksi: 'pasang', shop_id: shopId, conversation_id: conv, label_ids: [...ids] });
      if (!j.ok) throw new Error(j.error || 'Gagal menyimpan label');
      setBuka(false);
      router.refresh();
    } catch (e) {
      setGalat(e.message);
    } finally {
      setSibuk(false);
    }
  }

  return (
    <>
      <button type="button" className="btn btn-sm ch-label-tombol" aria-haspopup="dialog" onClick={() => setBuka(true)}>
        Label{terpasang.length ? ` (${terpasang.length})` : ''}
      </button>
      {buka && (
        <div className="ch-lembar-latar" onClick={(e) => { if (e.target === e.currentTarget) setBuka(false); }}>
          <div className="ch-lembar" role="dialog" aria-modal="true" aria-labelledby="ch-lembar-judul" tabIndex={-1} ref={lembar}>
            <h2 id="ch-lembar-judul">Pilih label</h2>
            <form className="ch-label-baru" onSubmit={(e) => { e.preventDefault(); buatBaru(); }}>
              <label className="sr" htmlFor="ch-label-nama">Nama label baru</label>
              <input id="ch-label-nama" value={baru} maxLength={40} placeholder="Label baru…"
                     onChange={(e) => setBaru(e.target.value)} />
              <span className="ch-warna" role="radiogroup" aria-label="Warna label baru">
                {warna.map((w) => (
                  <button key={w} type="button" role="radio" aria-checked={warnaBaru === w} aria-label={`Warna ${w}`}
                          style={{ background: w }} onClick={() => setWarnaBaru(w)} />
                ))}
              </span>
              <button type="submit" className="btn btn-sm" disabled={!baru.trim() || sibuk}>Tambah</button>
            </form>

            {daftar.length > 0 && <>
              <h3>Label Anda</h3>
              <ul className="ch-label-daftar">
                {daftar.map((l) => (
                  <li key={l.id}>
                    <label>
                      <i style={{ background: l.warna }} aria-hidden="true" />
                      <span>{l.nama}</span>
                      <input type="checkbox" checked={pilih.has(l.id)} onChange={() => alih(pilih, setPilih, l.id)} />
                    </label>
                  </li>
                ))}
              </ul>
            </>}

            {saranTampil.length > 0 && <>
              <h3>Saran</h3>
              <ul className="ch-label-daftar">
                {saranTampil.map(([n, w]) => (
                  <li key={n}>
                    <label>
                      <i style={{ background: w }} aria-hidden="true" />
                      <span>{n}</span>
                      <input type="checkbox" checked={pilihSaran.has(n)} onChange={() => alih(pilihSaran, setPilihSaran, n)} />
                    </label>
                  </li>
                ))}
              </ul>
            </>}

            {galat && <p className="ch-galat" role="status">{galat}</p>}
            <div className="ch-lembar-aksi">
              <button type="button" className="btn" disabled={sibuk} onClick={() => setBuka(false)}>Batal</button>
              <button type="button" className="btn btn-primary" disabled={sibuk} onClick={() => simpan()}>
                {sibuk ? 'Menyimpan…' : 'Selesai'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

/**
 * Tombol "Kelola" di ujung baris saringan label: daftar semua label dengan
 * tombol Hapus. Menghapus label melepasnya dari semua percakapan; diminta
 * konfirmasi dulu di lembar yang sama.
 */
export function KelolaLabel({ semua = [] }) {
  const router = useRouter();
  const [buka, setBuka] = useState(false);
  const [yakin, setYakin] = useState(null);
  const [sibuk, setSibuk] = useState(false);
  const [galat, setGalat] = useState('');
  const lembar = useRef(null);

  useEffect(() => {
    if (!buka) return undefined;
    setYakin(null); setGalat('');
    const tutupEsc = (e) => { if (e.key === 'Escape') setBuka(false); };
    document.addEventListener('keydown', tutupEsc);
    requestAnimationFrame(() => lembar.current?.focus());
    return () => document.removeEventListener('keydown', tutupEsc);
  }, [buka]);

  async function hapus(l) {
    if (sibuk) return;
    setSibuk(true); setGalat('');
    const j = await postJson('/api/chat/label', { aksi: 'hapus', id: l.id });
    setSibuk(false);
    if (!j.ok) { setGalat(j.error || 'Gagal menghapus label'); return; }
    setYakin(null);
    // Kalau daftar sedang disaring dengan label ini, saringannya ikut dilepas.
    const u = new URL(window.location.href);
    if (u.searchParams.get('label') === l.id) {
      u.searchParams.delete('label');
      router.replace(u.pathname + (u.search || ''));
    } else {
      router.refresh();
    }
  }

  return (
    <>
      <button type="button" className="chip ch-label-kelola" aria-haspopup="dialog" onClick={() => setBuka(true)}>Kelola</button>
      {buka && (
        <div className="ch-lembar-latar" onClick={(e) => { if (e.target === e.currentTarget) setBuka(false); }}>
          <div className="ch-lembar" role="dialog" aria-modal="true" aria-labelledby="ch-kelola-judul" tabIndex={-1} ref={lembar}>
            <h2 id="ch-kelola-judul">Kelola label</h2>
            {!semua.length && <p className="t-mute">Belum ada label.</p>}
            <ul className="ch-label-daftar">
              {semua.map((l) => (
                <li key={l.id}>
                  {yakin === l.id ? (
                    <div className="ch-label-baris-kelola" role="alert">
                      <span>
                        Hapus label <b>{l.nama}</b>?{' '}
                        <small>{l.jumlah ? `Dilepas dari ${l.jumlah} percakapan. ` : ''}Tidak bisa dibatalkan.</small>
                      </span>
                      <button type="button" className="btn btn-sm" disabled={sibuk} onClick={() => setYakin(null)}>Batal</button>
                      <button type="button" className="btn btn-sm btn-danger" disabled={sibuk} onClick={() => hapus(l)}>
                        {sibuk ? 'Menghapus…' : 'Hapus'}
                      </button>
                    </div>
                  ) : (
                    <div className="ch-label-baris-kelola">
                      <i style={{ background: l.warna }} aria-hidden="true" />
                      <span>{l.nama}</span>
                      <small>{l.jumlah ? `${l.jumlah} percakapan` : 'belum dipakai'}</small>
                      <button type="button" className="ch-label-hapus" disabled={sibuk}
                              aria-label={`Hapus label ${l.nama}`} onClick={() => setYakin(l.id)}>Hapus</button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
            {galat && <p className="ch-galat" role="status">{galat}</p>}
            <div className="ch-lembar-aksi">
              <button type="button" className="btn" onClick={() => setBuka(false)}>Tutup</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

/** Tombol kutip di gelembung pesan; KotakBalas menangkap kejadian ch-kutip. */
export function TombolKutip({ teks, dari }) {
  return (
    <button type="button" className="ch-kutip-tombol" aria-label="Kutip pesan ini untuk dibalas"
            onClick={() => window.dispatchEvent(new CustomEvent('ch-kutip', { detail: { teks, dari } }))}>
      Kutip
    </button>
  );
}
