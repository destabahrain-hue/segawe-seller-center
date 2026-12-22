import { q } from './db';
import { tarifPlatform } from './report';
import { saldoTersimpan } from './saldo';
import { saldoRekening } from './rekening';
import { tarifTiktok } from './gabung';
import { tarifCairTiktok } from './tiktok-keuangan';

/**
 * ── Alokasi uang: uang perusahaan sedang "parkir" di mana ──
 *
 * Diangkat dari Rida Seller Center, disesuaikan dengan NSC (tanpa brand &
 * PO, ditambah TikTok). Kelompoknya:
 *
 *  Rekening bank    Saldo bank yang DIKETIK TANGAN (tidak ada API bank):
 *                   foto saldo terakhir + mutasi yang dicatat sesudahnya.
 *  Saldo Shopee     Saldo Penjual per toko — saldo berjalan pada transaksi
 *                   dompet terbaru. Uang yang sudah bisa ditarik.
 *  Saldo TikTok     Statement TikTok yang sudah terbit tapi BELUM dibayar ke
 *                   rekening (payment_status bukan PAID/SETTLED).
 *  Persediaan       saldo gudang × HPP terbaru per Master SKU. Stok minus
 *                   dihitung nol — itu tanda pencatatan terlewat, bukan uang.
 *  Pesanan berjalan Pesanan yang uangnya BELUM masuk saldo mana pun, 60 hari
 *                   terakhir: belum dikirim, dalam pengiriman, proses retur,
 *                   dan sudah selesai tapi dananya belum dilepas. Nilainya
 *                   dana bersih dari rincian escrow kalau sudah ada; kalau
 *                   belum, omzet × (1 − tarif potongan toko itu).
 *
 * Pesanan yang dananya SUDAH dilepas tidak dihitung di sini karena uangnya
 * sudah ada di Saldo Penjual — kalau keduanya dihitung, uang yang sama
 * terhitung dua kali.
 */

const HARI = 60;

const TAHAP = [
  { kode: 'belum_kirim', label: 'Belum dikirim' },
  { kode: 'dikirim',     label: 'Dalam pengiriman' },
  { kode: 'retur',       label: 'Proses retur' },
  { kode: 'belum_cair',  label: 'Selesai, dana belum dilepas' },
];

const TAHAP_SHOPEE = `
  CASE WHEN o.status IN ('READY_TO_SHIP','PROCESSED','RETRY_SHIP','IN_CANCEL') THEN 'belum_kirim'
       WHEN o.status IN ('SHIPPED','TO_CONFIRM_RECEIVE')                     THEN 'dikirim'
       WHEN o.status = 'TO_RETURN'                                           THEN 'retur'
       WHEN o.status = 'COMPLETED'                                           THEN 'belum_cair' END`;

const TAHAP_TIKTOK = `
  CASE WHEN t.status IN ('AWAITING_SHIPMENT','PROCESSING','AWAITING_COLLECTION') THEN 'belum_kirim'
       WHEN t.status IN ('PARTIALLY_SHIPPING','IN_TRANSIT','DELIVERED')         THEN 'dikirim'
       WHEN t.status = 'COMPLETED'                                              THEN 'belum_cair' END`;

export async function alokasiUang() {
  const [stok, shopee, tiktok, tarif, tarifTt, tarifTtCair, saldo, bank, saldoTt] = await Promise.all([
    q(`SELECT ms.id, ms.code, ms.name,
              GREATEST(COALESCE(s.saldo,0),0) AS stok,
              h.hpp,
              GREATEST(COALESCE(s.saldo,0),0) * COALESCE(h.hpp,0) AS nilai
       FROM master_sku ms
       LEFT JOIN LATERAL (SELECT SUM(CASE WHEN direction='in' THEN qty WHEN direction='out' THEN -qty ELSE qty END) AS saldo
                          FROM stock_moves WHERE master_sku_id = ms.id) s ON TRUE
       LEFT JOIN LATERAL (SELECT hpp FROM master_sku_hpp WHERE master_sku_id = ms.id
                          ORDER BY effective_from DESC LIMIT 1) h ON TRUE
       WHERE COALESCE(ms.kind,'') <> 'paket' AND COALESCE(s.saldo,0) > 0
       ORDER BY 6 DESC`),
    q(`SELECT o.shop_id, s.shop_name, ${TAHAP_SHOPEE} AS tahap, COUNT(*)::int AS n,
              SUM(CASE WHEN COALESCE(e.escrow_amount,0) > 0 THEN e.escrow_amount ELSE 0 END) AS dana_rinci,
              SUM(CASE WHEN COALESCE(e.escrow_amount,0) > 0 THEN 0 ELSE p.omzet END) AS omzet_taksir
       FROM orders o
       JOIN LATERAL (SELECT SUM(qty * price) AS omzet FROM order_items WHERE order_id = o.id) p ON TRUE
       LEFT JOIN order_escrow e ON e.order_id = o.id
       LEFT JOIN shops s ON s.shop_id = o.shop_id
       WHERE o.created_time >= now() - make_interval(days => $1)
         AND o.status IN ('READY_TO_SHIP','PROCESSED','RETRY_SHIP','IN_CANCEL','SHIPPED',
                          'TO_CONFIRM_RECEIVE','TO_RETURN','COMPLETED')
         AND e.release_at IS NULL
       GROUP BY o.shop_id, s.shop_name, 3`, [HARI]),
    // TikTok: pesanan selesai dianggap sudah cair begitu muncul di transaksi
    // statement — sejak itu uangnya ada di statement (lihat Saldo TikTok).
    q(`SELECT t.shop_id, ts.shop_name, ${TAHAP_TIKTOK} AS tahap, COUNT(*)::int AS n,
              SUM(p.omzet) AS omzet
       FROM tiktok_orders t
       JOIN LATERAL (SELECT SUM(sale_price) AS omzet FROM tiktok_order_items WHERE order_id = t.order_id) p ON TRUE
       LEFT JOIN tiktok_shops ts ON ts.shop_id = t.shop_id
       WHERE t.create_time >= now() - make_interval(days => $1)
         AND t.status IN ('AWAITING_SHIPMENT','PROCESSING','AWAITING_COLLECTION','PARTIALLY_SHIPPING',
                          'IN_TRANSIT','DELIVERED','COMPLETED')
         AND NOT EXISTS (SELECT 1 FROM tiktok_statement_tx x WHERE x.order_id = t.order_id)
       GROUP BY t.shop_id, ts.shop_name, 3`, [HARI]).catch(() => []),
    tarifPlatform(),
    tarifTiktok().catch(() => null),
    tarifCairTiktok().catch(() => new Map()),
    saldoTersimpan(),
    saldoRekening(),
    q(`SELECT s.shop_id, ts.shop_name, COUNT(*)::int AS n, SUM(s.settlement_amount) AS nilai,
              MIN(s.statement_time) AS terlama
       FROM tiktok_statements s LEFT JOIN tiktok_shops ts ON ts.shop_id = s.shop_id
       WHERE s.statement_time >= now() - make_interval(days => $1)
         AND COALESCE(UPPER(s.payment_status),'') NOT IN ('PAID','SETTLED')
         AND COALESCE(s.settlement_amount,0) > 0
       GROUP BY s.shop_id, ts.shop_name`, [HARI]).catch(() => []),
  ]);

  // ── Persediaan ──
  const totalPersediaan = stok.reduce((a, r) => a + Number(r.nilai || 0), 0);
  const tanpaHpp = stok.filter((r) => r.hpp == null || Number(r.hpp) === 0).length;
  const persediaan = stok.slice(0, 15).map((r) => ({
    code: r.code, nama: r.name, stok: Number(r.stok), hpp: r.hpp == null ? null : Number(r.hpp),
    nilai: Number(r.nilai || 0),
  }));
  const sisaPersediaan = stok.slice(15).reduce((a, r) => a + Number(r.nilai || 0), 0);

  // ── Pesanan berjalan ──
  const tTt = (shop) => tarifTtCair.get(String(shop)) ?? (tarifTt ? tarifTt.tarif(shop) : 0.19);
  const baris = [
    ...shopee.map((r) => ({ mp: 'Shopee', shop: String(r.shop_id), nama: r.shop_name || String(r.shop_id),
      tahap: r.tahap, n: r.n,
      nilai: Number(r.dana_rinci || 0) + Number(r.omzet_taksir || 0) * (1 - tarif.tarif(r.shop_id)) })),
    ...tiktok.map((r) => ({ mp: 'TikTok', shop: `tt-${r.shop_id}`, nama: `${r.shop_name || r.shop_id} (TikTok)`,
      tahap: r.tahap, n: r.n, nilai: Number(r.omzet || 0) * (1 - tTt(r.shop_id)) })),
  ].filter((x) => x.tahap);

  const marketplace = TAHAP.map((t) => {
    const rows = baris.filter((x) => x.tahap === t.kode);
    return { ...t, n: rows.reduce((a, x) => a + x.n, 0), nilai: rows.reduce((a, x) => a + x.nilai, 0) };
  });
  const perTokoMap = new Map();
  for (const x of baris) {
    if (!perTokoMap.has(x.shop)) perTokoMap.set(x.shop, { nama: x.nama, mp: x.mp, n: 0, nilai: 0 });
    const t = perTokoMap.get(x.shop); t.n += x.n; t.nilai += x.nilai;
  }
  const totalMarketplace = marketplace.reduce((a, x) => a + x.nilai, 0);

  // ── Saldo TikTok belum dibayar ──
  const tiktokSaldo = {
    baris: saldoTt.map((r) => ({ nama: r.shop_name || r.shop_id, n: r.n, nilai: Number(r.nilai || 0),
                                 terlama: r.terlama })),
  };
  tiktokSaldo.total = tiktokSaldo.baris.reduce((a, x) => a + x.nilai, 0);

  return {
    saldo, bank, tiktokSaldo,
    persediaan, sisaPersediaan, totalPersediaan, tanpaHpp, barangBerstok: stok.length,
    marketplace, totalMarketplace,
    perToko: [...perTokoMap.values()].sort((a, b) => b.nilai - a.nilai),
    total: totalPersediaan + totalMarketplace + Number(saldo.total || 0)
      + Number(bank.total || 0) + tiktokSaldo.total,
    hari: HARI,
  };
}
