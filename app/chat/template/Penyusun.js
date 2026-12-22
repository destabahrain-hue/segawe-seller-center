'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { BATAS_TEKS, BATAS_JUDUL, PENANDA, isiTemplate } from '@/lib/chat-template';

const KOSONG = { id: '', judul: '', isi: '', shop_id: '' };
const CONTOH = { pembeli: 'budi_santoso', toko: 'nama toko' };

async function kirimJson(url, metode, body) {
  const r = await fetch(url, { method: metode, headers: { 'Content-Type': 'application/json' },
                               body: body ? JSON.stringify(body) : undefined });
  const t = await r.text();
  try { return JSON.parse(t); } catch { return { ok: false, error: `Balasan server tidak terbaca (HTTP ${r.status})` }; }
}

export default function Penyusun({ toko, template }) {
  const router = useRouter();
  const [form, setForm] = useState(KOSONG);
  const [sibuk, setSibuk] = useState(false);
  const [pesan, setPesan] = useState(null);
  const isiRef = useRef(null);
  const formRef = useRef(null);
  const kursor = useRef(null);

  // Posisi kursor dipasang setelah React menulis nilai baru ke textarea.
  useEffect(() => {
    const el = isiRef.current;
    if (kursor.current == null || !el) return;
    el.focus();
    el.setSelectionRange(kursor.current, kursor.current);
    kursor.current = null;
  }, [form.isi]);
  const namaToko = Object.fromEntries(toko.map((t) => [t.shop_id, t.nama]));

  const panjangJudul = form.judul.trim().length;
  const panjangIsi = form.isi.trim().length;
  const bolehSimpan = !sibuk && panjangJudul > 0 && panjangJudul <= BATAS_JUDUL && panjangIsi > 0 && panjangIsi <= BATAS_TEKS;

  function ubah(kunci, nilai) {
    setForm((f) => ({ ...f, [kunci]: nilai }));
    setPesan(null);
  }

  function sisipkan(penanda) {
    const el = isiRef.current;
    const awal = el ? el.selectionStart : form.isi.length;
    const akhir = el ? el.selectionEnd : form.isi.length;
    kursor.current = awal + penanda.length;
    ubah('isi', form.isi.slice(0, awal) + penanda + form.isi.slice(akhir));
  }

  function mulaiUbah(t) {
    setForm({ id: t.id, judul: t.judul, isi: t.isi, shop_id: t.shop_id || '' });
    setPesan(null);
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    requestAnimationFrame(() => isiRef.current?.focus());
  }

  function batal() {
    setForm(KOSONG);
    setPesan(null);
  }

  async function simpan() {
    if (!bolehSimpan) return;
    setSibuk(true); setPesan(null);
    const j = await kirimJson('/api/chat/template', 'POST', {
      id: form.id || undefined, judul: form.judul, isi: form.isi, shop_id: form.shop_id || null,
    });
    setSibuk(false);
    if (!j.ok) { setPesan({ jenis: 'err', teks: j.error || 'Gagal menyimpan' }); return; }
    setPesan({ jenis: 'ok', teks: form.id ? 'Perubahan disimpan.' : 'Template disimpan.' });
    setForm(KOSONG);
    router.refresh();
  }

  async function hapus(t) {
    if (!window.confirm(`Hapus template "${t.judul}"?`)) return;
    setSibuk(true); setPesan(null);
    const j = await kirimJson(`/api/chat/template?id=${encodeURIComponent(t.id)}`, 'DELETE');
    setSibuk(false);
    if (!j.ok) { setPesan({ jenis: 'err', teks: j.error || 'Gagal menghapus' }); return; }
    if (form.id === t.id) setForm(KOSONG);
    setPesan({ jenis: 'ok', teks: `Template "${t.judul}" dihapus.` });
    router.refresh();
  }

  const umum = template.filter((t) => !t.shop_id);
  const perToko = toko.map((t) => ({ ...t, isi: template.filter((x) => x.shop_id === t.shop_id) })).filter((t) => t.isi.length);
  const yatim = template.filter((t) => t.shop_id && !namaToko[t.shop_id]);

  return (
    <div className="tb-tata">
      <section className="card tb-form" ref={formRef} aria-labelledby="tb-judul-form">
        <div className="card-head"><h2 id="tb-judul-form">{form.id ? 'Ubah template' : 'Template baru'}</h2></div>
        <div className="card-body tb-isi-form">
          <div className="field">
            <label htmlFor="tb-judul">Judul (hanya terlihat oleh CS)</label>
            <input id="tb-judul" value={form.judul} maxLength={BATAS_JUDUL} placeholder="mis. Izin edar Kemenkes"
                   onChange={(e) => ubah('judul', e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="tb-toko">Berlaku di</label>
            <select id="tb-toko" value={form.shop_id} onChange={(e) => ubah('shop_id', e.target.value)}>
              <option value="">Semua toko</option>
              {toko.map((t) => <option key={t.shop_id} value={t.shop_id}>{t.nama}</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor="tb-isi">Isi balasan</label>
            <textarea id="tb-isi" ref={isiRef} rows={6} value={form.isi}
                      placeholder="Halo kak {pembeli}, terima kasih sudah bertanya…"
                      onChange={(e) => ubah('isi', e.target.value)} />
            <div className="tb-bantu">
              <span>Sisipkan:</span>
              {PENANDA.map(([p, ket]) => (
                <button key={p} type="button" className="btn btn-sm" aria-label={`Sisipkan ${p}, diganti ${ket}`}
                        title={`Diganti ${ket} saat dipakai`}
                        onClick={() => sisipkan(p)}>{p}</button>
              ))}
              <span className={'tb-hitung' + (panjangIsi > BATAS_TEKS ? ' lewat' : '')}>{panjangIsi}/{BATAS_TEKS}</span>
            </div>
            {panjangIsi > BATAS_TEKS && <p className="err">Shopee menolak pesan teks lebih dari {BATAS_TEKS} karakter.</p>}
          </div>
          {form.isi.trim() && (
            <div className="tb-pratinjau">
              <span>Pratinjau</span>
              <p>{isiTemplate(form.isi, CONTOH)}</p>
            </div>
          )}
          <div className="tb-aksi">
            {form.id && <button type="button" className="btn" disabled={sibuk} onClick={() => batal()}>Batal</button>}
            <button type="button" className="btn btn-primary" disabled={!bolehSimpan} onClick={() => simpan()}>
              {sibuk ? 'Menyimpan…' : form.id ? 'Simpan perubahan' : 'Simpan template'}
            </button>
          </div>
          {pesan && <p className={pesan.jenis} role="status">{pesan.teks}</p>}
          <p className="tb-catatan">
            Template hanya mengisi kotak balas. Pesan tetap dikirim setelah CS membaca ulang dan menekan Kirim.
          </p>
        </div>
      </section>

      <section className="tb-daftar" aria-label="Daftar template">
        {!template.length && (
          <div className="card"><div className="empty">
            <h3>Belum ada template</h3>
            <p>Tulis jawaban untuk pertanyaan yang sering muncul, misalnya izin edar, cara pakai, atau jadwal kirim.</p>
          </div></div>
        )}
        {umum.length > 0 && <Kelompok judul="Semua toko" isi={umum} aktif={form.id} sibuk={sibuk} ubah={mulaiUbah} hapus={hapus} />}
        {perToko.map((t) => (
          <Kelompok key={t.shop_id} judul={t.nama} isi={t.isi} aktif={form.id} sibuk={sibuk} ubah={mulaiUbah} hapus={hapus} />
        ))}
        {yatim.length > 0 && <Kelompok judul="Toko tidak aktif" isi={yatim} aktif={form.id} sibuk={sibuk} ubah={mulaiUbah} hapus={hapus} />}
      </section>
    </div>
  );
}

function Kelompok({ judul, isi, aktif, sibuk, ubah, hapus }) {
  return (
    <div className="card">
      <div className="card-head"><h2>{judul}</h2><span className="tb-n">{isi.length} template</span></div>
      <ul className="tb-list">
        {isi.map((t) => (
          <li key={t.id} className={aktif === t.id ? 'aktif' : undefined}>
            <div className="tb-teks">
              <b>{t.judul}</b>
              <p>{t.isi}</p>
              {t.oleh && <small>Terakhir diubah {t.oleh}</small>}
            </div>
            <div className="tb-tombol">
              <button type="button" className="btn btn-sm" disabled={sibuk} onClick={() => ubah(t)}>Ubah</button>
              <button type="button" className="btn btn-sm btn-ghost tb-hapus" disabled={sibuk} onClick={() => hapus(t)}>Hapus</button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
