import crypto from 'node:crypto';
import { q } from './db';
import { JENIS_SQL } from './tiktok-keuangan';

/**
 * Tambahan Laporan Bulanan gaya baru: rincian potongan marketplace, skor
 * kelengkapan laporan, dan Tutup Buku. Basisnya sama dengan
 * laporanKeuangan(): pesanan yang dananya CAIR di bulan itu.
 */

/**
 * Potongan marketplace = nilai barang − dana cair (sebelum isi saldo iklan).
 * Shopee dirinci dari escrow (komisi, biaya layanan). Diskon penjual tidak
 * ikut: harga barang di order_items sudah setelah diskon itu.
 * sisanya dicatat sebagai "lainnya" supaya totalnya tetap cocok. TikTok
 * dirinci dari transaksi statement.
 */
export async function potonganBulan(dari, sampai) {
  const TGL = `(e.release_at AT TIME ZONE 'Asia/Jakarta')::date`;
  const [sp, tt] = await Promise.all([
    q(`WITH per AS (
         SELECT o.shop_id::text AS shop_id, e.escrow_bersih, e.commission_fee, e.service_fee,
                (SELECT SUM(oi.qty * oi.price) FROM order_items oi WHERE oi.order_id = o.id) AS subtotal
           FROM order_escrow e JOIN orders o ON o.id = e.order_id
          WHERE e.release_at IS NOT NULL AND ${TGL} >= $1::date AND ${TGL} < $2::date
            AND COALESCE(e.escrow_amount, 0) > 0)
       SELECT shop_id,
              COALESCE(SUM(subtotal), 0)::float AS kotor,
              COALESCE(SUM(subtotal - escrow_bersih), 0)::float AS potongan,
              COALESCE(SUM(commission_fee), 0)::float AS komisi,
              COALESCE(SUM(service_fee), 0)::float AS layanan
         FROM per GROUP BY shop_id`, [dari, sampai]),
    q(`WITH tx AS (
         SELECT x.*, ${JENIS_SQL('x')} AS jenis FROM tiktok_statement_tx x
          WHERE (x.statement_time AT TIME ZONE 'Asia/Jakarta')::date >= $1::date
            AND (x.statement_time AT TIME ZONE 'Asia/Jakarta')::date <  $2::date)
       SELECT shop_id,
              COALESCE(SUM(-fee_amount), 0)::float AS potongan,
              COALESCE(SUM(-platform_commission_amount), 0)::float AS komisi,
              COALESCE(SUM(-transaction_fee_amount), 0)::float AS layanan,
              COALESCE(SUM(-(COALESCE(affiliate_commission_amount, 0) + COALESCE(affiliate_ads_commission_amount, 0))), 0)::float AS affiliate
         FROM tx WHERE jenis = 'pesanan' GROUP BY shop_id`, [dari, sampai]).catch(() => []),
  ]);

  const perToko = new Map();
  for (const r of sp) perToko.set(r.shop_id, Math.max(r.potongan, 0));
  for (const r of tt) perToko.set(`tt-${r.shop_id}`, Math.max(r.potongan, 0));

  const jml = (rows, k) => rows.reduce((a, r) => a + (Number(r[k]) || 0), 0);
  const total = jml(sp, 'potongan') + jml(tt, 'potongan');
  const komisi = jml(sp, 'komisi') + jml(tt, 'komisi');
  const layanan = jml(sp, 'layanan') + jml(tt, 'layanan');
  const affiliate = jml(tt, 'affiliate');
  const rinci = [
    ['Komisi marketplace', komisi],
    ['Biaya layanan & transaksi', layanan],
    ['Komisi affiliate (TikTok)', affiliate],
  ].filter(([, v]) => v > 0);
  const lainnya = total - rinci.reduce((a, [, v]) => a + v, 0);
  if (lainnya > 1) rinci.push(['Lainnya (ongkir, voucher, penyesuaian)', lainnya]);
  return { total, perToko, rinci: rinci.sort((a, b) => b[1] - a[1]) };
}

/**
 * Skor kelengkapan: seberapa bisa dipercaya angka laba bulan ini.
 * Empat komponen berbobot sama, masing-masing 0–1.
 */
export async function kelengkapan(dari, sampai, L) {
  const TGL = `(e.release_at AT TIME ZONE 'Asia/Jakarta')::date`;
  const hariBulan = Math.round((new Date(`${sampai}T00:00:00+07:00`) - new Date(`${dari}T00:00:00+07:00`)) / 86400e3);
  const [baris, escrow, iklan, cair, tiktokToko] = await Promise.all([
    q(`SELECT COUNT(oi.*)::int AS n FROM order_escrow e JOIN orders o ON o.id = e.order_id
         JOIN order_items oi ON oi.order_id = o.id
        WHERE e.release_at IS NOT NULL AND ${TGL} >= $1::date AND ${TGL} < $2::date
          AND COALESCE(e.escrow_amount, 0) > 0`, [dari, sampai]),
    q(`SELECT COUNT(*)::int AS semua, COUNT(*) FILTER (WHERE e.ads_topup IS NULL)::int AS belum
         FROM order_escrow e
        WHERE e.release_at IS NOT NULL AND ${TGL} >= $1::date AND ${TGL} < $2::date`, [dari, sampai]),
    q(`SELECT COUNT(DISTINCT day)::int AS hari FROM ad_spend WHERE day >= $1::date AND day < $2::date`, [dari, sampai]),
    // Pesanan yang DIBUAT bulan ini dan berapa yang dananya sudah cair.
    q(`SELECT COUNT(*)::int AS semua,
              COUNT(*) FILTER (WHERE e.release_at IS NOT NULL)::int AS cair,
              COALESCE(SUM(o.total_amount) FILTER (WHERE e.release_at IS NULL), 0)::float AS nilai_belum
         FROM orders o LEFT JOIN order_escrow e ON e.order_id = o.id
        WHERE o.created_time >= $1::date AT TIME ZONE 'Asia/Jakarta'
          AND o.created_time <  $2::date AT TIME ZONE 'Asia/Jakarta'
          AND o.status NOT IN ('CANCELLED','UNPAID','IN_CANCEL','TO_RETURN')`, [dari, sampai]),
    q('SELECT COUNT(*)::int AS n FROM tiktok_shops').catch(() => [{ n: 0 }]),
  ]);

  const t = L.total;
  const totalBaris = (baris[0]?.n || 0) + L.toko.filter((x) => x.platform === 'TikTok Shop')
    .reduce((a, x) => a + x.pesanan, 0);
  const hpp = totalBaris ? Math.max(1 - t.barisTanpaHpp / totalBaris, 0) : 1;

  const es = escrow[0] || { semua: 0, belum: 0 };
  const spSinkron = es.semua ? 1 - es.belum / es.semua : 1;
  const adaTiktokToko = (tiktokToko[0]?.n || 0) > 0;
  const ttSinkron = !adaTiktokToko || L.adaTiktok ? 1 : 0;
  const potongan = adaTiktokToko ? (spSinkron + ttSinkron) / 2 : spSinkron;

  const kini = new Date();
  const hariLewat = Math.min(hariBulan, Math.max(Math.ceil((kini - new Date(`${dari}T00:00:00+07:00`)) / 86400e3), 1));
  const iklanHari = Math.min((iklan[0]?.hari || 0) / hariLewat, 1);
  // Hanya diberi label kalau ada hari yang masih diketik tangan (bukan dari TikTok Ads).
  const ttManual = L.toko.some((x) => x.platform === 'TikTok Shop' && x.sumberIklan === 'manual'
    && x.sumberBelanja !== 'api');
  const beban = ((L.opexKosong ? 0 : 1) + iklanHari) / 2;

  const c = cair[0] || { semua: 0, cair: 0, nilai_belum: 0 };
  const sudahCair = c.semua ? c.cair / c.semua : 1;

  const komponen = [
    { kunci: 'hpp', label: 'HPP terisi', nilai: hpp,
      ket: t.barisTanpaHpp ? `${t.barisTanpaHpp.toLocaleString('id-ID')} baris pesanan tanpa HPP` : 'Semua baris punya HPP',
      saran: 'tautkan SKU di Master SKU' },
    { kunci: 'potongan', label: 'Potongan marketplace tersinkron', nilai: potongan,
      ket: `Shopee dari escrow${es.belum ? ` (${es.belum.toLocaleString('id-ID')} belum segar)` : ''}`
        + (adaTiktokToko ? ` · TikTok ${L.adaTiktok ? 'dari statement' : 'statement belum ada'}` : ''),
      saran: 'jalankan sinkron keuangan' },
    { kunci: 'beban', label: 'Iklan & beban operasional', nilai: beban,
      ket: [L.opexKosong ? 'Beban operasional belum diisi' : 'Beban operasional terisi',
            `iklan Shopee ${iklan[0]?.hari || 0}/${hariLewat} hari`,
            ttManual ? (L.toko.some((x) => x.platform === 'TikTok Shop' && x.sumberBelanja === 'campuran')
              ? 'iklan TikTok sebagian diisi manual' : 'iklan TikTok diisi manual') : null].filter(Boolean).join(' · '),
      saran: 'isi Beban Operasional' },
    { kunci: 'cair', label: 'Pesanan sudah cair', nilai: sudahCair,
      ket: c.nilai_belum ? `Rp ${Math.round(c.nilai_belum / 1e6).toLocaleString('id-ID')} jt pesanan Shopee bulan ini belum cair`
        : 'Semua pesanan bulan ini sudah cair',
      saran: 'tunggu dana cair' },
  ];
  const skor = Math.round((komponen.reduce((a, k) => a + k.nilai, 0) / komponen.length) * 100);
  return { skor, komponen };
}

/** Sidik angka utama, untuk mendeteksi data mentah yang berubah setelah tutup buku. */
export function sidikLaporan(L) {
  const t = L.total;
  const bulat = (x) => Math.round(Number(x) || 0);
  const isi = JSON.stringify([bulat(t.penjualan), bulat(t.hpp), bulat(t.iklan), bulat(t.totalOpex), t.pesanan,
    L.toko.map((x) => [x.shopId, bulat(x.penjualan), bulat(x.hpp), bulat(x.iklan)])]);
  return crypto.createHash('sha256').update(isi).digest('hex');
}

export async function bukuBulan(bulan) {
  const r = await q(`SELECT * FROM tutup_buku WHERE bulan = $1`, [bulan]).catch(() => []);
  return r[0] || null;
}

export async function riwayatBuku(bulan) {
  return q(`SELECT aksi, oleh, alasan, pada FROM tutup_buku_log WHERE bulan = $1 ORDER BY pada DESC LIMIT 10`,
    [bulan]).catch(() => []);
}
