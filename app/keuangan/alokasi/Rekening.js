'use client';
import { useState } from 'react';

const rp = (n) => 'Rp ' + new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 }).format(Number(n) || 0);
const waktu = (t) => new Date(t).toLocaleString('id-ID', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });

async function kirim(data) {
  const r = await fetch('/api/rekening', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
  const j = await r.json();
  if (!j.ok) throw new Error(j.error || 'Gagal');
}

export default function Rekening({ data }) {
  const [catat, setCatat] = useState(null);      // { id, nama } rekening yang sedang diisi saldonya
  const [nilai, setNilai] = useState('');
  const [catatan, setCatatan] = useState('');
  const [baru, setBaru] = useState(null);        // { nama, bank }
  const [mut, setMut] = useState({ rekening_id: '', arah: 'keluar', nominal: '', keterangan: '' });
  const [err, setErr] = useState('');
  const [sibuk, setSibuk] = useState(false);

  async function jalan(fn) {
    setErr(''); setSibuk(true);
    try { await fn(); location.reload(); } catch (e) { setErr(e.message); setSibuk(false); }
  }

  if (!mut.rekening_id && data.baris[0]) mut.rekening_id = String(data.baris[0].id);

  return (
    <div className="card" style={{ marginBottom: 'var(--s4)' }}>
      <div className="card-head">
        <h2>Saldo rekening bank</h2>
        <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span className="t-strong">{rp(data.total)}</span>
          <button className="btn btn-sm" onClick={() => setBaru({ nama: '', bank: '' })}>Tambah rekening</button>
        </span>
      </div>

      {baru && (
        <div className="card-body" style={{ borderBottom: '1px solid var(--line)' }}>
          <div className="form-row">
            <div className="field" style={{ minWidth: 220 }}><label>Nama rekening</label>
              <input value={baru.nama} onChange={(e) => setBaru({ ...baru, nama: e.target.value })}
                     placeholder="mis. Operasional Segawe" /></div>
            <div className="field"><label>Bank</label>
              <input value={baru.bank} onChange={(e) => setBaru({ ...baru, bank: e.target.value })} placeholder="mis. BCA" /></div>
            <button className="btn btn-primary" disabled={sibuk}
                    onClick={() => jalan(() => kirim({ aksi: 'rekening_simpan', ...baru }))}>Simpan</button>
            <button className="btn" onClick={() => setBaru(null)}>Batal</button>
          </div>
        </div>
      )}

      <div className="table-wrap">
        <table>
          <thead><tr><th>Rekening</th><th className="t-right">Foto saldo</th>
            <th className="t-right">Mutasi sesudahnya</th><th className="t-right">Saldo berjalan</th>
            <th>Foto terakhir dicatat</th><th></th></tr></thead>
          <tbody>
            {data.baris.map((r) => (
              <tr key={r.id}>
                <td><div className="tt">{r.nama}</div><div className="st">{r.bank || '—'}</div></td>
                <td className="t-num">{r.foto == null ? <span className="t-mute">belum diisi</span> : rp(r.foto)}</td>
                <td className="t-num" style={Number(r.perubahan) ? { color: Number(r.perubahan) < 0 ? 'var(--neg)' : 'var(--pos)' } : undefined}>
                  {Number(r.perubahan)
                    ? <>{Number(r.perubahan) < 0 ? '−' : '+'}{rp(Math.abs(Number(r.perubahan)))}
                        <div className="st">{r.n_mutasi} mutasi</div></>
                    : <span className="t-mute">—</span>}</td>
                <td className="t-num t-strong">{rp(r.saldo)}</td>
                <td className="t-mute">{r.created_at ? <>{waktu(r.created_at)}{r.oleh ? ` · ${r.oleh}` : ''}
                  {r.catatan ? <div className="st">{r.catatan}</div> : null}</> : '—'}</td>
                <td style={{ whiteSpace: 'nowrap' }}>
                  {catat?.id === r.id ? (
                    <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
                      <input type="number" value={nilai} autoFocus placeholder="saldo sekarang" style={{ width: 150, height: 32 }}
                             onChange={(e) => setNilai(e.target.value)} />
                      <input value={catatan} placeholder="catatan (opsional)" style={{ width: 160, height: 32 }}
                             onChange={(e) => setCatatan(e.target.value)} />
                      <button className="btn btn-sm btn-primary" disabled={sibuk} onClick={() => jalan(() =>
                        kirim({ aksi: 'saldo_catat', rekening_id: r.id, saldo: nilai, catatan }))}>Simpan</button>
                      <button className="btn btn-sm" onClick={() => setCatat(null)}>Batal</button>
                    </span>
                  ) : (
                    <>
                      <button className="btn btn-sm btn-primary" onClick={() => { setCatat(r); setNilai(''); setCatatan(''); }}>
                        Catat saldo</button>{' '}
                      <button className="btn btn-sm btn-ghost" onClick={() =>
                        confirm(`Arsipkan rekening ${r.nama}? Riwayat saldonya tetap tersimpan.`)
                        && jalan(() => kirim({ aksi: 'rekening_arsip', id: r.id }))}>Arsipkan</button>
                    </>
                  )}
                </td>
              </tr>
            ))}
            {!data.baris.length && <tr><td colSpan={6} className="t-mute">
              Belum ada rekening. Tekan "Tambah rekening" lalu catat saldonya.</td></tr>}
          </tbody>
        </table>
      </div>

      {data.mutasi.length > 0 && (
        <div className="table-wrap" style={{ borderTop: '1px solid var(--line)' }}>
          <table>
            <thead><tr><th>Mutasi terbaru</th><th className="t-right">Nominal</th><th>Sumber</th><th></th></tr></thead>
            <tbody>
              {data.mutasi.map((m) => (
                <tr key={m.id}>
                  <td>{m.nama}<div className="st">{waktu(m.created_at)}{m.keterangan ? ` · ${m.keterangan}` : ''}</div></td>
                  <td className="t-num" style={{ color: m.arah === 'keluar' ? 'var(--neg)' : 'var(--pos)' }}>
                    {m.arah === 'keluar' ? '−' : '+'}{rp(m.nominal)}</td>
                  <td>{m.sumber === 'po'
                    ? <span className="badge b-info">Bayar PO{m.po_nomor ? ` ${m.po_nomor}` : ''}</span>
                    : <span className="badge b-mute">Manual</span>}</td>
                  <td>{m.sumber === 'po'
                    ? <span className="t-mute" style={{ fontSize: 12 }}>hapus lewat PO</span>
                    : <button className="btn btn-sm btn-ghost" onClick={() =>
                        confirm('Hapus mutasi ini?') && jalan(() => kirim({ aksi: 'mutasi_hapus', id: m.id }))}>Hapus</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {data.riwayat.length > 0 && (
        <div className="table-wrap" style={{ borderTop: '1px solid var(--line)' }}>
          <table>
            <thead><tr><th>Riwayat pencatatan</th><th className="t-right">Saldo</th><th>Oleh</th><th></th></tr></thead>
            <tbody>
              {data.riwayat.map((h) => (
                <tr key={h.id}>
                  <td>{h.nama}<div className="st">{waktu(h.created_at)}{h.catatan ? ` · ${h.catatan}` : ''}</div></td>
                  <td className="t-num">{rp(h.saldo)}</td>
                  <td className="t-mute">{h.oleh || '—'}</td>
                  <td><button className="btn btn-sm btn-ghost" onClick={() =>
                    confirm('Hapus catatan saldo ini? Saldo berjalan kembali ke catatan sebelumnya.')
                    && jalan(() => kirim({ aksi: 'saldo_hapus', id: h.id }))}>Hapus</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="card-body">
        {data.baris.length > 0 && (
          <div className="form-row" style={{ marginBottom: 'var(--s3)' }}>
            <div className="field"><label>Catat mutasi lain</label>
              <select value={mut.rekening_id} onChange={(e) => setMut({ ...mut, rekening_id: e.target.value })}>
                {data.baris.map((r) => <option key={r.id} value={String(r.id)}>{r.nama}</option>)}
              </select></div>
            <div className="field"><label>Arah</label>
              <select value={mut.arah} onChange={(e) => setMut({ ...mut, arah: e.target.value })}>
                <option value="keluar">Keluar</option>
                <option value="masuk">Masuk</option>
              </select></div>
            <div className="field"><label>Nominal</label>
              <input type="number" value={mut.nominal} style={{ width: 150 }}
                     onChange={(e) => setMut({ ...mut, nominal: e.target.value })} /></div>
            <div className="field" style={{ flex: 1, minWidth: 180 }}><label>Keterangan</label>
              <input value={mut.keterangan} placeholder="mis. tarik dana Shopee, bayar gaji"
                     onChange={(e) => setMut({ ...mut, keterangan: e.target.value })} /></div>
            <button className="btn" disabled={sibuk} onClick={() => jalan(() => kirim({ aksi: 'mutasi_catat', ...mut }))}>
              Simpan mutasi</button>
          </div>
        )}
        <p className="t-mute" style={{ fontSize: 12.5, margin: 0 }}>
          <b>Foto saldo</b> adalah angka yang kamu ketik dari mutasi bank; <b>mutasi sesudahnya</b> adalah
          pemasukan/pengeluaran yang dicatat di sini setelah foto itu. Saldo berjalan = foto saldo + mutasi tersebut.
          Catat <b>foto saldo</b> baru tiap beberapa hari dengan angka asli dari bank; begitu dicatat, hitungan mutasi
          dimulai ulang dari situ, jadi pengeluaran yang tidak dicatat (gaji, listrik) tidak menumpuk jadi selisih.
        </p>
        {err && <p className="err">{err}</p>}
      </div>
    </div>
  );
}
