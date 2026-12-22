import { ensureSchema, q, one, log } from './db';

/**
 * ── Penjadwal internal ──
 *
 * Sinkronisasi dijalankan sendiri oleh server, tidak menunggu cron dari luar.
 * Alasannya pengalaman Ad Storm: cron-job.org pernah gagal 502 saat ada
 * banyak deploy berturut-turut, dan kegagalannya baru diketahui lewat email.
 * Penjadwal di dalam proses tidak punya titik gagal itu.
 *
 * /api/cron tetap ada sebagai jalur cadangan — boleh dipakai bersamaan,
 * kunci giliran di bawah mencegah keduanya jalan berbarengan.
 */
const MENIT = () => Math.max(Number(process.env.SYNC_INTERVAL_MENIT || 5), 1);
let hidup = false;

/**
 * Ambil giliran lewat satu UPDATE bersyarat. Kalau ada instance lain
 * (atau cron luar) yang baru saja jalan, baris tidak ikut terpilih dan
 * putaran ini dilewati — jadi tidak pernah dobel.
 */
async function ambilGiliran(nama, detik) {
  await q(`INSERT INTO jadwal (nama) VALUES ($1) ON CONFLICT (nama) DO NOTHING`, [nama]);
  const r = await one(
    `UPDATE jadwal SET last_run = now()
     WHERE nama = $1
       AND (last_run IS NULL OR last_run < now() - make_interval(secs => $2))
     RETURNING nama`, [nama, detik]);
  return !!r;
}

async function catat(nama, teks) {
  await q(`UPDATE jadwal SET last_note = $2 WHERE nama = $1`, [nama, String(teks).slice(0, 400)])
    .catch(() => {});
}

/**
 * Penjaga dalam proses: putaran baru tidak boleh mulai selama putaran
 * sebelumnya masih jalan.
 *
 * Kunci giliran di tabel jadwal hanya mencatat kapan putaran DIMULAI. Kalau
 * satu putaran makan lebih dari 5 menit, tik berikutnya tetap lolos dan dua
 * putaran jalan berbarengan — menarik dan menulis pesanan yang sama dua kali.
 * Pemanggil di instrumentation.js juga memutus tunggu di 55 detik, tapi
 * pekerjaannya di sini tetap berjalan; itulah asal log "[penjadwal] gagal:
 * The operation was aborted due to timeout" tiap 5 menit.
 */
let berjalanSejak = null;

export async function sekaliPutaran({ paksa = false } = {}) {
  if (berjalanSejak) {
    return { dilewati: true, alasan: `putaran sebelumnya masih jalan sejak ${Math.round((Date.now() - berjalanSejak) / 1000)} detik lalu` };
  }
  berjalanSejak = Date.now();
  try {
    return await putaranInti({ paksa });
  } finally {
    berjalanSejak = null;
  }
}

async function putaranInti({ paksa }) {
  const mulai = Date.now();
  await ensureSchema();
  const detik = MENIT() * 60 - 20;   // toleransi 20 detik agar tidak terlewat
  if (!paksa && !(await ambilGiliran('sinkron', detik))) return { dilewati: true };

  const ringkas = [];
  try {
    const { jalankanAntrean } = await import('./queue');
    const a = await jalankanAntrean({ maks: 40, budgetMs: 15000 });
    ringkas.push(`antrean ${a.selesai} selesai`);
  } catch (e) { ringkas.push(`antrean gagal: ${e.message}`); }

  try {
    const { sinkronSemua } = await import('./sync');
    const s = await sinkronSemua({ hariKeBelakang: 3 });   // 3 hari, disaring update_time
    const p = s.reduce((n, x) => n + (x.pesanan || 0), 0);
    const gagal = s.filter((x) => !x.ok).length;
    ringkas.push(`${p} pesanan${gagal ? `, ${gagal} toko gagal` : ''}`);
  } catch (e) { ringkas.push(`sinkron gagal: ${e.message}`); }

  try {
    // Tanggal pencairan datang dari endpoint terpisah (get_escrow_list) dan
    // riwayatnya panjang, jadi disapu sedikit-sedikit tiap putaran. Tanpa
    // ini Laporan Mingguan tidak akan pernah terisi.
    const { sapuCairSemua } = await import('./sync');
    const c = await sapuCairSemua({ potongan: 2, hariPerPotong: 7 });
    const t = c.reduce((n, x) => n + (x.terisi || 0), 0);
    const g = c.filter((x) => !x.ok).length;
    if (t || g) ringkas.push(`tanggal cair ${t}${g ? `, ${g} toko gagal` : ''}`);
  } catch (e) { ringkas.push(`tanggal cair gagal: ${e.message}`); }

  try {
    // Retur: sapuan maju tiap putaran (retur baru punya tenggat), plus
    // satu potong riwayat mundur supaya lama-lama habis sendiri tanpa
    // perlu ditekan manual berulang kali.
    const { sapuReturSemua } = await import('./retur');
    const rt = await sapuReturSemua();
    const nRt = rt.reduce((a, x) => a + (x.tersimpan || 0), 0);
    const gRt = rt.filter((x) => !x.ok).length;
    if (nRt || gRt) ringkas.push(`retur ${nRt}${gRt ? `, ${gRt} toko gagal` : ''}`);
    const sRt = rt.reduce((a, x) => a + (x.selaras?.berubah || 0), 0);
    if (sRt) ringkas.push(`${sRt} status pesanan retur diperbarui`);
  } catch (e) { ringkas.push(`retur gagal: ${e.message}`); }

  /**
   * Chat di latar, supaya angka "menunggu balasan" di menu dan lonceng tetap
   * hidup walau halaman Chat tidak dibuka. Toko yang baru ditarik halaman
   * Chat (kurang dari 4 menit) dilewati; anggarannya pendek dan toko yang
   * paling lama tidak ditarik didahulukan, jadi sisanya menyusul putaran
   * berikutnya. Pesan hanya dimuat untuk 2 percakapan yang berubah per toko.
   */
  try {
    if (process.env.SHOPEE_HOST && await ambilGiliran('chat', 5 * 60 - 30)) {
      const { segarkanSemua } = await import('./chat');
      const ch = await segarkanSemua({ budgetMs: 12000, jedaDetik: 4 * 60, maksPesan: 2 });
      await catat('chat', `${ch.ditarik} toko ditarik, ${ch.berubah} percakapan berubah${ch.galat.length ? `, ${ch.galat.length} toko gagal` : ''}`);
      if (ch.berubah || ch.galat.length) {
        ringkas.push(`chat ${ch.berubah} berubah${ch.galat.length ? `, ${ch.galat.length} toko gagal` : ''}`);
      }
    }
  } catch (e) { ringkas.push(`chat gagal: ${e.message}`); }

  /**
   * Chat TikTok di latar, giliran sendiri 5 menit sekali. Kuota API chat
   * TikTok 10.000 panggilan/hari, jadi toko yang baru ditarik halaman Chat
   * (kurang dari 4 menit) dilewati. Webhook NEW_MESSAGE mengisi di antaranya.
   */
  try {
    if (process.env.TIKTOK_APP_KEY && process.env.TIKTOK_APP_SECRET && await ambilGiliran('chat_tiktok', 5 * 60 - 30)) {
      const { segarkanSemua } = await import('./tiktok-chat');
      const ct = await segarkanSemua({ budgetMs: 12000, jedaDetik: 4 * 60, maksPesan: 2 });
      await catat('chat_tiktok', `${ct.ditarik} toko ditarik, ${ct.berubah} percakapan berubah${ct.galat.length ? `, GAGAL: ${ct.galat.map((g) => `${g.nama || g.shop_id}: ${g.error}`).join(' · ')}` : ''}`);
      if (ct.berubah || ct.galat.length) {
        ringkas.push(`chat tiktok ${ct.berubah} berubah${ct.galat.length ? `, ${ct.galat.length} toko gagal` : ''}`);
      }
    }
  } catch (e) { ringkas.push(`chat tiktok gagal: ${e.message}`); }

  /**
   * Ulasan produk punya giliran sendiri, 15 menit sekali, dengan anggaran
   * waktu pendek. /api/cron dipanggil dengan batas 55 detik dan putaran ini
   * sudah berisi banyak pekerjaan lain, jadi ulasan dicicil: sapuan toko
   * yang jatuh tempo dulu, sisanya untuk sapuan per produk. Yang belum
   * tersentuh diambil giliran berikutnya.
   */
  try {
    if (await ambilGiliran('ulasan', 15 * 60 - 30)) {
      const { sapuUlasan, kalimatHasil } = await import('./ulasan');
      const ul = await sapuUlasan({ budgetMs: 12000 });
      await catat('ulasan', kalimatHasil(ul));
      if (ul.baru || ul.gagal.length) {
        ringkas.push(`ulasan baru ${ul.baru}${ul.gagal.length ? `, ${ul.gagal.length} gagal` : ''}`);
      }
    }
  } catch (e) { ringkas.push(`ulasan gagal: ${e.message}`); }

  try {
    const { tarikLogistikSemua } = await import('./logistik');
    const l = await tarikLogistikSemua();
    const r = l.reduce((a, x) => a + (x.resi || 0), 0);
    const j = l.reduce((a, x) => a + (x.jejak || 0), 0);
    if (r || j) ringkas.push(`${r} resi, ${j} jejak`);
  } catch (e) { ringkas.push(`logistik gagal: ${e.message}`); }

  try {
    const { tarikIklanSemua } = await import('./iklan');
    const i = await tarikIklanSemua({ hariKeBelakang: 3 });
    const okI = i.filter((x) => x.ok).length;
    if (i.length) ringkas.push(`iklan ${okI}/${i.length} toko`);
  } catch (e) { ringkas.push(`iklan gagal: ${e.message}`); }

  /**
   * Biaya iklan PER PRODUK punya giliran sendiri, sejam sekali.
   *
   * Sengaja tidak ikut putaran 5 menit: endpoint Ads batas lajunya jauh
   * lebih ketat (panggilan keenam dengan jeda 350ms sudah ditolak), dan
   * sekali tarik butuh belasan panggilan per toko dengan jeda 1,5 detik.
   * Menjalankannya tiap 5 menit akan menghabiskan jatah laju tanpa guna —
   * angka iklan tidak berubah secepat itu.
   */
  try {
    if (await ambilGiliran('iklan-item', 3600 - 60)) {
      const { tarikIklanItemSemua } = await import('./iklan-item');
      const ii = await tarikIklanItemSemua({ hariKeBelakang: 3 });
      const okII = ii.filter((x) => x.ok).length;
      if (ii.length) ringkas.push(`iklan/produk ${okII}/${ii.length} toko`);
    }
  } catch (e) { ringkas.push(`iklan/produk gagal: ${e.message}`); }

  /**
   * Performa iklan PER JAM, setengah jam sekali: hari ini untuk semua
   * toko, plus kemarin sekali lagi setelah harinya habis. Satu panggilan
   * per toko per hari dengan jeda 1,5 detik, jadi dibatasi waktu — yang
   * belum tersentuh diambil giliran berikutnya.
   */
  try {
    if (await ambilGiliran('iklan-jam', 30 * 60 - 30)) {
      const { tarikJamSemua, kalimatJam } = await import('./iklan-jam');
      const ij = await tarikJamSemua({ hariKeBelakang: 1, budgetMs: 20000 });
      await catat('iklan-jam', kalimatJam(ij));
      if (ij.gagal.length) ringkas.push(`iklan/jam ${ij.gagal.length} gagal`);
    }
  } catch (e) { ringkas.push(`iklan/jam gagal: ${e.message}`); }

  /**
   * Sidik pembeli & pembersihan data pribadi.
   *
   * Urutannya penting dan dijaga di dua tempat: sidik diisi lebih dulu di
   * sini, dan pembersihan di lib/pembeli.js menolak menyentuh baris yang
   * sidiknya masih kosong. Kalau username dihapus duluan, riwayat
   * pelanggan untuk pesanan itu hilang selamanya.
   */
  try {
    const { isiPembeliId, isiPembeliIdRetur, bersihkanPrivasi } = await import('./pembeli');
    const sd = await isiPembeliId({ batas: 3000 });
    await isiPembeliIdRetur({ batas: 1000 });
    if (sd.terisi) ringkas.push(`sidik pembeli ${sd.terisi}${sd.sisa ? ` (sisa ${sd.sisa})` : ''}`);
    // Pembersihan hanya sekali sehari, dan baru jalan kalau sidik sudah
    // tuntas — supaya penarikan riwayat lama yang masih berjalan tidak
    // keburu kehilangan usernamenya.
    if (!sd.sisa && await ambilGiliran('privasi', 24 * 3600 - 300)) {
      const br = await bersihkanPrivasi({ batas: 20000 });
      if (br.pesanan || br.retur) {
        ringkas.push(`privasi ${br.pesanan} pesanan${br.retur ? `, ${br.retur} retur` : ''}`
          + (br.sisa ? ` (sisa ${br.sisa})` : ''));
      }
    }
  } catch (e) { ringkas.push(`privasi gagal: ${e.message}`); }

  // Isi chat dikosongkan setelah 90 hari; username dan waktu tetap.
  try {
    if (await ambilGiliran('chat_privasi', 24 * 3600 - 300)) {
      const { bersihkanChat } = await import('./chat');
      const bc = await bersihkanChat();
      if (bc.pesan) ringkas.push(`privasi chat ${bc.pesan} pesan`);
      const { bersihkanWebhookLama } = await import('./tiktok-chat');
      await bersihkanWebhookLama();
    }
  } catch (e) { ringkas.push(`privasi chat gagal: ${e.message}`); }

  // TikTok: tarik pesanan 3 hari terakhir. Ringan, karena line_items ikut
  // di hasil pencarian — tidak ada panggilan detail per pesanan.
  try {
    const { putarTiktok } = await import('./tiktok-sync');
    const tt = await putarTiktok({ hari: 3 });
    if (tt.length) ringkas.push(`tiktok: ${tt.join('; ')}`);
  } catch (e) { /* toko TikTok belum tentu ada; jangan menggagalkan putaran */ }

  /**
   * Saldo Penjual Shopee (Alokasi Uang) tiap 15 menit — satu panggilan per
   * toko, murah, tapi tidak perlu tiap putaran 5 menit.
   */
  try {
    if (await ambilGiliran('saldo_penjual', 15 * 60 - 30)) {
      const { tarikSaldo } = await import('./saldo');
      const sl = await tarikSaldo();
      if (sl.ok || sl.gagal) ringkas.push(`saldo ${sl.ok} toko${sl.gagal ? `, ${sl.gagal} gagal` : ''}`);
    }
  } catch (e) { ringkas.push(`saldo gagal: ${e.message}`); }

  /**
   * Statement & transaksi TikTok SEJAM SEKALI. Dulu statement hanya
   * ditarik saat tombol "Tarik" ditekan, jadi Laporan Keuangan TikTok akan
   * berhenti di hari terakhir seseorang ingat menekannya. Statement terbit
   * sehari sekali, jadi sejam sekali sudah jauh dari cukup.
   */
  try {
    if (await ambilGiliran('tiktok_keuangan', 3600 - 60)) {
      const catatanTt = [];
      const { tokoTiktok } = await import('./tiktok');
      const { tarikStatementTiktok } = await import('./tiktok-sync');
      const { tarikTransaksiTiktok } = await import('./tiktok-keuangan');
      for (const t of (await tokoTiktok()).filter((x) => x.status === 'active')) {
        try {
          await tarikStatementTiktok(t.shop_id, { halaman: 2, detik: 15 });
          const tx = await tarikTransaksiTiktok(t.shop_id, { detik: 30 });
          const teks = `tiktok keuangan ${t.shop_name || t.shop_id}: ${tx.statement} statement, `
            + `${tx.baris} transaksi${tx.sisa ? `, sisa ${tx.sisa}` : ''}`
            + (tx.meleset ? `, ${tx.meleset} tidak cocok jumlahnya` : '')
            + (tx.galat ? `, GALAT: ${tx.galat}` : '');
          ringkas.push(teks); catatanTt.push(teks);
        } catch (e) {
          ringkas.push(`tiktok keuangan gagal: ${e.message}`);
          catatanTt.push(`GAGAL ${t.shop_name || t.shop_id}: ${e.message}`);
        }
      }
      // Catatan sendiri, karena catatan 'sinkron' tertimpa tiap 5 menit —
      // hasil penarikan yang cuma sejam sekali tidak boleh hilang begitu.
      await catat('tiktok_keuangan', catatanTt.join(' · ') || 'tidak ada toko TikTok aktif');
    }
  } catch (e) {
    await catat('tiktok_keuangan', `GAGAL sebelum mulai: ${e.message}`).catch(() => {});
  }

  /**
   * Biaya iklan TikTok (GMV Max) dari TikTok Ads, SEKALI SEHARI mulai jam
   * 07.00 WIB. Tarik ulang 7 hari terakhir + hari ini: data GMV Max bisa
   * terlambat sampai 24 jam, jadi angka kemarin masih bisa berubah. Giliran
   * baru diambil setelah jamnya lewat, supaya tidak jalan tengah malam.
   */
  try {
    const jamWib = Number(new Intl.DateTimeFormat('en-GB',
      { timeZone: 'Asia/Jakarta', hour: '2-digit', hour12: false }).format(new Date()));
    const { adsSiap } = await import('./tiktok-ads');
    if (adsSiap() && jamWib >= 7 && await ambilGiliran('tiktok_ads_harian', 20 * 3600)) {
      try {
        const { sinkronIklanTiktok } = await import('./tiktok-ads');
        const h = await sinkronIklanTiktok({ hari: 7 });
        const teks = `${h.dari}…${h.sampai}: ${h.toko} toko, ${h.baris} hari`
          + (h.galat.length ? ` · GAGAL ${h.galat.join(' · ')}` : '')
          + (h.peringatan.length ? ` · ${h.peringatan.join(' · ')}` : '');
        ringkas.push(`tiktok ads ${teks}`);
        await catat('tiktok_ads_harian', teks.slice(0, 900));
      } catch (e) {
        ringkas.push(`tiktok ads gagal: ${e.message}`);
        await catat('tiktok_ads_harian', `GAGAL: ${e.message}`.slice(0, 900));
      }
    }
  } catch (e) { ringkas.push(`tiktok ads gagal: ${e.message}`); }

  // Listing ditarik sekali sehari supaya data produk tidak basi.
  try {
    if (await ambilGiliran('produk_harian', 24 * 3600 - 300)) {
      const { antrikanTarik } = await import('./tarik');
      const { tokoAktif } = await import('./tokens');
      const toko = (await tokoAktif()).filter((t) => (t.platform || 'shopee') === 'shopee');
      for (const t of toko) await antrikanTarik(Number(t.shop_id), 'produk');
      if (toko.length) ringkas.push(`tarik produk diantrikan ${toko.length} toko`);
    }
  } catch (e) { ringkas.push(`tarik produk harian gagal: ${e.message}`); }

  try {
    const { putarSemua } = await import('./boost');
    const b = await putarSemua();
    if (b.length) ringkas.push(`boost ${b.length} toko`);
  } catch (e) { ringkas.push(`boost gagal: ${e.message}`); }

  // Penautan SKU dari SELURUH riwayat pesanan, sehari sekali. Tiap putaran
  // 5 menit hanya memeriksa pesanan yang berubah 2 hari terakhir.
  try {
    if (await ambilGiliran('tautkan_penuh', 24 * 3600 - 300)) {
      const { tautkanOtomatis } = await import('./sync');
      const nT = await tautkanOtomatis();
      if (nT) ringkas.push(`tautkan SKU ${nT}`);
    }
  } catch (e) { ringkas.push(`tautkan SKU gagal: ${e.message}`); }

  ringkas.push(`${Math.round((Date.now() - mulai) / 1000)} detik`);
  await catat('sinkron', ringkas.join(' · '));
  return { dilewati: false, ringkas: ringkas.join(' · ') };
}

export function mulaiPenjadwal() {
  if (hidup) return;
  hidup = true;
  const jeda = MENIT() * 60 * 1000;

  // Jangan langsung jalan saat server baru hidup — beri waktu koneksi DB siap.
  setTimeout(() => { sekaliPutaran().catch((e) => console.error('[penjadwal]', e.message)); }, 25000);
  setInterval(() => { sekaliPutaran().catch((e) => console.error('[penjadwal]', e.message)); }, jeda);

  console.log(`[penjadwal] hidup, tiap ${MENIT()} menit`);
  log('penjadwal', `Penjadwal internal hidup, tiap ${MENIT()} menit`).catch(() => {});
}
