import { q } from './db';
import { JENIS_SQL } from './tiktok-keuangan';
import { kategoriOpex } from './opex';
import { AKTIVITAS_PEMASUKAN } from './pemasukan';

/**
 * Arus kas metode langsung satu bulan, dari uang yang tercatat di NSC:
 *  - masuk: dana cair Shopee (escrow_bersih per tanggal cair), settlement
 *    TikTok per tanggal statement, dan Pemasukan manual;
 *  - keluar: isi saldo iklan yang dipotong dari dana cair Shopee, potongan
 *    iklan di statement TikTok, Beban Operasional, dan barang masuk Gudang
 *    yang ber-harga beli.
 * Saldo awal diambil dari foto saldo rekening terakhir sebelum tanggal 1.
 */
export async function arusKasBulan(dari, sampai) {
  const [sp] = await q(`
    SELECT COALESCE(SUM(e.escrow_bersih), 0)::float AS cair, COALESCE(SUM(e.ads_topup), 0)::float AS iklan,
           COUNT(*)::int AS pesanan
      FROM order_escrow e
     WHERE e.release_at IS NOT NULL AND COALESCE(e.escrow_amount, 0) > 0
       AND (e.release_at AT TIME ZONE 'Asia/Jakarta')::date >= $1::date
       AND (e.release_at AT TIME ZONE 'Asia/Jakarta')::date < $2::date`, [dari, sampai]);
  const tt = await q(`
    SELECT ${JENIS_SQL('x')} AS jenis, COALESCE(SUM(x.settlement_amount), 0)::float AS n
      FROM tiktok_statement_tx x
     WHERE (x.statement_time AT TIME ZONE 'Asia/Jakarta')::date >= $1::date
       AND (x.statement_time AT TIME ZONE 'Asia/Jakarta')::date < $2::date
     GROUP BY 1`, [dari, sampai]).catch(() => []);
  const opex = await q(`SELECT jenis, nominal::float AS nominal FROM opex WHERE bulan = $1::date`, [dari]);
  const masukManual = await q(`SELECT kategori, COALESCE(SUM(nominal), 0)::float AS n FROM pemasukan
                                WHERE tanggal >= $1::date AND tanggal < $2::date GROUP BY 1`, [dari, sampai]);
  const [stok] = await q(`
    SELECT COALESCE(SUM(qty * unit_cost), 0)::float AS n, COUNT(*)::int AS baris
      FROM stock_moves
     WHERE direction = 'in' AND unit_cost IS NOT NULL
       AND (moved_at AT TIME ZONE 'Asia/Jakarta')::date >= $1::date
       AND (moved_at AT TIME ZONE 'Asia/Jakarta')::date < $2::date`, [dari, sampai]);
  const [saldo] = await q(`
    SELECT COALESCE(SUM(s.saldo), 0)::float AS n, COUNT(s.saldo)::int AS rekening, MAX(s.tanggal)::text AS tanggal
      FROM rekening r
      LEFT JOIN LATERAL (SELECT saldo, tanggal FROM saldo_rekening
                          WHERE rekening_id = r.id AND tanggal <= $1::date
                          ORDER BY tanggal DESC, created_at DESC LIMIT 1) s ON TRUE
     WHERE r.aktif = true`, [dari]).catch(() => [{ n: 0, rekening: 0, tanggal: null }]);
  const harian = await q(`
    WITH h AS (
      SELECT (e.release_at AT TIME ZONE 'Asia/Jakarta')::date AS d, e.escrow_bersih - COALESCE(e.ads_topup, 0) AS n
        FROM order_escrow e
       WHERE e.release_at IS NOT NULL AND COALESCE(e.escrow_amount, 0) > 0
         AND (e.release_at AT TIME ZONE 'Asia/Jakarta')::date >= $1::date
         AND (e.release_at AT TIME ZONE 'Asia/Jakarta')::date < $2::date
      UNION ALL
      SELECT (x.statement_time AT TIME ZONE 'Asia/Jakarta')::date, x.settlement_amount
        FROM tiktok_statement_tx x
       WHERE (x.statement_time AT TIME ZONE 'Asia/Jakarta')::date >= $1::date
         AND (x.statement_time AT TIME ZONE 'Asia/Jakarta')::date < $2::date
      UNION ALL
      SELECT tanggal, nominal FROM pemasukan
       WHERE tanggal >= $1::date AND tanggal < $2::date
    )
    SELECT to_char(d, 'YYYY-MM-DD') AS tgl, COALESCE(SUM(n), 0)::float AS n FROM h GROUP BY d ORDER BY d`, [dari, sampai]).catch(() => []);

  const ttJenis = Object.fromEntries(tt.map((x) => [x.jenis, x.n]));
  const manual = Object.fromEntries(masukManual.map((x) => [x.kategori, x.n]));
  const sumManual = (akt) => Object.entries(manual).filter(([k]) => AKTIVITAS_PEMASUKAN[k] === akt).reduce((s, [, n]) => s + n, 0);
  const opexOps = opex.filter((r) => kategoriOpex(r.jenis) !== 'Aset & Pembiayaan');
  const opexDana = opex.filter((r) => kategoriOpex(r.jenis) === 'Aset & Pembiayaan');
  const lainTt = ttJenis.lain || 0;

  const aktivitas = [
    { kunci: 'operasional', nama: 'Aktivitas operasional', baris: [
      { nama: 'Dana cair Shopee', n: sp.cair, sub: `${sp.pesanan.toLocaleString('id-ID')} pesanan` },
      { nama: 'Settlement TikTok (pesanan)', n: ttJenis.pesanan || 0 },
      ...(lainTt ? [{ nama: 'Penyesuaian TikTok', n: lainTt }] : []),
      { nama: 'Penjualan offline', n: manual['Penjualan offline'] || 0 },
      { nama: 'Pendapatan lain', n: manual['Pendapatan lain'] || 0 },
      { nama: 'Isi saldo iklan dari dana cair Shopee', n: -sp.iklan },
      { nama: 'Potongan iklan di statement TikTok', n: ttJenis.iklan || 0 },
      ...opexOps.map((r) => ({ nama: r.jenis, n: -r.nominal })),
      { nama: 'Pembelian stok (barang masuk Gudang)', n: -stok.n, sub: `${stok.baris} baris ber-harga beli` },
    ] },
    { kunci: 'investasi', nama: 'Aktivitas investasi', baris: [
      { nama: 'Penjualan aset', n: manual['Penjualan aset'] || 0 },
    ] },
    { kunci: 'pendanaan', nama: 'Aktivitas pendanaan', baris: [
      { nama: 'Pinjaman / modal masuk', n: sumManual('pendanaan') },
      ...opexDana.map((r) => ({ nama: r.jenis, n: -r.nominal })),
    ] },
  ];
  for (const a of aktivitas) {
    a.baris = a.baris.filter((b) => b.n !== 0 || ['Dana cair Shopee'].includes(b.nama));
    a.bersih = a.baris.reduce((s, b) => s + b.n, 0);
  }
  const masuk = aktivitas.flatMap((a) => a.baris).filter((b) => b.n > 0).reduce((s, b) => s + b.n, 0);
  const keluar = -aktivitas.flatMap((a) => a.baris).filter((b) => b.n < 0).reduce((s, b) => s + b.n, 0);
  return {
    aktivitas, masuk, keluar, bersih: masuk - keluar,
    saldoAwal: saldo?.rekening ? saldo.n : null, saldoTanggal: saldo?.tanggal || null,
    harian, stokBaris: stok.baris, opexKosong: !opex.length,
  };
}

/** Peringatan otomatis dari angka arus kas. */
export function peringatanArusKas(A) {
  const out = [];
  if (A.bersih < 0) out.push({ nada: 'tinggi', teks: `Kas keluar lebih besar dari kas masuk sebesar Rp ${Math.round(-A.bersih).toLocaleString('id-ID')}.` });
  const ops = A.aktivitas.find((a) => a.kunci === 'operasional');
  if (ops && ops.bersih < 0) out.push({ nada: 'tinggi', teks: 'Arus kas operasional negatif: penjualan bulan ini belum menutup biaya rutin.' });
  const dana = A.aktivitas.find((a) => a.kunci === 'pendanaan');
  if (dana && A.masuk && dana.baris.filter((b) => b.n > 0).reduce((s, b) => s + b.n, 0) / A.masuk > 0.3) {
    out.push({ nada: 'sedang', teks: 'Lebih dari 30% kas masuk berasal dari pinjaman atau modal.' });
  }
  if (A.opexKosong) out.push({ nada: 'sedang', teks: 'Beban Operasional bulan ini belum diisi, jadi kas keluar terlalu kecil.' });
  if (!A.stokBaris) out.push({ nada: 'sedang', teks: 'Tidak ada barang masuk Gudang ber-harga beli bulan ini; pembelian stok tidak tercatat di arus kas.' });
  if (A.saldoAwal === null) out.push({ nada: 'info', teks: 'Belum ada foto saldo rekening sebelum tanggal 1; isi di Alokasi Uang supaya saldo awal terisi.' });
  return out;
}
