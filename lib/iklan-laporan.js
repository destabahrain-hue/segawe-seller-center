import { q, one } from './db';

/**
 * ── Kueri halaman Iklan ──
 *
 * Semuanya MEMBACA. Tidak ada yang memanggil Shopee dari sini — datanya
 * sudah ditarik lib/iklan.js (harian per toko), lib/iklan-item.js (per
 * produk dan per campaign), dan lib/iklan-jam.js (per jam).
 *
 * Empat tabel, empat sudut pandang, dan TIDAK boleh dijumlahkan silang:
 *   ad_spend          angka RESMI toko per hari — satu-satunya total
 *   ad_spend_campaign rincian per campaign  (selalu ≤ ad_spend)
 *   ad_spend_item     rincian per produk    (selalu ≤ ad_spend)
 *   ad_spend_jam      rincian per jam       (mestinya = ad_spend)
 *
 * Biaya di sini adalah pengeluaran POKOK seperti yang tampil di halaman
 * Iklan Shopee, TANPA PPN 11%. Laporan laba menambahkan PPN-nya sendiri
 * (lib/report.js) — jangan ditambahkan dua kali.
 *
 * Rentang: `dari` inklusif, `sampai` eksklusif, keduanya Date. Kolom `day`
 * adalah tanggal Jakarta, jadi batasnya diubah ke tanggal Jakarta di SQL.
 */
const HARI = (kolom, a, b) =>
  `${kolom} >= ($${a}::timestamptz AT TIME ZONE 'Asia/Jakarta')::date
   AND ${kolom} < ($${b}::timestamptz AT TIME ZONE 'Asia/Jakarta')::date`;

const tokoShopee = `s.status = 'active' AND COALESCE(s.platform, 'shopee') = 'shopee'`;

/** Kartu, grafik harian, dan tabel per toko. */
export async function ringkasIklanRentang({ dari, sampai, toko = null }) {
  const p = [dari, sampai];
  let wToko = '';
  if (toko) { p.push(Number(toko)); wToko = `AND a.shop_id = $${p.length}`; }

  const JUMLAH = `
    COALESCE(SUM(a.expense), 0) AS expense, COALESCE(SUM(a.gmv), 0) AS gmv,
    COALESCE(SUM(a.impression), 0) AS impression, COALESCE(SUM(a.clicks), 0) AS clicks,
    COALESCE(SUM(a.pesanan), 0) AS pesanan, COALESCE(SUM(a.terjual), 0) AS terjual`;

  const [total, perHari, perToko] = await Promise.all([
    one(`SELECT ${JUMLAH}, COUNT(*)::int AS baris,
                COUNT(*) FILTER (WHERE a.impression IS NULL AND a.expense > 0)::int AS tanpa_rincian
           FROM ad_spend a WHERE ${HARI('a.day', 1, 2)} ${wToko}`, p),
    q(`SELECT a.day, ${JUMLAH}
         FROM ad_spend a WHERE ${HARI('a.day', 1, 2)} ${wToko}
        GROUP BY a.day ORDER BY a.day`, p),
    q(`SELECT a.shop_id, s.shop_name, ${JUMLAH}
         FROM ad_spend a LEFT JOIN shops s ON s.shop_id = a.shop_id
        WHERE ${HARI('a.day', 1, 2)} ${wToko}
        GROUP BY a.shop_id, s.shop_name ORDER BY SUM(a.expense) DESC`, p),
  ]);
  return { total: total || {}, perHari, perToko };
}

/** Toko untuk chip penyaring: yang aktif, atau yang punya data iklan. */
export async function tokoIklan() {
  return q(`SELECT s.shop_id, s.shop_name
              FROM shops s
             WHERE (${tokoShopee}) OR EXISTS (SELECT 1 FROM ad_spend a WHERE a.shop_id = s.shop_id)
             ORDER BY s.shop_name NULLS LAST, s.shop_id`);
}

/**
 * Status campaign dari Shopee (huruf kecil) → kelompok penyaring.
 * `belanja` bukan status: itu "punya biaya di periode yang dipilih", dan
 * dijadikan bawaan karena dari ratusan campaign lama, yang ingin dilihat
 * hampir selalu yang sedang menghabiskan uang.
 */
export const SARING_CAMPAIGN = [
  ['belanja', 'Ada biaya di periode ini'],
  ['ongoing', 'Berjalan'],
  ['paused',  'Dijeda'],
  ['selesai', 'Berakhir / ditutup'],
  ['semua',   'Semua'],
];
const KONDISI_CAMPAIGN = {
  belanja: 'COALESCE(m.expense, 0) > 0',
  ongoing: `c.status = 'ongoing'`,
  paused:  `c.status = 'paused'`,
  selesai: `c.status IN ('ended', 'closed', 'deleted')`,
  semua:   'TRUE',
};

export const URUT_IKLAN = [
  ['biaya',  'Biaya terbesar',  'expense DESC NULLS LAST'],
  ['roas',   'ROAS terendah',   'roas ASC NULLS LAST, expense DESC NULLS LAST'],
  ['roasd',  'ROAS tertinggi',  'roas DESC NULLS LAST'],
  ['omzet',  'Omzet terbesar',  'gmv DESC NULLS LAST'],
  ['klik',   'Klik terbanyak',  'clicks DESC NULLS LAST'],
];
const urutSql = (kode) => (URUT_IKLAN.find(([k]) => k === kode) || URUT_IKLAN[0])[2];

export async function daftarCampaign({ dari, sampai, toko = null, saring = 'belanja', cari = null,
                                       urut = 'biaya', halaman = 1, perHalaman = 50 }) {
  const p = [dari, sampai];
  const w = [];
  if (toko) { p.push(Number(toko)); w.push(`c.shop_id = $${p.length}`); }
  if (cari) {
    p.push(`%${cari}%`);
    w.push(`(c.nama ILIKE $${p.length} OR pr.name ILIKE $${p.length}
             OR c.campaign_id::text ILIKE $${p.length})`);
  }
  const wLain = w.length ? w.join(' AND ') : 'TRUE';

  const DASAR = `
    FROM ad_campaign c
    LEFT JOIN shops s ON s.shop_id = c.shop_id
    LEFT JOIN products pr ON pr.shop_id = c.shop_id AND pr.item_id = c.item_id
    LEFT JOIN (
      SELECT shop_id, campaign_id, SUM(expense) AS expense, SUM(gmv) AS gmv,
             SUM(impression) AS impression, SUM(clicks) AS clicks, SUM(pesanan) AS pesanan
        FROM ad_spend_campaign WHERE ${HARI('day', 1, 2)}
       GROUP BY shop_id, campaign_id
    ) m ON m.shop_id = c.shop_id AND m.campaign_id = c.campaign_id`;

  const kondisi = KONDISI_CAMPAIGN[saring] || KONDISI_CAMPAIGN.belanja;
  const [baris, jumlah, hitung] = await Promise.all([
    q(`SELECT c.shop_id, c.campaign_id, c.jenis, c.nama, c.status, c.budget, c.penempatan, c.bidding,
              c.item_id, c.mulai, c.selesai, s.shop_name, pr.name AS produk, pr.image_url,
              COALESCE(m.expense, 0) AS expense, COALESCE(m.gmv, 0) AS gmv,
              COALESCE(m.impression, 0) AS impression, COALESCE(m.clicks, 0) AS clicks,
              COALESCE(m.pesanan, 0) AS pesanan,
              CASE WHEN COALESCE(m.expense, 0) > 0 THEN m.gmv / m.expense END AS roas
         ${DASAR}
        WHERE ${wLain} AND ${kondisi}
        ORDER BY ${urutSql(urut)}, c.campaign_id DESC
        LIMIT ${Number(perHalaman)} OFFSET ${(Number(halaman) - 1) * Number(perHalaman)}`, p),
    one(`SELECT COUNT(*)::int AS n, COALESCE(SUM(m.expense), 0) AS expense,
                COALESCE(SUM(m.gmv), 0) AS gmv
           ${DASAR} WHERE ${wLain} AND ${kondisi}`, p),
    one(`SELECT ${SARING_CAMPAIGN.map(([k]) =>
           `COUNT(*) FILTER (WHERE ${KONDISI_CAMPAIGN[k]})::int AS ${k}`).join(', ')}
           ${DASAR} WHERE ${wLain}`, p),
  ]);
  return { baris, total: jumlah?.n || 0, jumlah: jumlah || {}, hitung: hitung || {} };
}

/** Performa per produk. Jenis iklan digabung per produk: satu produk bisa
 *  diiklankan lewat iklan individual DAN ikut iklan otomatis sekaligus. */
export async function daftarProdukIklan({ dari, sampai, toko = null, cari = null, urut = 'biaya',
                                          halaman = 1, perHalaman = 50 }) {
  const p = [dari, sampai];
  const w = [HARI('i.day', 1, 2)];
  if (toko) { p.push(Number(toko)); w.push(`i.shop_id = $${p.length}`); }
  if (cari) {
    p.push(`%${cari}%`);
    w.push(`(pr.name ILIKE $${p.length} OR pr.item_sku ILIKE $${p.length}
             OR i.item_id::text ILIKE $${p.length})`);
  }
  const where = w.join(' AND ');
  const DASAR = `
    FROM ad_spend_item i
    LEFT JOIN shops s ON s.shop_id = i.shop_id
    LEFT JOIN products pr ON pr.shop_id = i.shop_id AND pr.item_id = i.item_id
    WHERE ${where}`;

  const [baris, jumlah] = await Promise.all([
    q(`SELECT i.shop_id, i.item_id, s.shop_name, pr.name AS produk, pr.image_url, pr.item_sku,
              SUM(i.expense) AS expense, SUM(i.gmv) AS gmv, SUM(i.impression) AS impression,
              SUM(i.clicks) AS clicks, SUM(i.pesanan) AS pesanan,
              COALESCE(SUM(i.expense) FILTER (WHERE i.sumber = 'individu'), 0) AS biaya_individu,
              COALESCE(SUM(i.expense) FILTER (WHERE i.sumber = 'otomatis'), 0) AS biaya_otomatis,
              CASE WHEN SUM(i.expense) > 0 THEN SUM(i.gmv) / SUM(i.expense) END AS roas
         ${DASAR}
        GROUP BY i.shop_id, i.item_id, s.shop_name, pr.name, pr.image_url, pr.item_sku
        ORDER BY ${urutSql(urut)}, i.item_id
        LIMIT ${Number(perHalaman)} OFFSET ${(Number(halaman) - 1) * Number(perHalaman)}`, p),
    one(`SELECT COUNT(*)::int AS n, COALESCE(SUM(expense), 0) AS expense, COALESCE(SUM(gmv), 0) AS gmv,
                COUNT(*) FILTER (WHERE expense > 0 AND gmv = 0)::int AS tanpa_omzet,
                COALESCE(SUM(expense) FILTER (WHERE expense > 0 AND gmv = 0), 0) AS biaya_tanpa_omzet
           FROM (SELECT SUM(i.expense) AS expense, SUM(i.gmv) AS gmv ${DASAR}
                  GROUP BY i.shop_id, i.item_id) x`, p),
  ]);
  return { baris, total: jumlah?.n || 0, jumlah: jumlah || {} };
}

/** Performa per jam (0–23), dijumlah sepanjang rentang. */
export async function perJamIklan({ dari, sampai, toko = null }) {
  const p = [dari, sampai];
  let wToko = '';
  if (toko) { p.push(Number(toko)); wToko = `AND j.shop_id = $${p.length}`; }
  const [baris, cakupan] = await Promise.all([
    q(`SELECT j.jam, SUM(j.expense) AS expense, SUM(j.gmv) AS gmv, SUM(j.impression) AS impression,
              SUM(j.clicks) AS clicks, SUM(j.pesanan) AS pesanan
         FROM ad_spend_jam j WHERE ${HARI('j.day', 1, 2)} ${wToko}
        GROUP BY j.jam ORDER BY j.jam`, p),
    one(`SELECT COUNT(DISTINCT j.day)::int AS hari, MIN(j.day) AS terawal, MAX(j.day) AS terakhir,
                MAX(j.fetched_at) AS ditarik
           FROM ad_spend_jam j WHERE ${HARI('j.day', 1, 2)} ${wToko}`, p),
  ]);
  const peta = new Map(baris.map((b) => [Number(b.jam), b]));
  const lengkap = [];
  for (let jam = 0; jam < 24; jam++) {
    const b = peta.get(jam) || {};
    lengkap.push({ jam, expense: Number(b.expense) || 0, gmv: Number(b.gmv) || 0,
                   impression: Number(b.impression) || 0, clicks: Number(b.clicks) || 0,
                   pesanan: Number(b.pesanan) || 0 });
  }
  return { baris: lengkap, cakupan: cakupan || {} };
}

/** Kapan tiap jenis data terakhir masuk — untuk baris keterangan di halaman. */
export async function statusDataIklan() {
  return one(`
    SELECT (SELECT MAX(day) FROM ad_spend) AS harian_sampai,
           (SELECT MIN(day) FROM ad_spend) AS harian_dari,
           (SELECT COUNT(*)::int FROM ad_campaign) AS campaign,
           (SELECT MAX(diperbarui) FROM ad_campaign) AS campaign_diperbarui,
           (SELECT MAX(day) FROM ad_spend_item) AS produk_sampai,
           (SELECT MAX(fetched_at) FROM ad_spend_jam) AS jam_ditarik,
           (SELECT MIN(day) FROM ad_spend_jam) AS jam_dari`);
}
