import Shell from './Shell';
import AutoSegar from './AutoSegar';
import RangePicker from './RangePicker';
import TargetGmv from './TargetGmv';
import { Ledger, Catatan, Galat } from './UI';
import { KepalaHalaman, Panel, KotakAngka, BarisBatang } from './Gurita';
import { ensureSchema, q } from '@/lib/db';
import { ringkasanGabung } from '@/lib/gabung';
import { rentang, sebelumnya } from '@/lib/rentang';
import { rp, rpRingkas, num, pct, jam } from '@/lib/fmt';
import { deretOmzet, omzetPerToko, omzetBulanan, batalRentang, keadaanKerja, targetBulan, median, produkTerlaris, pesananTerbaru } from '@/lib/dashboard';
import { sesi, peranSekarang, bolehUang } from '@/lib/auth';

export const dynamic = 'force-dynamic';

const RENTANG_DASH = [
  ['hari-ini', 'Hari ini'],
  ['kemarin', 'Kemarin'],
  ['bulan-ini', 'Bulan ini'],
  ['custom', 'Kustom'],
];
const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const BULAN_PANJANG = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus',
                       'September', 'Oktober', 'November', 'Desember'];
const TZ = 'Asia/Jakarta';

const jamWib = (d = new Date()) => Number(new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', hourCycle: 'h23' }).format(d));
const pukul = (d = new Date()) => new Intl.DateTimeFormat('id-ID', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }).format(d);
const sapaan = (h) => (h < 11 ? 'pagi' : h < 15 ? 'siang' : h < 18 ? 'sore' : 'malam');
const tanpaRp = (s) => s.replace(/^Rp\s?/, '');

export default async function Dashboard({ searchParams }) {
  const kode = RENTANG_DASH.some(([k]) => k === searchParams?.r) ? searchParams.r : 'hari-ini';
  const r = rentang(kode, searchParams?.dari || null, searchParams?.sampai || null);
  const mp = ['shopee', 'tiktok'].includes(searchParams?.mp) ? searchParams.mp : null;
  const jmlBulan = searchParams?.bln === '12' ? 12 : 6;

  const kini = new Date();
  const berjalan = kini >= r.dari && kini < r.sampai;
  const cmp = kode === 'bulan-ini' ? rentang('bulan-lalu') : sebelumnya(r);
  const lewatMs = (berjalan ? kini : r.sampai) - r.dari;
  const cmpPotong = { dari: cmp.dari, sampai: new Date(Math.min(cmp.dari.getTime() + lewatMs, cmp.sampai.getTime())) };
  const satuan = r.satuan === 'hour' ? 'hour' : 'day';
  const lebar = satuan === 'hour' ? 3600e3 : 86400e3;
  const bulanIniR = rentang('bulan-ini');
  const kunciBulan = new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(kini).slice(0, 7);

  let d;
  try {
    await ensureSchema();
    const [deret, deretCmp, cmpSampaiKini, toko, kerja, bulanan, target, ringkas, ringkasBulan, sinkron, peran, batal, terlaris, terbaru] =
      await Promise.all([
        deretOmzet({ ...r, satuan, mp }),
        deretOmzet({ ...cmp, satuan, mp }),
        deretOmzet({ ...cmpPotong, satuan, mp }),
        omzetPerToko({ ...r, mp }),
        keadaanKerja({ ...r, mp }),
        omzetBulanan({ bulan: Math.max(jmlBulan, 2), mp }),
        targetBulan(`${kunciBulan}-01`),
        ringkasanGabung(r),
        kode === 'bulan-ini' ? null : ringkasanGabung(bulanIniR),
        q(`SELECT shop_id::text AS shop_id, shop_name, last_sync_at, 'Shopee' AS platform FROM shops
           UNION ALL
           SELECT shop_id, shop_name, last_sync_at, 'TikTok Shop' FROM tiktok_shops
           ORDER BY last_sync_at DESC NULLS LAST`),
        peranSekarang(),
        batalRentang({ ...r, mp }),
        produkTerlaris({ ...r, mp }),
        pesananTerbaru({ mp }),
      ]);
    d = { deret, deretCmp, cmpSampaiKini, toko, kerja, bulanan, target, ringkas,
          ringkasBulan: ringkasBulan || ringkas, sinkron, uang: bolehUang(peran), batal, terlaris, terbaru };
  } catch (e) {
    return (
      <Shell judul="Dashboard" rute="/">
        <Galat judul="Dashboard gagal dimuat" pesan={e.message}
               detail={[e.code && `kode: ${e.code}`, e.detail, e.hint].filter(Boolean).join('\n') || null} />
      </Shell>
    );
  }

  const jumlah = (xs, k) => xs.reduce((a, x) => a + (Number(x[k]) || 0), 0);
  const omzet = jumlah(d.deret, 'omzet');
  const pesanan = jumlah(d.deret, 'pesanan');
  const unit = jumlah(d.deret, 'unit');
  const omzetCmp = jumlah(d.cmpSampaiKini, 'omzet');
  const pesananCmp = jumlah(d.cmpSampaiKini, 'pesanan');
  const naik = omzetCmp ? ((omzet - omzetCmp) / omzetCmp) * 100 : null;
  const tersibuk = d.deret.reduce((a, x) => (x.omzet > (a?.omzet || 0) ? x : a), null);

  const namaCmp = { 'hari-ini': 'kemarin', kemarin: '2 hari lalu', 'bulan-ini': 'bulan lalu' }[kode] || 'periode sebelumnya';
  const banding = berjalan ? `${namaCmp} ${satuan === 'hour' ? 'jam' : 'hari'} yang sama` : namaCmp;

  // Grafik kumulatif: garis biru sampai sekarang, putus-putus = pembanding penuh.
  const nKini = Math.round((r.sampai - r.dari) / lebar);
  const nCmp = Math.round((cmp.sampai - cmp.dari) / lebar);
  const nSumbu = Math.max(nKini, nCmp, 1);
  const kumulatif = (rows, n) => {
    const per = new Array(n).fill(0);
    for (const x of rows) if (x.ember >= 0 && x.ember < n) per[x.ember] += x.omzet;
    let s = 0;
    return per.map((v) => (s += v));
  };
  const akhirKini = berjalan ? Math.min(Math.floor(lewatMs / lebar) + 1, nKini) : nKini;
  const garisKini = kumulatif(d.deret, nKini).slice(0, akhirKini);
  const garisCmp = kumulatif(d.deretCmp, nCmp);
  const puncak = Math.max(...garisKini, ...garisCmp, 1);
  const titik = (arr) => arr.map((v, i) => `${((i + 1) / nSumbu) * 600},${146 - (v / puncak) * 136}`);
  const jalurKini = ['0,146', ...titik(garisKini)];
  const jalurCmp = ['0,146', ...titik(garisCmp)];
  const ujungX = ((garisKini.length) / nSumbu) * 600;

  const tokoAktif = d.toko.filter((t) => t.omzet > 0);
  const tokoMaks = Math.max(...tokoAktif.map((t) => t.omzet), 1);
  const k = d.kerja;
  const qsMp = mp ? `&mp=${mp}` : '';
  const atas = (rows, kunci, n = 2, label = (x) => x.nama) => rows
    .filter((x) => x[kunci] > 0).sort((a, b) => b[kunci] - a[kunci]).slice(0, n)
    .map((x) => `${label(x)} ${num(x[kunci])}`).join(' · ');
  const labelKurir = (x) => `${x.platform === 'tiktok' ? 'TikTok · ' : ''}${x.kurir}`;
  const alur = k.perToko.filter((t) => t.masuk || t.baru || t.jemput || t.dijemput);
  const kurirMaks = Math.max(...k.perKurir.map((x) => x.total), 1);

  // Omzet bulanan dan baseline = median bulan penuh yang punya penjualan.
  const bulanan = d.bulanan.slice(-jmlBulan);
  const penuh = d.bulanan.filter((b) => !b.berjalan && b.omzet > 0).map((b) => b.omzet);
  const baseline = median(penuh);
  const diAtas = bulanan.filter((b) => !b.berjalan && baseline && b.omzet > baseline).length;
  const jmlPenuh = bulanan.filter((b) => !b.berjalan).length;
  const kolomMaks = Math.max(...bulanan.map((b) => b.omzet), baseline, 1);
  const TINGGI = 130;

  // Laju bulan ini.
  const mtd = d.bulanan[d.bulanan.length - 1]?.omzet || 0;
  const bulanLalu = d.bulanan[d.bulanan.length - 2];
  const [th, bl] = kunciBulan.split('-').map(Number);
  const hariDalamBulan = new Date(Date.UTC(th, bl, 0)).getUTCDate();
  const hariLewat = Math.max((kini - bulanIniR.dari) / 86400e3, 0.04);
  const hariKe = Math.min(Math.ceil(hariLewat), hariDalamBulan);
  const lajuHari = mtd / hariLewat;
  const proyeksi = lajuHari * hariDalamBulan;
  const acuan = d.target?.nilai || bulanLalu?.omzet || 0;
  const persen = acuan ? Math.round((mtd / acuan) * 100) : null;
  const sisaHari = Math.max(hariDalamBulan - hariLewat, 0);
  const kurang = d.target ? Math.max(d.target.nilai - mtd, 0) : 0;

  const nama = (sesi()?.nama || '').replace(/\s*\(master\)\s*$/i, '');
  const judul = kode === 'hari-ini'
    ? `Selamat ${sapaan(jamWib())}${nama ? `, ${nama}` : ''} — hari ini sudah masuk ${rpRingkas(omzet)}`
    : `${r.label}: omzet ${rpRingkas(omzet)}`;
  const tanggal = new Intl.DateTimeFormat('id-ID', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' }).format(kini);

  // Laba di kartu omzet: baris toko dari ringkasanGabung yang sama dengan blok Laba, disaring per marketplace.
  const platformMp = { shopee: 'Shopee', tiktok: 'TikTok Shop' }[mp];
  const labaKartu = (platformMp ? d.ringkas.toko.filter((t) => t.platform === platformMp) : d.ringkas.toko)
    .reduce((a, t) => ({
      omzet: a.omzet + t.omzet, hpp: a.hpp + t.hpp, biaya: a.biaya + t.biaya, iklan: a.iklan + t.iklan,
      laba: a.laba + t.laba,
      menunggu: a.menunggu + (t.perkiraan ?? t.belumCair ?? 0),
      tanpaHpp: a.tanpaHpp + (t.tanpaHpp ?? t.tanpaTaut ?? 0),
    }), { omzet: 0, hpp: 0, biaya: 0, iklan: 0, laba: 0, menunggu: 0, tanpaHpp: 0 });
  const persenOmzet = (v) => pct(labaKartu.omzet ? (v / labaKartu.omzet) * 100 : 0);

  const belumTertaut = d.ringkas.total.tanpaHpp;
  const belumTertautTt = d.ringkas.total.tiktok?.tanpaTaut || 0;
  const tautMp = (x) => {
    const p = new URLSearchParams();
    for (const [kk, v] of Object.entries(searchParams || {})) if (v && kk !== 'mp') p.set(kk, v);
    if (x) p.set('mp', x);
    const s = p.toString();
    return s ? `/?${s}` : '/';
  };
  const tautBln = (n) => {
    const p = new URLSearchParams();
    for (const [kk, v] of Object.entries(searchParams || {})) if (v && kk !== 'bln') p.set(kk, v);
    if (n === 12) p.set('bln', '12');
    const s = p.toString();
    return s ? `/?${s}` : '/';
  };

  return (
    <Shell judul="Dashboard" rute="/" kanan={<AutoSegar detik={60} />} judulDiHalaman>
      <div className="g-halaman">
        {d.sinkron.length === 0 && (
          <Catatan>
            Belum ada toko yang terhubung. Buka halaman <b>Toko Terhubung</b> lalu klik
            &nbsp;<b>Hubungkan toko</b> untuk memberi izin lewat Shopee.
          </Catatan>
        )}

        <KepalaHalaman
          atas={`${berjalan ? 'Live · ' : ''}${kode === 'hari-ini' ? tanggal : r.label} · diperbarui ${pukul(kini)}`}
          judul={judul}>
          <RangePicker aktif={kode} awal={searchParams?.dari || ''} akhir={searchParams?.sampai || ''}
                       pilihan={RENTANG_DASH} />
          <div className="filter-vals" style={{ flex: 'none' }}>
            {[['shopee', 'Shopee'], ['tiktok', 'TikTok']].map(([kk, l]) => (
              <a key={kk} className="chip" aria-pressed={mp === kk} href={tautMp(mp === kk ? null : kk)}>{l}</a>
            ))}
          </div>
        </KepalaHalaman>

        <nav className="g-tugas" aria-label="Yang harus dikerjakan sekarang">
          <a href={`/pesanan?s=baru${qsMp}`} className={k.total.baru ? 'genting' : ''}>
            <span className="angka num">{num(k.total.baru)}</span>
            <span className="judul">Pesanan belum diproses</span>
            <span className="bawah">
              <span>{mp ? (mp === 'tiktok' ? 'TikTok' : 'Shopee')
                : `Shopee ${num(k.total.baruShopee)} · TikTok ${num(k.total.baruTiktok)}`}</span>
              <span className="aksi">Proses →</span>
            </span>
          </a>
          <a href={`/pesanan?s=semua&kadaluarsa=lewat${qsMp}`} className={k.total.lewat ? 'genting' : ''}>
            <span className="angka num">{num(k.total.lewat)}</span>
            <span className="judul">Lewat batas kirim</span>
            <span className="bawah">
              <span>{atas(k.perToko, 'lewat', 2, (x) => `${x.nama}${x.platform === 'tiktok' ? ' (TikTok)' : ''}`)
                || 'Tidak ada yang terlambat'}</span>
              <span className="aksi">Cek →</span>
            </span>
          </a>
          <a href={`/pesanan?s=proses&cetak=belum${qsMp}`} className="biru">
            <span className="angka num">{num(k.total.siapCetak)}</span>
            <span className="judul">Resi siap cetak</span>
            <span className="bawah">
              <span>{atas(k.perKurir, 'siap_cetak', 2, labelKurir) || 'Semua resi sudah dicetak'}</span>
              <span className="aksi">Cetak →</span>
            </span>
          </a>
          <a href={`/pesanan?s=pickup${qsMp}`}>
            <span className="angka num">{num(k.total.jemput)}</span>
            <span className="judul">Menunggu dijemput</span>
            <span className="bawah">
              <span>{atas(k.perKurir, 'jemput', 2, labelKurir) || 'Belum ada yang dikemas'}</span>
              <span className="aksi">Lihat →</span>
            </span>
          </a>
        </nav>

        <div className="g-baris-panel">
          <Panel className="g-lebar" judul={null}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'baseline' }}>
              <span className="g-label">Omzet {r.label.toLowerCase()}</span>
              {naik !== null && (
                <span className={'badge ' + (naik >= 0 ? 'b-pos' : 'b-neg')}>
                  {naik >= 0 ? '▲' : '▼'} {pct(Math.abs(naik))} vs {banding}
                </span>
              )}
            </div>
            <div className="num" style={{ fontSize: 34, fontWeight: 600, lineHeight: 1.15 }}>{rp(omzet)}</div>
            {d.uang && (
              <div className="omzet-laba">
                <div className="omzet-laba-atas">
                  <span className={'omzet-laba-nilai num' + (labaKartu.laba < 0 ? ' rugi' : '')}>
                    Laba bersih {rp(labaKartu.laba)}</span>
                  <span className="omzet-laba-sub">margin {persenOmzet(labaKartu.laba)}</span>
                  {labaKartu.menunggu > 0 && (
                    <span className="badge b-warn">perkiraan · {num(labaKartu.menunggu)} pesanan menunggu dana</span>
                  )}
                </div>
                <div className="omzet-laba-sub">
                  {labaKartu.tanpaHpp > 0 ? 'HPP belum lengkap' : `HPP ${persenOmzet(labaKartu.hpp)}`}
                  {' · '}biaya platform {persenOmzet(labaKartu.biaya)} · iklan + PPN {persenOmzet(labaKartu.iklan)}
                </div>
              </div>
            )}
            <p className="g-ket" style={{ fontSize: 11.5 }}>
              Nilai barang setelah diskon penjual, tanpa ongkir, dari pesanan yang sudah dibayar dan tidak batal.
              Sama dengan omzet di blok Laba dan Laporan Toko.
            </p>
            <p className="g-ket" style={{ fontSize: 11.5 }}>
              Batal {r.label.toLowerCase()}: <b>{num(d.batal.pesanan)} pesanan · {rp(d.batal.nilai)}</b> (tidak dijumlahkan)
            </p>
            <svg role="img" viewBox="0 0 600 150" preserveAspectRatio="none" style={{ width: '100%', height: 150 }}
                 aria-label={`Omzet kumulatif ${r.label.toLowerCase()} ${rp(omzet)}, ${namaCmp} ${rp(jumlah(d.deretCmp, 'omzet'))}`}>
              <polyline points={jalurCmp.join(' ')} fill="none" stroke="var(--ink-300)" strokeWidth="2"
                        strokeDasharray="5 5" vectorEffect="non-scaling-stroke" />
              {garisKini.length > 0 && (
                <>
                  <polygon points={[...jalurKini, `${ujungX},150`, '0,150'].join(' ')} fill="var(--brand-tint)" />
                  <polyline points={jalurKini.join(' ')} fill="none" stroke="var(--brand)" strokeWidth="2.5"
                            vectorEffect="non-scaling-stroke" />
                </>
              )}
            </svg>
            <div className="g-atas" style={{ fontWeight: 400, letterSpacing: '.05em' }}>
              Kumulatif {satuan === 'hour' ? '00 → 24' : `hari 1 → ${nSumbu}`} · putus-putus = {namaCmp}
            </div>
            <div className="g-kotak-grup">
              <KotakAngka label="Pesanan" nilai={num(pesanan)} sub={`${namaCmp} ${num(pesananCmp)}`} />
              <KotakAngka label="Produk terjual" nilai={num(unit)}
                          sub={pesanan ? `${(unit / pesanan).toLocaleString('id-ID', { maximumFractionDigits: 2 })} per pesanan` : 'belum ada pesanan'} />
              <KotakAngka label="Rata-rata / pesanan" nilai={pesanan ? rpRingkas(omzet / pesanan) : '—'}
                          sub={tersibuk ? (satuan === 'hour'
                            ? `jam tersibuk ${String(tersibuk.ember % 24).padStart(2, '0')}.00`
                            : `hari tersibuk ${new Intl.DateTimeFormat('id-ID', { timeZone: TZ, day: 'numeric', month: 'short' })
                                .format(new Date(r.dari.getTime() + tersibuk.ember * lebar))}`)
                            : null} />
            </div>
          </Panel>

          <Panel className="g-sempit" judul="Peringkat Toko" meta={`${tokoAktif.length} dari ${d.toko.length} toko aktif`}>
            {tokoAktif.length ? (
              <div className="g-daftar">
                {tokoAktif.slice(0, 9).map((t) => (
                  <BarisBatang key={`${t.platform}-${t.shop_id}`} nilai={rpRingkas(t.omzet)}
                               nama={t.platform === 'tiktok' ? `${t.nama} (TikTok Shop)` : t.nama}
                               persen={(t.omzet / tokoMaks) * 100} />
                ))}
              </div>
            ) : <p className="g-kosong">Belum ada penjualan di rentang ini. Tekan Sinkron untuk menarik pesanan terbaru.</p>}
          </Panel>
        </div>

        <div className="g-baris-panel">
          <Panel className="g-lebar" judul="Alur Pesanan per Toko" meta="klik angka → kelola pesanan">
            {alur.length ? (
              <div className="table-wrap">
                <table className="g-tabel" style={{ minWidth: 460 }}>
                  <thead><tr>
                    <th>Toko</th><th className="k">Masuk</th><th className="k">Belum diproses</th>
                    <th className="k">Tunggu jemput</th><th className="k">Dijemput</th>
                  </tr></thead>
                  <tbody>
                    {alur.map((t) => (
                      <tr key={`${t.platform}-${t.shop_id}`}>
                        <td>{t.nama || `Toko ${t.shop_id}`}{t.platform === 'tiktok' && <span className="t-mute"> (TikTok Shop)</span>}</td>
                        <td className="k">{num(t.masuk)}</td>
                        <td className="k">
                          {t.baru
                            ? <a className="g-angka-merah" href={`/pesanan?s=baru&toko=${encodeURIComponent(t.shop_id)}`}
                                 aria-label={`${t.baru} pesanan belum diproses di ${t.nama}`}>{num(t.baru)}</a>
                            : '0'}
                        </td>
                        <td className="k">
                          {t.jemput
                            ? <a className="g-tautan-angka" href={`/pesanan?s=pickup&toko=${encodeURIComponent(t.shop_id)}`}>{num(t.jemput)}</a>
                            : '0'}
                        </td>
                        <td className="k g-angka-hijau">{num(t.dijemput)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <p className="g-kosong">Tidak ada pesanan masuk atau menunggu di rentang ini.</p>}
          </Panel>

          <Panel className="g-sempit" judul="Kurir yang Harus Dikirim">
            {k.perKurir.length ? (
              <>
                <div className="g-daftar">
                  {k.perKurir.slice(0, 6).map((x) => (
                    <BarisBatang key={`${x.platform}-${x.kurir}`} nama={labelKurir(x)}
                                 nilai={`${num(x.total)} pesanan`} persen={(x.total / kurirMaks) * 100}
                                 warna={x.platform === 'tiktok' ? 'var(--ink)' : undefined}
                                 sub={[x.baru && `belum diproses ${num(x.baru)}`, x.proses && `dikemas ${num(x.proses)}`,
                                       x.siap_cetak && `siap cetak ${num(x.siap_cetak)}`, x.jemput && `siap dijemput ${num(x.jemput)}`]
                                   .filter(Boolean).join(' · ')} />
                  ))}
                </div>
                {k.total.siapCetak > 0 && (
                  <a className="btn btn-primary" style={{ alignSelf: 'flex-start' }}
                     href={`/pesanan?s=proses&cetak=belum${qsMp}`}>Cetak resi massal</a>
                )}
              </>
            ) : <p className="g-kosong">Semua pesanan sudah diserahkan ke kurir.</p>}
          </Panel>
        </div>

        <div className="g-baris-panel">
          <Panel className="g-lebar" judul="Produk Terlaris" meta={r.label}>
            {d.terlaris.length ? (
              <div className="g-daftar">
                {d.terlaris.map((p) => (
                  <BarisBatang key={p.nama} nama={p.nama} nilai={rpRingkas(p.omzet)}
                               persen={(p.omzet / Math.max(d.terlaris[0].omzet, 1)) * 100} sub={`${num(p.pcs)} pcs`} />
                ))}
              </div>
            ) : <p className="g-kosong">Belum ada penjualan di rentang ini.</p>}
          </Panel>
          <Panel className="g-sempit" judul="Pesanan Terbaru" meta={<a href="/pesanan?s=semua">semua pesanan</a>}>
            <div className="g-daftar" style={{ gap: 8 }}>
              {d.terbaru.map((o) => (
                <a key={o.platform + o.order_sn} className="g-baris g-baris-tautan" href={`/pesanan?s=semua&cari=${encodeURIComponent(o.order_sn)}`}>
                  <div className="g-baris-atas"><span className="g-baris-nama mono">{o.order_sn}</span><b>{rpRingkas(o.nilai)}</b></div>
                  <div className="g-baris-sub">{o.platform === 'tiktok' ? 'TikTok' : 'Shopee'} · {o.shop_name} · {jam(o.created_time)} · {o.status}</div>
                </a>
              ))}
            </div>
          </Panel>
        </div>

        <div className="g-baris-panel">
          <Panel className="g-lebar" judul="Omzet Bulanan vs Baseline"
                 meta={<>
                   <a href={tautBln(6)} aria-current={jmlBulan === 6 ? 'true' : undefined}
                      style={jmlBulan === 6 ? { fontWeight: 700 } : undefined}>6 bln</a>
                   {' · '}
                   <a href={tautBln(12)} aria-current={jmlBulan === 12 ? 'true' : undefined}
                      style={jmlBulan === 12 ? { fontWeight: 700 } : undefined}>12 bln</a>
                 </>}>
            <p className="g-ket">
              {baseline
                ? `Baseline otomatis ${rpRingkas(baseline)} (median bulan penuh) · ${diAtas} dari ${jmlPenuh} bulan di atas baseline`
                : 'Baseline muncul setelah ada satu bulan penuh penjualan.'}
            </p>
            <div className="g-kolom" role="img"
                 aria-label={bulanan.map((b) => `${BULAN[Number(b.bulan.slice(5)) - 1]} ${rpRingkas(b.omzet)}`).join(', ')}>
              {baseline > 0 && <div className="g-kolom-garis" style={{ bottom: (baseline / kolomMaks) * TINGGI }} />}
              {bulanan.map((b) => (
                <div key={b.bulan}>
                  <span>{tanpaRp(rpRingkas(b.omzet))}</span>
                  <i className={b.berjalan ? 'muda' : ''} style={{ height: (b.omzet / kolomMaks) * TINGGI }} />
                </div>
              ))}
            </div>
            <div className="g-kolom-label">
              {bulanan.map((b) => (
                <span key={b.bulan}>{BULAN[Number(b.bulan.slice(5)) - 1]}{b.berjalan ? '*' : ''}</span>
              ))}
            </div>
            <p className="g-ket" style={{ fontSize: 11 }}>* bulan berjalan · garis putus-putus = baseline</p>
          </Panel>

          <Panel className="g-sempit" judul="Laju Bulan Ini" meta={BULAN_PANJANG[bl - 1]}>
            <div style={{ display: 'flex', gap: 16, alignItems: 'center' }}>
              <div className="g-cincin" style={{ '--p': Math.min(persen ?? 0, 100) }}
                   role="img" aria-label={persen === null ? 'Belum ada pembanding'
                     : `${persen} persen dari ${d.target ? 'target' : 'omzet bulan lalu'}`}>
                <span>{persen === null ? '—' : `${persen}%`}</span>
              </div>
              <div>
                <div className="num" style={{ fontSize: 24, fontWeight: 600 }}>{rpRingkas(mtd)}</div>
                <div className="g-sub">Omzet berjalan · hari {hariKe}/{hariDalamBulan}</div>
                <div className="g-sub">{d.target ? `dari target ${rpRingkas(d.target.nilai)}`
                  : bulanLalu?.omzet ? `dibanding ${BULAN_PANJANG[(bl + 10) % 12]} ${rpRingkas(bulanLalu.omzet)}` : ''}</div>
              </div>
            </div>
            <div className="g-kotak-grup">
              <KotakAngka label="Laju / hari" nilai={rpRingkas(lajuHari)} />
              <KotakAngka label="Proyeksi" nilai={`±${rpRingkas(proyeksi)}`}
                          sub="kalau laju sekarang bertahan" />
            </div>
            {d.target ? (
              <div className={kurang > 0 ? 'g-catatan' : 'note'} style={kurang > 0 ? undefined : { background: 'var(--pos-tint)', color: 'var(--pos)', margin: 0 }}>
                {kurang > 0
                  ? `Kurang ${rpRingkas(kurang)}. Perlu ${rpRingkas(kurang / Math.max(sisaHari, 1))} per hari selama ${Math.ceil(sisaHari)} hari lagi.`
                  : 'Target bulan ini sudah tercapai.'}
              </div>
            ) : (
              <div className="g-catatan">Target minimum belum diisi. Isi supaya terlihat berapa yang harus dikejar per hari.</div>
            )}
            <TargetGmv bulan={kunciBulan} nilai={d.target?.nilai || null} boleh={d.uang} />
          </Panel>
        </div>

        {d.uang && (belumTertaut > 0 || belumTertautTt > 0) && (
          <Catatan>
            <b>{belumTertaut > 0 && `${belumTertaut} pesanan Shopee`}
              {belumTertaut > 0 && belumTertautTt > 0 && ' dan '}
              {belumTertautTt > 0 && `${belumTertautTt} baris pesanan TikTok`} di rentang ini memakai SKU
              yang belum tertaut ke Master SKU.</b>{' '}
            HPP-nya dihitung nol, jadi laba di bawah ini terlalu tinggi. Rapikan di halaman Master SKU.
          </Catatan>
        )}

        {d.uang && (
        <Panel judul={`Laba ${r.custom ? r.label : r.label.toLowerCase()}`}meta="Shopee + TikTok · omzet tanpa pesanan batal">
          <Ledger t={d.ringkas.total} keterangan={`${d.sinkron.length} toko`} label={`Omzet ${r.label.toLowerCase()}`} />
          <div className="g-kotak-grup">
            <KotakAngka label="Omzet bulan ini" nilai={rp(d.ringkasBulan.total.omzet)} sub="berjalan" />
            <KotakAngka label="Laba bulan ini" nilai={rp(d.ringkasBulan.total.laba)} warna="var(--pos)"
                        sub={`margin ${pct(d.ringkasBulan.total.margin)}`} />
            <KotakAngka label="Menunggu dana" nilai={`${num(d.ringkas.total.perkiraan)} pesanan`}
                        sub="biaya masih perkiraan sampai dana cair" />
          </div>
          <div className="table-wrap">
            <table className="g-tabel" style={{ minWidth: 420 }}>
              <thead><tr><th>Toko</th><th className="k">Omzet</th><th className="k">Laba</th><th className="k">Margin</th></tr></thead>
              <tbody>
                {d.ringkas.toko.map((t) => (
                  <tr key={`${t.platform}-${t.shopId}`}>
                    <td>{t.nama}{t.platform === 'TikTok Shop' && <span className="t-mute"> (TikTok Shop)</span>}</td>
                    <td className="k">{rp(t.omzet)}</td>
                    <td className="k" style={t.laba < 0 ? { color: 'var(--neg)', fontWeight: 600 } : { fontWeight: 600 }}>{rp(t.laba)}</td>
                    <td className="k" style={t.laba < 0 ? { color: 'var(--neg)' } : undefined}>{pct(t.margin)}</td>
                  </tr>
                ))}
                {!d.ringkas.toko.length && <tr><td colSpan={4} className="t-mute">Belum ada pesanan di rentang ini.</td></tr>}
              </tbody>
              {d.ringkas.toko.length > 0 && (
                <tfoot><tr>
                  <td>Total</td>
                  <td className="k">{rp(d.ringkas.total.omzet)}</td>
                  <td className="k">{rp(d.ringkas.total.laba)}</td>
                  <td className="k">{pct(d.ringkas.total.margin)}</td>
                </tr></tfoot>
              )}
            </table>
          </div>
        </Panel>
        )}

        <Panel judul="Status Sinkron Toko" meta={`${d.sinkron.length} toko`}>
          <div className="table-wrap">
            <table className="g-tabel" style={{ minWidth: 360 }}>
              <thead><tr><th>Toko</th><th>Sinkron terakhir</th></tr></thead>
              <tbody>
                {d.sinkron.map((t) => (
                  <tr key={`${t.platform}-${t.shop_id}`}>
                    <td>{t.shop_name || `Toko ${t.shop_id}`}
                      {t.platform === 'TikTok Shop' && <span className="t-mute"> (TikTok Shop)</span>}</td>
                    <td className="t-mute">{jam(t.last_sync_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      </div>
    </Shell>
  );
}
