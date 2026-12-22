'use client';
import { useState } from 'react';

/**
 * TikTok Ads (Marketing API): tombol Tarik sekarang, muat ulang daftar toko
 * GMV Max, dan pemetaan akun iklan / toko GMV Max → toko NSC.
 */
export default function IklanApi({ peta, tokoNsc, bolehKelola }) {
  const [sibuk, setSibuk] = useState('');
  const [pesan, setPesan] = useState(null);

  async function kirim(url, body, label) {
    setSibuk(label); setPesan(null);
    const r = await fetch(url, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}),
    });
    const j = await r.json().catch(() => ({ ok: false, error: `HTTP ${r.status}` }));
    setSibuk('');
    return j;
  }

  async function tarik(hari = 7) {
    const j = await kirim('/api/tiktok-ads/tarik', { hari }, hari > 7 ? 'tarik30' : 'tarik');
    if (j.error) return setPesan({ err: true, teks: j.error });
    const teks = `${j.dari} … ${j.sampai}: ${j.toko} toko, ${j.baris} hari tersimpan`
      + (j.galat?.length ? ` · GAGAL: ${j.galat.join(' · ')}` : '')
      + (j.peringatan?.length ? ` · ${j.peringatan.join(' · ')}` : '');
    setPesan({ err: !!j.galat?.length, teks });
    if (!j.galat?.length) setTimeout(() => location.reload(), 1200);
  }

  async function segarkan() {
    const j = await kirim('/api/tiktok-ads/peta', { aksi: 'segarkan' }, 'segarkan');
    if (j.error) return setPesan({ err: true, teks: j.error });
    setPesan({ err: !!j.galat?.length, teks: `${j.toko} toko GMV Max dimuat` + (j.galat?.length ? ` · GAGAL: ${j.galat.join(' · ')}` : '') });
    setTimeout(() => location.reload(), 800);
  }

  async function simpan(p, shopId) {
    const j = await kirim('/api/tiktok-ads/peta',
      { aksi: 'simpan', advertiser_id: p.advertiser_id, store_id: p.store_id, shop_id: shopId }, 'simpan');
    if (!j.ok) return setPesan({ err: true, teks: j.error || 'Gagal menyimpan pemetaan' });
    setPesan({ err: false, teks: shopId ? 'Pemetaan tersimpan. Klik Tarik sekarang untuk mengisi biayanya.' : 'Pemetaan dilepas.' });
    setTimeout(() => location.reload(), 800);
  }

  return (
    <div style={{ display: 'grid', gap: 10 }}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <button className="btn btn-sm btn-primary" disabled={!!sibuk} onClick={() => tarik(7)}>
          {sibuk === 'tarik' ? 'Menarik…' : 'Tarik sekarang'}
        </button>
        <button className="btn btn-sm" disabled={!!sibuk} onClick={() => tarik(29)}
                title="Sekali jalan: 30 hari terakhir termasuk hari ini (batas laporan harian TikTok)">
          {sibuk === 'tarik30' ? 'Menarik 30 hari…' : 'Tarik 30 hari'}
        </button>
        {bolehKelola && (
          <button className="btn btn-sm" disabled={!!sibuk} onClick={segarkan}>
            {sibuk === 'segarkan' ? 'Memuat…' : 'Muat ulang daftar toko GMV Max'}
          </button>
        )}
        {pesan && <span className={pesan.err ? 'err' : 't-mute'} style={{ fontSize: 12.5 }}>{pesan.teks}</span>}
      </div>

      {peta.length > 0 && (
        <div className="table-wrap"><table>
          <thead><tr><th>Akun iklan</th><th>Toko GMV Max</th><th>Store ID</th><th>Toko Segawe</th></tr></thead>
          <tbody>
            {peta.map((p) => (
              <tr key={p.advertiser_id + '-' + p.store_id}>
                <td>{p.advertiser_name || '—'}<div className="mono t-mute" style={{ fontSize: 11.5 }}>{p.advertiser_id}</div></td>
                <td>{p.store_name || '—'}
                  {p.gmv_max_tersedia === false && <span className="badge b-warn" style={{ marginLeft: 6 }}>GMV Max tidak tersedia</span>}</td>
                <td className="mono t-mute">{p.store_id}</td>
                <td>
                  {bolehKelola ? (
                    <select defaultValue={p.shop_id || ''} disabled={!!sibuk}
                            onChange={(e) => simpan(p, e.target.value)} style={{ minHeight: 30, fontSize: 12.5 }}>
                      <option value="">— tidak disinkron —</option>
                      {tokoNsc.map((t) => <option key={t.shop_id} value={t.shop_id}>{t.shop_name || t.shop_id}</option>)}
                    </select>
                  ) : (tokoNsc.find((t) => t.shop_id === p.shop_id)?.shop_name || (p.shop_id ? p.shop_id : '—'))}
                </td>
              </tr>
            ))}
          </tbody>
        </table></div>
      )}
    </div>
  );
}
