import RangePicker from './RangePicker';
import { JadikanTugas } from './Tugas';
import { RENTANG_ANALITIK, tautKendali } from '@/lib/analitik';
import { pct } from '@/lib/fmt';

/**
 * Potongan tampilan bersama halaman Analitik. Pola tiap halaman
 * (ANALITIK.md, "Pola yang sama di semua halaman"): baris kendali, kartu
 * dengan pembanding periode sebelumnya, grafik yang ditutup satu kalimat,
 * dan 2–3 tindakan dengan "+ Jadikan tugas".
 */

/** Rentang, saklar marketplace, dan pilihan toko. */
export function KendaliAnalitik({ path, sp = {}, k, toko = [], tanpaMp = false, tanpaToko = false, rentang = RENTANG_ANALITIK }) {
  const dasar = { r: sp.r, dari: sp.dari, sampai: sp.sampai, mp: sp.mp, toko: sp.toko };
  return (
    <div className="a-kendali">
      <RangePicker aktif={k.kode} awal={sp.dari || ''} akhir={sp.sampai || ''} pilihan={rentang} />
      {!tanpaMp && (
        <div className="filter-vals" style={{ flex: 'none' }}>
          {[['shopee', 'Shopee'], ['tiktok', 'TikTok']].map(([m, l]) => (
            <a key={m} className="chip" aria-pressed={k.mp === m}
               href={tautKendali(path, dasar, { mp: k.mp === m ? null : m, toko: null })}>{l}</a>
          ))}
        </div>
      )}
      {!tanpaToko && toko.length > 1 && (
        <form method="get" action={path} className="a-toko">
          {Object.entries({ r: sp.r, dari: sp.dari, sampai: sp.sampai, mp: sp.mp })
            .map(([n, v]) => (v ? <input key={n} type="hidden" name={n} value={v} /> : null))}
          <label className="sr" htmlFor={`toko-${path}`}>Toko</label>
          <select id={`toko-${path}`} name="toko" defaultValue={k.toko || ''}>
            <option value="">Semua toko</option>
            {toko.filter((t) => !k.mp || t.mp === k.mp).map((t) => (
              <option key={t.kunci} value={t.kunci}>{t.nama || t.kunci}{t.mp === 'tiktok' ? ' (TikTok)' : ''}</option>
            ))}
          </select>
          <button className="btn btn-sm">Terapkan</button>
        </form>
      )}
    </div>
  );
}

/** Arah perubahan dibanding periode sebelumnya. Untuk ukuran yang makin kecil makin baik, pakai balik. */
export function Arah({ nilai, balik = false, satuan = '%' }) {
  if (nilai === null || nilai === undefined || !Number.isFinite(nilai)) return <span className="t-mute">belum ada pembanding</span>;
  const baik = balik ? nilai <= 0 : nilai >= 0;
  return (
    <span style={{ color: baik ? 'var(--pos)' : 'var(--neg)', fontWeight: 600 }}>
      {nilai >= 0 ? '▲' : '▼'} {satuan === '%' ? pct(Math.abs(nilai)) : `${Math.abs(nilai).toLocaleString('id-ID', { maximumFractionDigits: 1 })} ${satuan}`}
    </span>
  );
}

/** Satu kalimat kesimpulan di bawah grafik. */
export function Kesimpulan({ children }) {
  return <p className="a-kesimpulan">{children}</p>;
}

/** Peringatan data kurang; skor tidak diberikan bila muncul. */
export function DataKurang({ children }) {
  return <p className="g-catatan" style={{ margin: 0 }}>{children}</p>;
}

/**
 * Garis harian dengan garis rata-rata putus-putus dan batang opsional
 * (mis. pembatalan) di dasar grafik.
 */
export function GarisHarian({ titik, label = 'nilai', batang = null, labelBatang = '', format = (v) => v }) {
  if (!titik.length) return null;
  const W = 600, H = 170;
  const maks = Math.max(...titik.map((t) => t.v), 1);
  const maksB = batang ? Math.max(...batang, 1) : 1;
  const x = (i) => (titik.length === 1 ? W / 2 : (i / (titik.length - 1)) * W);
  const y = (v) => H - 8 - (v / maks) * (H - 24);
  const rata = titik.reduce((s, t) => s + t.v, 0) / titik.length;
  return (
    <svg role="img" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" style={{ width: '100%', height: H }}
         aria-label={`${label} per hari; rata-rata ${format(rata)}, tertinggi ${format(maks)}`}>
      {batang && batang.map((b, i) => (
        <rect key={i} x={x(i) - 3} width={6} y={H - (b / maksB) * 40} height={(b / maksB) * 40}
              fill="var(--neg-bar)" opacity=".55"><title>{`${titik[i].label}: ${b} ${labelBatang}`}</title></rect>
      ))}
      <line x1="0" x2={W} y1={y(rata)} y2={y(rata)} stroke="var(--ink-300)" strokeDasharray="5 5" vectorEffect="non-scaling-stroke" />
      <polyline points={titik.map((t, i) => `${x(i)},${y(t.v)}`).join(' ')} fill="none" stroke="var(--brand)"
                strokeWidth="2.5" vectorEffect="non-scaling-stroke" />
      {titik.map((t, i) => (
        <circle key={i} cx={x(i)} cy={y(t.v)} r="3" fill="var(--brand)" vectorEffect="non-scaling-stroke">
          <title>{`${t.label}: ${format(t.v)}`}</title>
        </circle>
      ))}
    </svg>
  );
}

/** Batang vertikal berlabel (jam, minggu, bulan). `tanda` menyorot batang tertentu. */
export function Kolom({ data, tanda = [], format = (v) => v, tinggi = 120, label = 'nilai' }) {
  const maks = Math.max(...data.map((d) => d.v), 1);
  return (
    <>
      <div className="g-kolom" style={{ height: tinggi + 30, gap: data.length > 12 ? 3 : 10 }} role="img"
           aria-label={`${label}: ${data.map((d) => `${d.label} ${format(d.v)}`).join(', ')}`}>
        {data.map((d, i) => (
          <div key={i} title={`${d.label}: ${format(d.v)}`}>
            {data.length <= 12 && <span>{format(d.v)}</span>}
            <i className={tanda.includes(i) ? '' : 'muda'} style={{ height: (d.v / maks) * tinggi }} />
          </div>
        ))}
      </div>
      <div className="g-kolom-label" style={{ gap: data.length > 12 ? 3 : 10 }}>
        {data.map((d, i) => <span key={i} style={{ fontSize: data.length > 12 ? 9.5 : 11.5 }}>{d.label}</span>)}
      </div>
    </>
  );
}

/** Peta panas sederhana: baris × kolom, warna menurut nilai sel. */
export function PetaPanas({ baris, kolom, nilai, format = (v) => v, judulBaris = '' }) {
  const semua = baris.flatMap((b) => kolom.map((k) => nilai(b, k) || 0));
  const maks = Math.max(...semua, 1);
  return (
    <div className="table-wrap">
      <table className="a-panas">
        <thead><tr><th>{judulBaris}</th>{kolom.map((k) => <th key={k.kunci}>{k.label}</th>)}</tr></thead>
        <tbody>
          {baris.map((b) => (
            <tr key={b.kunci}>
              <th scope="row" title={b.judul || b.label}>{b.label}</th>
              {kolom.map((k) => {
                const v = nilai(b, k) || 0;
                return (
                  <td key={k.kunci} title={`${b.label} · ${k.label}: ${format(v)}`}
                      style={{ background: `color-mix(in srgb, var(--brand) ${Math.round((v / maks) * 85)}%, var(--surface))`,
                               color: v / maks > 0.55 ? '#fff' : 'var(--ink)' }}>
                    {v ? format(v) : ''}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * "Yang harus dilakukan": 2–3 tindakan dari angka terburuk, masing-masing
 * dengan ukuran sekarang dan target, serta tombol Jadikan tugas.
 */
export function Tindakan({ daftar, sumber, terbuka = new Set() }) {
  if (!daftar.length) return <p className="g-kosong">Tidak ada ukuran yang lewat ambang di periode ini.</p>;
  return (
    <div className="g-daftar">
      {daftar.slice(0, 3).map((t) => (
        <div key={t.kunci} className="g-temuan">
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 600 }}>{t.judul}</div>
            <div className="g-sub">{t.isi}</div>
            {(t.sekarang || t.target) && (
              <div className="g-sub">Sekarang <b>{t.sekarang}</b> · target <b>{t.target}</b></div>
            )}
          </div>
          <JadikanTugas judul={t.judul} isi={`${t.isi}${t.sekarang ? ` Sekarang ${t.sekarang}, target ${t.target}.` : ''}`}
                        kunci={t.kunci} sumber={sumber} sudah={terbuka.has(t.kunci)} />
        </div>
      ))}
    </div>
  );
}

/** Kunci tugas yang masih terbuka, supaya tombol menampilkan "Sudah jadi tugas". */
export async function tugasTerbuka(q) {
  const r = await q('SELECT kunci FROM tugas WHERE selesai_at IS NULL AND kunci IS NOT NULL').catch(() => []);
  return new Set(r.map((x) => x.kunci));
}
