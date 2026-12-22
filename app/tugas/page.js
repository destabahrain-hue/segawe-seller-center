import Shell from '../Shell';
import { Galat } from '../UI';
import { KepalaHalaman, Panel, KotakAngka, Pil } from '../Gurita';
import UbahTugas from './UbahTugas';
import { ensureSchema, q } from '@/lib/db';
import { jam, tgl, num, hariJakarta } from '@/lib/fmt';

export const dynamic = 'force-dynamic';

const NADA = { belum: ['Belum mulai', 'b-mute'], berjalan: ['Berjalan', 'info'], terhambat: ['Terhambat', 'tinggi'] };

/**
 * Tugas Tim (SELURUH-FITUR.md bagian 5): daftar tugas dari temuan analitik,
 * dengan PIC, tenggat, status, dan target angka. Sengaja kecil; Workspace
 * penuh menunggu keputusan Prima karena sudah ada Crewbase.
 */
export default async function TugasTim({ searchParams }) {
  const lihat = searchParams?.lihat === 'selesai' ? 'selesai' : 'terbuka';
  let rows;
  try {
    await ensureSchema();
    rows = await q(`SELECT id, judul, isi, sumber, pic, to_char(tenggat, 'YYYY-MM-DD') AS tenggat, status, target,
                           dibuat_oleh, dibuat_at, selesai_oleh, selesai_at
                      FROM tugas
                     WHERE ${lihat === 'selesai' ? 'selesai_at IS NOT NULL' : 'selesai_at IS NULL'}
                     ORDER BY ${lihat === 'selesai' ? 'selesai_at DESC' : 'tenggat NULLS LAST, dibuat_at DESC'} LIMIT 200`);
  } catch (e) {
    return <Shell judul="Tugas Tim" rute="/tugas"><Galat pesan={e.message} /></Shell>;
  }
  const hari = hariJakarta();
  const telat = rows.filter((t) => !t.selesai_at && t.tenggat && t.tenggat < hari);
  const perPic = new Map();
  for (const t of rows.filter((x) => !x.selesai_at)) perPic.set(t.pic || 'Belum ada PIC', (perPic.get(t.pic || 'Belum ada PIC') || 0) + 1);

  return (
    <Shell judul="Tugas Tim" rute="/tugas" judulDiHalaman>
      <div className="g-halaman">
        <KepalaHalaman atas="Dari temuan Insight dan halaman Analitik" judul="Tugas Tim">
          <div className="filter-vals" style={{ flex: 'none' }}>
            <a className="chip" aria-pressed={lihat === 'terbuka'} href="/tugas">Terbuka</a>
            <a className="chip" aria-pressed={lihat === 'selesai'} href="/tugas?lihat=selesai">Selesai</a>
          </div>
        </KepalaHalaman>
        <p className="g-ket">Beda dengan Antrean Tugas (proses otomatis sistem). Tugas baru dibuat dari tombol "+ Jadikan tugas" di halaman Analitik.</p>
        {lihat === 'terbuka' && (
          <div className="g-kotak-grup">
            <KotakAngka label="Terbuka" nilai={num(rows.length)} />
            <KotakAngka label="Lewat tenggat" nilai={num(telat.length)} pil={telat.length ? 'Telat' : null} nadaPil="tinggi" />
            <KotakAngka label="Terhambat" nilai={num(rows.filter((t) => t.status === 'terhambat').length)} />
            <KotakAngka label="Beban per PIC" nilai={num(perPic.size)} sub={[...perPic.entries()].map(([p, n]) => `${p} ${n}`).join(' · ')} />
          </div>
        )}
        <Panel judul={lihat === 'selesai' ? 'Tugas Selesai' : 'Tugas Terbuka'} meta={`${num(rows.length)} tugas`}>
          {rows.length ? (
            <div className="g-daftar">
              {rows.map((t) => (
                <div key={t.id} className="g-temuan" style={{ alignItems: 'flex-start' }}>
                  <div style={{ minWidth: 0, flex: '1 1 320px' }}>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                      <b>{t.judul}</b>
                      {!t.selesai_at && <Pil nada={NADA[t.status]?.[1] || 'b-mute'}>{NADA[t.status]?.[0] || t.status}</Pil>}
                      {!t.selesai_at && t.tenggat && t.tenggat < hari && <Pil nada="tinggi">Lewat tenggat</Pil>}
                    </div>
                    {t.isi && <div className="g-sub">{t.isi}</div>}
                    <div className="g-sub">
                      {t.sumber} · dibuat {t.dibuat_oleh || 'tanpa nama'} {jam(t.dibuat_at)}
                      {t.selesai_at ? ` · selesai ${t.selesai_oleh || ''} ${jam(t.selesai_at)}` : ''}
                      {t.selesai_at && t.pic ? ` · PIC ${t.pic}` : ''}
                      {t.selesai_at && t.tenggat ? ` · tenggat ${tgl(t.tenggat)}` : ''}
                    </div>
                  </div>
                  {!t.selesai_at && <UbahTugas t={t} />}
                </div>
              ))}
            </div>
          ) : <p className="g-kosong">{lihat === 'selesai' ? 'Belum ada tugas yang selesai.' : 'Tidak ada tugas terbuka. Tekan "+ Jadikan tugas" pada temuan di halaman Analitik.'}</p>}
        </Panel>
      </div>
    </Shell>
  );
}
