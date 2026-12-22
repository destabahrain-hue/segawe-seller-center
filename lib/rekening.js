import { q } from './db';

/**
 * ── Saldo rekening bank ──
 *
 * Bank tidak punya API di sini, jadi dasarnya tetap angka yang DIKETIK orang:
 * "foto saldo" (saldo_rekening). Di atasnya ditumpuk mutasi yang memang
 * dicatat di aplikasi (mutasi_rekening):
 *
 *     saldo berjalan = foto saldo terakhir + mutasi SESUDAH foto itu
 *
 * Kenapa bukan buku kas penuh: rekening perusahaan juga dipakai untuk gaji,
 * listrik, dan transfer lain yang tidak lewat aplikasi. Kalau saldonya
 * dihitung murni dari mutasi, selisih dengan bank menumpuk tanpa batas.
 * Dengan foto saldo sebagai titik nol, tiap kali orang mencatat saldo bank
 * yang sebenarnya, hitungan kembali lurus — dan itu yang disebut rekonsiliasi.
 */
export async function saldoRekening() {
  const baris = await q(
    `SELECT r.id, r.nama, r.bank, r.aktif,
            s.saldo AS foto, s.tanggal::text AS tanggal, s.oleh, s.catatan, s.created_at,
            COALESCE(m.perubahan, 0) AS perubahan, COALESCE(m.n, 0) AS n_mutasi,
            COALESCE(s.saldo, 0) + COALESCE(m.perubahan, 0) AS saldo
     FROM rekening r
     LEFT JOIN LATERAL (
       SELECT saldo, tanggal, oleh, catatan, created_at FROM saldo_rekening
       WHERE rekening_id = r.id ORDER BY created_at DESC LIMIT 1) s ON TRUE
     LEFT JOIN LATERAL (
       SELECT SUM(CASE WHEN arah = 'masuk' THEN nominal ELSE -nominal END) AS perubahan,
              COUNT(*)::int AS n
       FROM mutasi_rekening
       WHERE rekening_id = r.id AND (s.created_at IS NULL OR created_at > s.created_at)) m ON TRUE
     WHERE r.aktif = true
     ORDER BY 10 DESC, r.nama`);

  const [riwayat, mutasi] = await Promise.all([
    q(`SELECT sr.id, sr.saldo, sr.tanggal::text AS tanggal, sr.catatan, sr.oleh, sr.created_at, r.nama
       FROM saldo_rekening sr JOIN rekening r ON r.id = sr.rekening_id
       ORDER BY sr.created_at DESC LIMIT 10`),
    // NSC tidak punya modul PO, jadi semua mutasi di sini dicatat manual.
    q(`SELECT m.id, m.arah, m.nominal, m.sumber, m.ref_id, m.keterangan, m.tanggal::text AS tanggal,
              m.oleh, m.created_at, r.nama, NULL AS po_nomor
       FROM mutasi_rekening m JOIN rekening r ON r.id = m.rekening_id
       ORDER BY m.created_at DESC LIMIT 20`),
  ]);

  const total = baris.reduce((a, b) => a + Number(b.saldo || 0), 0);
  return {
    baris, riwayat, mutasi, total,
    belumDiisi: baris.filter((b) => b.foto == null).length,
    adaMutasi: baris.some((b) => Number(b.n_mutasi) > 0),
  };
}

/** Daftar rekening untuk pemilih. */
export async function daftarRekening() {
  return q(`SELECT id, nama, bank FROM rekening WHERE aktif = true ORDER BY nama`);
}
