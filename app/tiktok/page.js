import Shell from '../Shell';
import { Kpi, Catatan, Kosong } from '../UI';
import { ensureSchema } from '@/lib/db';
import { tokoTiktok } from '@/lib/tiktok';
import { ringkasTiktok, statusTarikTiktok } from '@/lib/tiktok-sync';
import { daftarIklanTiktok } from '@/lib/tiktok-laporan';
import { sesi } from '@/lib/auth';
import { statusAds } from '@/lib/tiktok-ads';
import Tarik from './Tarik';
import Iklan from './Iklan';
import IklanApi from './IklanApi';
import { jam, rp, num, tgl } from '@/lib/fmt';

export const dynamic = 'force-dynamic';

export default async function TikTok({ searchParams = {} }) {
  await ensureSchema();
  const s = sesi();
  const bolehKelola = !!(s?.master || s?.kelola);
  const ads = await statusAds().catch((e) => ({ galat: e.message, siap: false, akun: [], peta: [], akunBukanWib: [] }));
  const [toko, r] = await Promise.all([tokoTiktok(), ringkasTiktok()]);
  const status = Object.fromEntries(await Promise.all(
    toko.map(async (t) => [t.shop_id, await statusTarikTiktok(t.shop_id)])));
  const iklan = Object.fromEntries(await Promise.all(
    toko.map(async (t) => [t.shop_id, await daftarIklanTiktok(t.shop_id, { hari: 60 })])));
  const siap = !!process.env.TIKTOK_APP_KEY && !!process.env.TIKTOK_APP_SECRET;
  const aktif = toko.filter((t) => t.status === 'active').length;

  return (
    <Shell judul="TikTok Shop" rute="/toko"
           kanan={<a className="btn btn-sm" href="/toko">Toko Shopee</a>}>
      <div className="kpi-row">
        <Kpi label="Toko terhubung" nilai={String(aktif)} sub={`${toko.length} tercatat`} />
        <Kpi label="Kunci aplikasi" nilai={siap ? 'Terisi' : 'Belum diisi'}
             warna={siap ? undefined : 'var(--neg)'} sub="TIKTOK_APP_KEY & SECRET" />
        <Kpi label="Pesanan tersimpan" nilai={num(r.pesanan)}
             sub={r.terawal ? `sejak ${tgl(r.terawal)}` : 'belum ditarik'} />
        <Kpi label="Omzet bulan ini" nilai={rp(Number(r.omzet_bulan_ini))}
             sub="pesanan sah, sebelum potongan" />
        <Kpi label="Cair bulan ini" nilai={rp(Number(r.cair_bulan_ini))}
             sub={`${num(r.statement)} statement · ${num(r.retur)} retur`} />
      </div>

      {!siap && (
        <Catatan>
          Isi <b>TIKTOK_APP_KEY</b> dan <b>TIKTOK_APP_SECRET</b> di Railway lebih dulu. Tanpa
          keduanya, otorisasi toko akan gagal saat menukar code jadi token.
        </Catatan>
      )}

      <div className="card">
        <div className="card-head">
          <h2>Toko TikTok</h2>
          {bolehKelola && siap && (
            <a className="btn btn-sm" href="/api/tiktok/otorisasi">
              {toko.length ? 'Otorisasi ulang toko TikTok' : 'Hubungkan toko TikTok'}
            </a>
          )}
        </div>
        {bolehKelola && siap && toko.length > 0 && (
          <div className="card-body t-mute" style={{ fontSize: 12.5, paddingBottom: 0 }}>
            Login dulu ke Seller Center TikTok dengan akun toko yang dimaksud, lalu klik tombol di atas dan setujui
            izinnya. Token toko diperbarui; pesanan dan data lain tetap. Perlu diulang setiap ada izin baru di app,
            misalnya Customer Service untuk chat.
          </div>
        )}
        {!toko.length ? (
          <div className="card-body">
            <Kosong judul="Belum ada toko terhubung"
                    anak="Klik Hubungkan toko TikTok, lalu pilih tokonya.
                          Setelah itu TikTok mengarahkan kembali ke aplikasi ini dan tokonya tersimpan sendiri." />
          </div>
        ) : (
          <div className="table-wrap"><table>
            <thead><tr><th>Toko</th><th>Shop ID</th><th>Region</th><th>Status</th>
              <th>Token sampai</th><th>Terhubung</th></tr></thead>
            <tbody>
              {toko.flatMap((t) => [
                <tr key={t.shop_id}>
                  <td className="t-strong">{t.shop_name || '—'}
                    {!t.shop_cipher && <span className="badge b-warn" style={{ marginLeft: 6 }}>tanpa cipher</span>}</td>
                  <td className="mono t-mute">{t.shop_id}</td>
                  <td className="t-mute">{t.region || '—'}</td>
                  <td><span className={'badge ' + (t.status === 'active' ? 'b-pos' : 'b-warn')}>{t.status}</span>
                    {t.last_error && <div className="st t-mute">{t.last_error}</div>}</td>
                  <td className="t-mute">{jam(t.expires_at)}</td>
                  <td className="t-mute">{jam(t.connected_at)}</td>
                </tr>,
                <tr key={t.shop_id + '-tarik'}>
                  <td colSpan={6} style={{ background: 'var(--surface-sunken)' }}>
                    <Tarik shopId={t.shop_id} awal={status[t.shop_id] || null} />
                    <div style={{ marginTop: 10, paddingTop: 10, borderTop: '1px solid var(--line)' }}>
                      <Iklan shopId={t.shop_id} baris={iklan[t.shop_id] || []} />
                    </div>
                  </td>
                </tr>,
              ])}
            </tbody>
          </table></div>
        )}
      </div>

      <div className="card" id="tiktok-ads">
        <div className="card-head">
          <h2>TikTok Ads — biaya GMV Max otomatis</h2>
          {bolehKelola && ads.siap && (
            <a className="btn btn-sm" href="/api/tiktok-ads/otorisasi">
              {ads.akun.length ? 'Hubungkan ulang TikTok Ads' : 'Hubungkan TikTok Ads'}
            </a>
          )}
        </div>
        <div className="card-body" style={{ display: 'grid', gap: 10 }}>
          {searchParams.ads === 'terhubung' && (
            <Catatan>
              <b>TikTok Ads terhubung.</b> {searchParams.akun || 0} akun iklan tersimpan
              {searchParams.toko === 'galat' ? ', tapi daftar toko GMV Max gagal dimuat — klik Muat ulang.'
                : `, ${searchParams.toko || 0} toko GMV Max dimuat.`}{' '}
              Periksa pemetaan di bawah, lalu klik <b>Tarik sekarang</b>.
            </Catatan>
          )}
          {!ads.siap && (
            <Catatan>
              Isi <b>TIKTOK_ADS_APP_ID</b> dan <b>TIKTOK_ADS_SECRET</b> di Railway lebih dulu. Tanpa keduanya,
              tombol Hubungkan TikTok Ads tidak muncul dan biaya iklan TikTok tetap diisi manual.
            </Catatan>
          )}
          {ads.galat && <Catatan>Status TikTok Ads tidak terbaca: {ads.galat}</Catatan>}
          <div className="kpi-row">
            <Kpi label="Kunci aplikasi Ads" nilai={ads.siap ? 'Terisi' : 'Belum diisi'}
                 warna={ads.siap ? undefined : 'var(--neg)'} sub="TIKTOK_ADS_APP_ID & SECRET" />
            <Kpi label="Akun iklan" nilai={String(ads.akun.length)}
                 sub={ads.auth?.terakhir ? `terhubung ${jam(ads.auth.terakhir)}` : 'belum terhubung'} />
            <Kpi label="Toko dipetakan" nilai={String(ads.peta.filter((p) => p.shop_id).length)}
                 sub={`${ads.peta.length} toko GMV Max`} />
            <Kpi label="Tarik otomatis" nilai={ads.jadwal?.last_run ? jam(ads.jadwal.last_run) : 'belum'}
                 sub="tiap pagi, 7 hari terakhir" />
          </div>
          {ads.jadwal?.last_note && <div className="t-mute" style={{ fontSize: 12.5 }}>Terakhir: {ads.jadwal.last_note}</div>}
          {ads.akunBukanWib.length > 0 && (
            <Catatan>
              Zona waktu akun iklan <b>{ads.akunBukanWib.map((a) => `${a.advertiser_name || a.advertiser_id} (${a.zona_waktu})`).join(', ')}</b>{' '}
              bukan UTC+7. TikTok memotong hari menurut zona akun, jadi angka per hari bisa bergeser dari hari WIB.
            </Catatan>
          )}
          {ads.siap && ads.akun.length > 0 && (
            <IklanApi peta={ads.peta} bolehKelola={bolehKelola}
                      tokoNsc={toko.map((t) => ({ shop_id: t.shop_id, shop_name: t.shop_name }))} />
          )}
          <div className="t-mute" style={{ fontSize: 12.5 }}>
            Hanya baca: Segawe tidak pernah membuat, mengubah, menjeda, atau menghapus campaign maupun budget.
            Angka API masuk ke biaya iklan harian tiap toko (label <b>API</b>) dan menggantikan isian manual
            hari yang sama — isian manualnya tetap disimpan. Bukti mentah:{' '}
            <a href="/api/tiktok-ads/diagnosa">/api/tiktok-ads/diagnosa</a>.
          </div>
        </div>
      </div>

      <Catatan>
        Token TikTok berumur <b>7 hari</b> dan disegarkan sendiri sebelum habis, memakai refresh token
        yang berlaku setahun. Untuk memastikan sambungannya benar-benar hidup, buka{' '}
        <a href="/api/tiktok/diagnosa">/api/tiktok/diagnosa</a> — rute itu memanggil TikTok sungguhan
        dan menampilkan balasannya apa adanya.
      </Catatan>
    </Shell>
  );
}
