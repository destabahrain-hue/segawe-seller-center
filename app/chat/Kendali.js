'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { BATAS_TEKS, isiTemplate } from '@/lib/chat-template';

/**
 * Bagian interaktif halaman Chat. Semua handler dibungkus panah: fungsi
 * berparameter yang dipasang langsung sebagai onClick menerima objek event.
 */

async function postJson(url, body) {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' },
                               body: JSON.stringify(body || {}) });
  const t = await r.text();
  try { return JSON.parse(t); } catch { return { ok: false, error: `Balasan server tidak terbaca (HTTP ${r.status})` }; }
}

/**
 * Polling ringan: tiap 45 detik selama tab terlihat. Server menarik tiap toko
 * paling banyak sekali per menit, jadi banyak tab tidak melipatgandakan
 * panggilan ke Shopee.
 */
export function Segar({ detik = 45, jejak = null }) {
  const router = useRouter();
  const [keadaan, setKeadaan] = useState('');
  const jalan = useRef(false);
  const jejakLayar = useRef(jejak);
  jejakLayar.current = jejak;

  useEffect(() => {
    async function tarik() {
      if (jalan.current || document.visibilityState !== 'visible') return;
      jalan.current = true;
      try {
        const j = await postJson('/api/chat/segar');
        const jam = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
        if (!j.ok) setKeadaan(`Gagal memperbarui: ${j.error || 'tidak diketahui'}`);
        else setKeadaan(j.galat?.length ? `Diperbarui ${jam}, ${j.galat.length} toko gagal` : `Diperbarui ${jam}`);
        // Push dan penjadwal juga menarik chat; jejak yang berbeda berarti daftar di layar sudah usang.
        if (j.berubah > 0 || (j.jejak && j.jejak !== jejakLayar.current)) router.refresh();
      } catch (e) {
        setKeadaan(`Gagal memperbarui: ${e.message}`);
      } finally { jalan.current = false; }
    }
    tarik();
    const t = setInterval(tarik, detik * 1000);
    const lihat = () => { if (document.visibilityState === 'visible') tarik(); };
    document.addEventListener('visibilitychange', lihat);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', lihat); };
  }, [detik, router]);

  return <span className="ch-segar" aria-live="polite">{keadaan || 'Memeriksa chat baru…'}</span>;
}

/** Tandai dibaca di Shopee saat percakapan dibuka. Gagal tidak menghalangi membaca. */
export function TandaiBaca({ shopId, conv, perlu, marketplace = 'Shopee' }) {
  const [galat, setGalat] = useState('');
  useEffect(() => {
    if (!perlu) return;
    let batal = false;
    postJson('/api/chat/baca', { shop_id: shopId, conversation_id: conv })
      .then((j) => { if (!batal && !j.ok) setGalat(j.error || 'gagal'); });
    return () => { batal = true; };
  }, [shopId, conv, perlu]);
  if (!galat) return null;
  return <p className="ch-peringatan">Tanda dibaca belum terkirim ke {marketplace}: {galat}</p>;
}

export function MuatLama({ shopId, conv }) {
  const router = useRouter();
  const [sibuk, setSibuk] = useState(false);
  const [galat, setGalat] = useState('');
  async function muat() {
    setSibuk(true); setGalat('');
    const j = await postJson('/api/chat/lama', { shop_id: shopId, conversation_id: conv });
    setSibuk(false);
    if (!j.ok) setGalat(j.error || 'Gagal memuat');
    else router.refresh();
  }
  return (
    <div className="ch-lama">
      <button type="button" className="btn btn-sm" disabled={sibuk} onClick={() => muat()}>
        {sibuk ? 'Memuat…' : 'Muat pesan lebih lama'}
      </button>
      {galat && <span className="ch-galat">{galat}</span>}
    </div>
  );
}

const TIPE_GAMBAR = ['image/jpeg', 'image/png', 'image/gif'];
// Upload Image for Buyer Messages TikTok juga menerima webp.
const TIPE_GAMBAR_TIKTOK = [...TIPE_GAMBAR, 'image/webp'];
const MAKS_GAMBAR = 10 * 1024 * 1024;
const MAKS_VIDEO = 30 * 1024 * 1024;
// TikTok (panduan Large File Uploads, Customer Service): maks 100 MB, MP4/MOV/WEBM.
const MAKS_VIDEO_TIKTOK = 100 * 1024 * 1024;
const TIPE_VIDEO_TIKTOK = ['video/mp4', 'video/quicktime', 'video/webm'];

// Durasi dibaca dari metadata di browser; Shopee hanya menerima 1–180 detik.
function durasiVideo(berkas) {
  return new Promise((selesai) => {
    const v = document.createElement('video');
    const url = URL.createObjectURL(berkas);
    const akhiri = (d) => { URL.revokeObjectURL(url); selesai(d); };
    v.preload = 'metadata';
    v.onloadedmetadata = () => akhiri(Number.isFinite(v.duration) ? v.duration : null);
    v.onerror = () => akhiri(null);
    v.src = url;
  });
}

function kunciBaru() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}-${Math.random().toString(36).slice(2, 12)}`;
}


/** Tempat kosong dari template, mis. [isi nomor izin edar], yang wajib diisi CS. */
const KOSONGAN = /\[[^\]\n]{2,80}\]/;
const rpSingkat = (n) => (n == null ? '' : `Rp${Math.round(n).toLocaleString('id-ID')}`);

/** Daftar produk toko atau pesanan pembeli ini untuk dijadikan kartu. */
function PilihKartu({ shopId, conv, jenis, pilih, tutup }) {
  const [cari, setCari] = useState('');
  const [data, setData] = useState(null);
  const [galat, setGalat] = useState('');

  useEffect(() => {
    let batal = false;
    const t = setTimeout(async () => {
      setGalat('');
      try {
        const p = new URLSearchParams({ shop_id: shopId, conversation_id: conv, cari: jenis === 'produk' ? cari : '' });
        const r = await fetch(`/api/chat/kartu?${p}`);
        const j = await r.json();
        if (batal) return;
        if (!j.ok) setGalat(j.error || 'Gagal memuat');
        else setData(j);
      } catch (e) { if (!batal) setGalat(e.message); }
    }, jenis === 'produk' ? 300 : 0);
    return () => { batal = true; clearTimeout(t); };
  }, [shopId, conv, jenis, cari]);

  const judul = jenis === 'produk' ? 'Kirim kartu produk' : 'Kirim kartu pesanan';
  return (
    <div className="ch-tpl" role="dialog" aria-label={judul}>
      <div className="ch-tpl-kepala">
        {jenis === 'produk' ? <>
          <label className="sr" htmlFor="ch-kartu-cari">Cari produk</label>
          <input id="ch-kartu-cari" type="search" value={cari} autoFocus placeholder="Cari nama atau SKU produk…"
                 onChange={(e) => setCari(e.target.value)} />
        </> : <b className="ch-kartu-judul">Pesanan pembeli ini</b>}
        <button type="button" className="btn btn-sm" onClick={() => tutup()}>Tutup</button>
      </div>
      {galat && <p className="ch-tpl-kosong ch-galat">{galat}</p>}
      {!galat && !data && <p className="ch-tpl-kosong">Memuat…</p>}
      {data && jenis === 'produk' && (data.produk.length ? (
        <ul className="ch-tpl-daftar">
          {data.produk.map((p) => (
            <li key={p.item_id}>
              <button type="button" className="ch-kartu-pilih"
                      onClick={() => pilih({ jenis: 'item', id: p.item_id, label: p.nama || `Produk ${p.item_id}` })}>
                {p.gambar ? <img src={p.gambar} alt="" loading="lazy" /> : <i aria-hidden="true" />}
                <span>
                  <b>{p.nama || `Produk ${p.item_id}`}</b>
                  <span>
                    {p.harga_min != null ? (p.harga_max > p.harga_min ? `${rpSingkat(p.harga_min)}–${rpSingkat(p.harga_max)}` : rpSingkat(p.harga_min)) : ''}
                    {p.stok != null ? ` · stok ${p.stok}` : ''}{p.sku ? ` · ${p.sku}` : ''}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : <p className="ch-tpl-kosong">Tidak ada produk aktif yang cocok.</p>)}
      {data && jenis === 'pesanan' && (data.pesanan.length ? (
        <ul className="ch-tpl-daftar">
          {data.pesanan.map((o) => (
            <li key={o.order_sn}>
              <button type="button" onClick={() => pilih({ jenis: 'order', id: o.order_sn, label: `Pesanan ${o.order_sn}` })}>
                <b>{o.order_sn}{o.status ? <span className="ch-tpl-toko">{o.status}</span> : null}</b>
                <span>{o.dibuat ? new Date(o.dibuat).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }) : ''}{o.isi ? ` · ${o.isi}` : ''}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : <p className="ch-tpl-kosong">Belum ada pesanan pembeli ini yang tersimpan di Segawe.</p>)}
    </div>
  );
}

/**
 * Kotak balas. Pesan terkirim ke pembeli dan tidak bisa ditarik.
 * Kunci sinkron (useRef) mengunci tombol sebelum render berikutnya, jadi
 * dua ketukan cepat tidak menghasilkan dua permintaan. Server juga menolak
 * kunci kiriman yang sama.
 */
export function KotakBalas({ shopId, conv, template = [], pembeli = '', toko = '', platform = 'shopee' }) {
  // TikTok: teks, gambar, video, dan kartu produk. Kartu pesanan masih khusus Shopee.
  const tiktok = platform === 'tiktok';
  const tipeGambar = tiktok ? TIPE_GAMBAR_TIKTOK : TIPE_GAMBAR;
  const router = useRouter();
  const [teks, setTeks] = useState('');
  const [panel, setPanel] = useState('');
  const [cariTpl, setCariTpl] = useState('');
  const teksRef = useRef(null);
  const [gambar, setGambar] = useState(null);
  const [video, setVideo] = useState(null);
  const [kartu, setKartu] = useState(null);
  const [sibuk, setSibuk] = useState(false);
  const [pesan, setPesan] = useState(null);
  const [kutip, setKutip] = useState(null);
  const [enterKirim, setEnterKirim] = useState(true);
  const kunci = useRef(false);
  const berkasRef = useRef(null);
  const videoRef = useRef(null);
  const media = !!gambar || !!video;
  const lampiran = media || !!kartu;

  // Di layar sentuh tidak ada Shift, jadi Enter tetap baris baru dan kirim lewat tombol.
  useEffect(() => { setEnterKirim(!window.matchMedia('(pointer: coarse)').matches); }, []);

  useEffect(() => { setKutip(null); }, [shopId, conv]);

  useEffect(() => {
    const tangkap = (e) => {
      setKutip({ teks: String(e.detail?.teks || '').replace(/\s+/g, ' ').trim(), dari: e.detail?.dari || '' });
      requestAnimationFrame(() => teksRef.current?.focus());
    };
    window.addEventListener('ch-kutip', tangkap);
    return () => window.removeEventListener('ch-kutip', tangkap);
  }, []);

  // Shopee API tidak punya parameter kutipan, jadi kutipan dikirim sebagai baris teks di atas balasan.
  const awalanKutip = kutip ? `"${kutip.teks.length > 80 ? `${kutip.teks.slice(0, 79)}…` : kutip.teks}"\n` : '';

  function pilihGambar(e) {
    const b = e.target.files?.[0] || null;
    setPesan(null);
    if (b && !tipeGambar.includes(b.type)) { setPesan({ jenis: 'galat', teks: tiktok ? 'Gambar harus JPG, PNG, GIF, atau WEBP.' : 'Gambar harus JPG, PNG, atau GIF.' }); e.target.value = ''; return; }
    if (b && b.size > MAKS_GAMBAR) { setPesan({ jenis: 'galat', teks: 'Gambar lebih dari 10 MB.' }); e.target.value = ''; return; }
    setGambar(b);
  }

  async function pilihVideo(e) {
    const b = e.target.files?.[0] || null;
    setPesan(null);
    if (!b) { setVideo(null); return; }
    const tolak = (teks) => { setPesan({ jenis: 'galat', teks }); e.target.value = ''; setVideo(null); };
    if (!b.type.startsWith('video/')) return tolak('Berkas harus video.');
    if (tiktok) {
      if (!TIPE_VIDEO_TIKTOK.includes(b.type)) return tolak('Video TikTok harus MP4, MOV, atau WEBM.');
      if (b.size > MAKS_VIDEO_TIKTOK) return tolak('Video lebih dari 100 MB.');
      setVideo(b);
      return;
    }
    if (b.size > MAKS_VIDEO) return tolak('Video lebih dari 30 MB.');
    const d = await durasiVideo(b);
    if (d !== null && (d < 1 || d > 180)) return tolak(`Durasi video ${Math.round(d)} detik. Shopee hanya menerima 1–180 detik.`);
    setVideo(b);
  }

  function hapusVideo() {
    setVideo(null);
    if (videoRef.current) videoRef.current.value = '';
  }

  function isiKotak(isi) {
    setTeks((lama) => (lama.trim() ? `${lama.trimEnd()}\n${isi}` : isi));
    setPanel('');
    setCariTpl('');
    setPesan(null);
    requestAnimationFrame(() => teksRef.current?.focus());
  }

  function hapusGambar() {
    setGambar(null);
    if (berkasRef.current) berkasRef.current.value = '';
  }

  function bersihkanTerkirim() {
    if (gambar) hapusGambar();
    else if (video) hapusVideo();
    else if (kartu) setKartu(null);
    else { setTeks(''); setKutip(null); }
  }

  async function kirim() {
    const isi = teks.trim() ? `${awalanKutip}${teks.trim()}` : '';
    if (kunci.current || (!isi && !lampiran) || isi.length > BATAS_TEKS || (!lampiran && KOSONGAN.test(isi))) return;
    kunci.current = true;
    setSibuk(true); setPesan(null);
    const fd = new FormData();
    fd.set('kunci', kunciBaru());
    fd.set('shop_id', String(shopId));
    fd.set('conversation_id', String(conv));
    if (gambar) fd.set('gambar', gambar);
    else if (video) fd.set('video', video);
    else if (kartu?.jenis === 'item') fd.set('item_id', kartu.id);
    else if (kartu?.jenis === 'order') fd.set('order_sn', kartu.id);
    else fd.set('teks', isi);
    try {
      const r = await fetch('/api/chat/kirim', { method: 'POST', body: fd });
      const t = await r.text();
      let j;
      try { j = JSON.parse(t); } catch { j = { status: 'belum_pasti', galat: `Balasan server tidak terbaca (HTTP ${r.status})` }; }
      if (j.status === 'terkirim') {
        bersihkanTerkirim();
        setPesan({ jenis: 'ok', teks: 'Terkirim.' });
      } else if (j.status === 'belum_pasti') {
        bersihkanTerkirim();
        setPesan({ jenis: 'galat', teks: `Belum pasti terkirim: ${j.galat || ''} Jangan kirim ulang sebelum dicek.` });
      } else {
        setPesan({ jenis: 'galat', teks: `Gagal: ${j.galat || j.error || 'ditolak'}. Boleh dikirim ulang.` });
      }
    } catch (e) {
      // Permintaan mungkin sudah sampai ke server; perlakukan sebagai belum pasti.
      setPesan({ jenis: 'galat', teks: `Koneksi terputus (${e.message}). Belum pasti terkirim; jangan kirim ulang sebelum halaman dimuat ulang.` });
      bersihkanTerkirim();
    } finally {
      kunci.current = false;
      setSibuk(false);
      router.refresh();
    }
  }

  const panjang = teks.trim() ? (awalanKutip + teks.trim()).length : 0;
  const kepanjangan = panjang > BATAS_TEKS;
  const adaKosongan = !lampiran && KOSONGAN.test(teks);
  const kata = cariTpl.trim().toLowerCase();
  const tplTampil = kata
    ? template.filter((t) => t.judul.toLowerCase().includes(kata) || t.isi.toLowerCase().includes(kata))
    : template;
  const alihPanel = (nama) => setPanel((p) => (p === nama ? '' : nama));

  return (
    <div className="ch-balas">
      {panel === 'template' && (
        <div className="ch-tpl" role="dialog" aria-label="Template balasan">
          <div className="ch-tpl-kepala">
            <label className="sr" htmlFor="ch-tpl-cari">Cari template</label>
            <input id="ch-tpl-cari" type="search" value={cariTpl} autoFocus
                   placeholder="Cari template…" onChange={(e) => setCariTpl(e.target.value)} />
            <a className="btn btn-sm" href="/chat/template">Kelola</a>
            <button type="button" className="btn btn-sm" onClick={() => setPanel('')}>Tutup</button>
          </div>
          {tplTampil.length ? (
            <ul className="ch-tpl-daftar">
              {tplTampil.map((t) => (
                <li key={t.id}>
                  <button type="button" onClick={() => isiKotak(isiTemplate(t.isi, { pembeli, toko }))}>
                    <b>{t.judul}{t.shop_id ? <span className="ch-tpl-toko">khusus toko ini</span> : null}</b>
                    <span>{isiTemplate(t.isi, { pembeli, toko })}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="ch-tpl-kosong">
              {template.length ? 'Tidak ada template yang cocok.' : <>Belum ada template. <a href="/chat/template">Buat template</a></>}
            </p>
          )}
        </div>
      )}
      {(panel === 'produk' || panel === 'pesanan') && (
        <PilihKartu shopId={shopId} conv={conv} jenis={panel} tutup={() => setPanel('')}
                    pilih={(k) => { setKartu(k); setPanel(''); setPesan(null); }} />
      )}
      {kutip && !lampiran && (
        <div className="ch-kutip-aktif">
          <span><small>Membalas {kutip.dari}</small>{kutip.teks}</span>
          <button type="button" className="btn btn-sm" aria-label="Batalkan kutipan" onClick={() => setKutip(null)}>Batal</button>
        </div>
      )}
      <label className="sr" htmlFor="ch-balas-teks">Balasan</label>
      <textarea id="ch-balas-teks" ref={teksRef} rows={3} value={teks} disabled={sibuk || lampiran}
                placeholder={gambar ? 'Gambar dikirim tanpa teks. Hapus gambar untuk menulis.'
                  : video ? 'Video dikirim tanpa teks. Hapus video untuk menulis.'
                  : kartu ? 'Kartu dikirim tanpa teks. Hapus kartu untuk menulis.'
                  : enterKirim ? 'Tulis balasan… (Enter kirim, Shift+Enter baris baru)' : 'Tulis balasan…'}
                onChange={(e) => setTeks(e.target.value)}
                onKeyDown={(e) => {
                  if (enterKirim && e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    kirim();
                  }
                }} />
      <div className="ch-balas-aksi">
        <button type="button" className="btn btn-sm" aria-expanded={panel === 'template'} disabled={sibuk || lampiran}
                onClick={() => alihPanel('template')}>
          Template
        </button>
        <label className="btn btn-sm ch-unggah">
          <input ref={berkasRef} type="file" accept={tipeGambar.join(',')} className="sr"
                 disabled={sibuk || !!teks.trim() || !!kartu || !!video} onChange={(e) => pilihGambar(e)} />
          Gambar
        </label>
        <label className="btn btn-sm ch-unggah">
          <input ref={videoRef} type="file" accept={tiktok ? TIPE_VIDEO_TIKTOK.join(',') : 'video/*'} className="sr"
                 disabled={sibuk || !!teks.trim() || !!kartu || !!gambar} onChange={(e) => pilihVideo(e)} />
          Video
        </label>
        <button type="button" className="btn btn-sm" aria-expanded={panel === 'produk'} disabled={sibuk || !!teks.trim() || media}
                onClick={() => alihPanel('produk')}>
          Produk
        </button>
        {!tiktok && (
          <button type="button" className="btn btn-sm" aria-expanded={panel === 'pesanan'} disabled={sibuk || !!teks.trim() || media}
                  onClick={() => alihPanel('pesanan')}>
            Pesanan
          </button>
        )}
        {gambar && (
          <span className="ch-lampiran">
            {gambar.name}
            <button type="button" className="btn btn-sm" disabled={sibuk} onClick={() => hapusGambar()}>Hapus</button>
          </span>
        )}
        {video && (
          <span className="ch-lampiran">
            {video.name}
            <button type="button" className="btn btn-sm" disabled={sibuk} onClick={() => hapusVideo()}>Hapus</button>
          </span>
        )}
        {kartu && (
          <span className="ch-lampiran">
            {kartu.jenis === 'item' ? 'Kartu produk: ' : 'Kartu pesanan: '}{kartu.label}
            <button type="button" className="btn btn-sm" disabled={sibuk} onClick={() => setKartu(null)}>Hapus</button>
          </span>
        )}
        {!lampiran && panjang > 0 && (
          <span className={'ch-hitung' + (kepanjangan ? ' lewat' : '')}>{panjang}/{BATAS_TEKS}</span>
        )}
        <button type="button" className="btn btn-primary ch-kirim"
                disabled={sibuk || (!teks.trim() && !lampiran) || kepanjangan || adaKosongan}
                onClick={() => kirim()}>
          {sibuk ? (video ? 'Mengunggah video…' : 'Mengirim…') : 'Kirim'}
        </button>
      </div>
      {kepanjangan && <p className="ch-galat" role="status">Terlalu panjang: {tiktok ? 'pesan teks' : 'Shopee menolak pesan teks lebih dari'} {tiktok ? `maksimal ${BATAS_TEKS}` : BATAS_TEKS} karakter.</p>}
      {adaKosongan && <p className="ch-galat" role="status">Masih ada bagian dalam kurung siku, mis. {teks.match(KOSONGAN)[0]}. Isi atau hapus dulu sebelum mengirim.</p>}
      {pesan && <p className={pesan.jenis === 'ok' ? 'ch-ok' : 'ch-galat'} role="status">{pesan.teks}</p>}
    </div>
  );
}