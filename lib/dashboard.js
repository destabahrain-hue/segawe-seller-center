import { q } from './db';
import { cariStatus } from './orders';

/**
 * Angka Dashboard gaya baru.
 *
 * Omzet memakai definisi yang sama dengan Laporan Toko dan blok Laba
 * (lib/report.js, lib/tiktok-laporan.js): nilai barang setelah diskon
 * penjual × qty, tanpa ongkir, dari pesanan berstatus selain CANCELLED dan
 * UNPAID. Pesanan batal dihitung terpisah lewat batalRentang().
 */

const PLAT = (mp) => (mp === 'shopee' || mp === 'tiktok' ? mp : null);

/** Satu baris per pesanan: platform, toko, waktu dibuat, omzet, jumlah unit. */
const CTE_OMZET = `
  omzet AS (
    SELECT 'shopee'::text AS platform, o.shop_id::text AS shop_id, o.created_time AS waktu,
           SUM(oi.price * oi.qty) AS omzet, SUM(oi.qty) AS unit
      FROM orders o JOIN order_items oi ON oi.order_id = o.id
     WHERE o.created_time >= $1 AND o.created_time < $2
       AND COALESCE(o.status, '') NOT IN ('CANCELLED','UNPAID')
       AND ($3::text IS NULL OR $3 = 'shopee')
     GROUP BY o.id, o.shop_id, o.created_time
    UNION ALL
    SELECT 'tiktok', t.shop_id, t.create_time, SUM(i.sale_price), COUNT(*)
      FROM tiktok_orders t JOIN tiktok_order_items i ON i.order_id = t.order_id
     WHERE t.create_time >= $1 AND t.create_time < $2
       AND t.status NOT IN ('CANCELLED','UNPAID')
       AND ($3::text IS NULL OR $3 = 'tiktok')
     GROUP BY t.order_id, t.shop_id, t.create_time
  )`;

/** Pesanan batal di rentang ini: jumlah dan nilai barangnya, tidak ikut omzet. */
export async function batalRentang({ dari, sampai, mp = null }) {
  const r = await q(`
    SELECT COUNT(*)::int AS pesanan, COALESCE(SUM(nilai), 0)::float AS nilai FROM (
      SELECT (SELECT SUM(oi.price * oi.qty) FROM order_items oi WHERE oi.order_id = o.id) AS nilai
        FROM orders o
       WHERE o.created_time >= $1 AND o.created_time < $2 AND o.status = 'CANCELLED'
         AND ($3::text IS NULL OR $3 = 'shopee')
      UNION ALL
      SELECT (SELECT SUM(i.sale_price) FROM tiktok_order_items i WHERE i.order_id = t.order_id)
        FROM tiktok_orders t
       WHERE t.create_time >= $1 AND t.create_time < $2 AND t.status = 'CANCELLED'
         AND ($3::text IS NULL OR $3 = 'tiktok')) b`, [dari, sampai, PLAT(mp)]);
  return r[0] || { pesanan: 0, nilai: 0 };
}

/**
 * Omzet per ember waktu sejak `dari`. Ember dihitung dari selisih ke `dari`
 * (jam atau hari WIB), jadi dua rentang beda tanggal bisa ditumpuk.
 */
export async function deretOmzet({ dari, sampai, satuan = 'hour', mp = null }) {
  const lebar = satuan === 'hour' ? 3600 : 86400;
  const rows = await q(`
    WITH ${CTE_OMZET}
    SELECT FLOOR(EXTRACT(EPOCH FROM (waktu - $1::timestamptz)) / ${lebar})::int AS ember,
           SUM(omzet) AS omzet, COUNT(*)::int AS pesanan, SUM(unit)::int AS unit
      FROM omzet GROUP BY 1 ORDER BY 1`, [dari, sampai, PLAT(mp)]);
  return rows.map((r) => ({ ember: r.ember, omzet: Number(r.omzet) || 0, pesanan: r.pesanan, unit: r.unit }));
}

/**
 * Seperti deretOmzet, tapi dipecah per toko, supaya Laporan Realtime bisa
 * menyaring toko dan membandingkan tiap toko tanpa kueri kedua.
 */
export async function deretOmzetToko({ dari, sampai, satuan = 'hour', mp = null }) {
  const lebar = satuan === 'hour' ? 3600 : 86400;
  const rows = await q(`
    WITH ${CTE_OMZET}
    SELECT FLOOR(EXTRACT(EPOCH FROM (waktu - $1::timestamptz)) / ${lebar})::int AS ember,
           platform, shop_id, SUM(omzet) AS omzet, COUNT(*)::int AS pesanan, SUM(unit)::int AS unit
      FROM omzet GROUP BY 1, 2, 3 ORDER BY 1`, [dari, sampai, PLAT(mp)]);
  return rows.map((r) => ({ ember: r.ember, platform: r.platform, shopId: r.shop_id,
                            omzet: Number(r.omzet) || 0, pesanan: r.pesanan, unit: r.unit }));
}

/** Omzet, pesanan, dan unit per toko di satu rentang. */
export async function omzetPerToko({ dari, sampai, mp = null }) {
  return q(`
    WITH ${CTE_OMZET}, toko AS (
      SELECT shop_id::text AS shop_id, shop_name, 'shopee'::text AS platform FROM shops
      UNION ALL SELECT shop_id, shop_name, 'tiktok' FROM tiktok_shops)
    SELECT t.shop_id, t.platform, COALESCE(t.shop_name, 'Toko ' || t.shop_id) AS nama,
           COALESCE(SUM(g.omzet), 0)::float AS omzet, COUNT(g.*)::int AS pesanan
      FROM toko t LEFT JOIN omzet g ON g.shop_id = t.shop_id AND g.platform = t.platform
     WHERE ($3::text IS NULL OR t.platform = $3)
     GROUP BY 1, 2, 3
     ORDER BY omzet DESC`, [dari, sampai, PLAT(mp)]);
}

/** Omzet per bulan kalender WIB, `bulan` bulan ke belakang termasuk bulan berjalan. */
export async function omzetBulanan({ bulan = 6, mp = null }) {
  const [y, m] = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' })
    .format(new Date()).split('-').map(Number);
  const a = new Date(Date.UTC(y, m - 1 - (bulan - 1), 1));
  const dari = new Date(`${a.getUTCFullYear()}-${String(a.getUTCMonth() + 1).padStart(2, '0')}-01T00:00:00+07:00`);
  const rows = await q(`
    WITH ${CTE_OMZET}
    SELECT to_char(date_trunc('month', waktu AT TIME ZONE 'Asia/Jakarta'), 'YYYY-MM') AS bulan,
           SUM(omzet)::float AS omzet
      FROM omzet GROUP BY 1 ORDER BY 1`, [dari, new Date(Date.now() + 86400000), PLAT(mp)]);
  const peta = new Map(rows.map((r) => [r.bulan, r.omzet]));
  const hasil = [];
  for (let i = 0; i < bulan; i++) {
    const t = new Date(Date.UTC(a.getUTCFullYear(), a.getUTCMonth() + i, 1));
    const k = `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, '0')}`;
    hasil.push({ bulan: k, omzet: peta.get(k) || 0, berjalan: i === bulan - 1 });
  }
  return hasil;
}

/**
 * Keadaan kerja saat ini, tidak bergantung rentang: yang belum diproses,
 * lewat batas kirim, resi belum dicetak, menunggu dijemput, per toko dan
 * per kurir. Syarat statusnya diambil dari lib/orders supaya angkanya sama
 * dengan tab di halaman Pesanan.
 */
export async function keadaanKerja({ dari, sampai, mp = null }) {
  const baru = cariStatus('baru').cond;
  const proses = cariStatus('proses').cond;
  const pickup = cariStatus('pickup').cond;
  const lewat = `(o.ship_by_date IS NOT NULL AND o.ship_by_date < now()
                  AND o.status IN ('READY_TO_SHIP','RETRY_SHIP','PROCESSED'))`;
  const belumCetak = `COALESCE(o.print_count, 0) = 0`;
  const syaratMp = `($3::text IS NULL OR o.platform = $3)`;

  const [perToko, perKurir] = await Promise.all([
    q(`SELECT o.shop_id, o.platform, MAX(o.shop_name) AS nama,
              COUNT(*) FILTER (WHERE o.created_time >= $1 AND o.created_time < $2)::int AS masuk,
              COUNT(*) FILTER (WHERE ${baru})::int AS baru,
              COUNT(*) FILTER (WHERE ${lewat})::int AS lewat,
              COUNT(*) FILTER (WHERE ${proses})::int AS proses,
              COUNT(*) FILTER (WHERE ${proses} AND ${belumCetak})::int AS siap_cetak,
              COUNT(*) FILTER (WHERE ${pickup})::int AS jemput,
              COUNT(*) FILTER (WHERE o.ship_time >= $1 AND o.ship_time < $2)::int AS dijemput
         FROM pesanan_v o
        WHERE ${syaratMp}
          AND ((o.created_time >= $1 AND o.created_time < $2)
               OR (o.ship_time >= $1 AND o.ship_time < $2)
               OR o.status IN ('READY_TO_SHIP','RETRY_SHIP','PROCESSED'))
        GROUP BY o.shop_id, o.platform`, [dari, sampai, PLAT(mp)]),
    q(`SELECT o.platform, COALESCE(NULLIF(TRIM(o.carrier), ''), 'Belum ditentukan') AS kurir,
              COUNT(*) FILTER (WHERE ${baru})::int AS baru,
              COUNT(*) FILTER (WHERE ${proses})::int AS proses,
              COUNT(*) FILTER (WHERE ${proses} AND ${belumCetak})::int AS siap_cetak,
              COUNT(*) FILTER (WHERE ${pickup})::int AS jemput
         FROM pesanan_v o
        WHERE ($1::text IS NULL OR o.platform = $1) AND o.disisihkan_at IS NULL
          AND o.status IN ('READY_TO_SHIP','RETRY_SHIP','PROCESSED')
        GROUP BY 1, 2`, [PLAT(mp)]),
  ]);

  const jumlah = (k) => perToko.reduce((a, x) => a + (x[k] || 0), 0);
  const perPlat = (k, p) => perToko.filter((x) => x.platform === p).reduce((a, x) => a + (x[k] || 0), 0);
  return {
    perToko: perToko.sort((a, b) => b.masuk - a.masuk || b.baru - a.baru),
    perKurir: perKurir
      .map((k) => ({ ...k, total: k.baru + k.proses + k.jemput }))
      .filter((k) => k.total > 0)
      .sort((a, b) => b.total - a.total),
    total: {
      baru: jumlah('baru'), baruShopee: perPlat('baru', 'shopee'), baruTiktok: perPlat('baru', 'tiktok'),
      lewat: jumlah('lewat'), siapCetak: jumlah('siap_cetak'), jemput: jumlah('jemput'),
    },
  };
}

/** Target omzet bulan berjalan (null kalau belum diisi). */
export async function targetBulan(bulan) {
  const r = await q('SELECT nilai, oleh, pada FROM target_gmv WHERE bulan = $1', [bulan]).catch(() => []);
  return r[0] ? { nilai: Number(r[0].nilai), oleh: r[0].oleh, pada: r[0].pada } : null;
}

/** Median, dipakai sebagai baseline omzet bulanan. */
export function median(xs) {
  const a = xs.filter((x) => Number.isFinite(x)).sort((p, q2) => p - q2);
  if (!a.length) return 0;
  const t = Math.floor(a.length / 2);
  return a.length % 2 ? a[t] : (a[t - 1] + a[t]) / 2;
}

/** Produk terlaris di rentang ini menurut omzet (definisi omzet yang sama). */
export async function produkTerlaris({ dari, sampai, mp = null, batas = 6 }) {
  return q(`
    SELECT nama, SUM(nilai)::float AS omzet, SUM(qty)::int AS pcs FROM (
      SELECT oi.item_name AS nama, oi.price * oi.qty AS nilai, oi.qty
        FROM orders o JOIN order_items oi ON oi.order_id = o.id
       WHERE o.created_time >= $1 AND o.created_time < $2
         AND COALESCE(o.status, '') NOT IN ('CANCELLED','UNPAID') AND ($3::text IS NULL OR $3 = 'shopee')
      UNION ALL
      SELECT i.product_name, i.sale_price, 1
        FROM tiktok_orders t JOIN tiktok_order_items i ON i.order_id = t.order_id
       WHERE t.create_time >= $1 AND t.create_time < $2
         AND t.status NOT IN ('CANCELLED','UNPAID') AND ($3::text IS NULL OR $3 = 'tiktok')) x
     GROUP BY nama ORDER BY omzet DESC LIMIT ${Number(batas) || 6}`, [dari, sampai, PLAT(mp)]);
}

/** Pesanan terbaru dari dua marketplace. */
export async function pesananTerbaru({ mp = null, batas = 6 }) {
  return q(`SELECT o.platform, o.order_sn, o.shop_name, o.status, o.total_amount::float AS nilai, o.created_time
              FROM pesanan_v o WHERE ($1::text IS NULL OR o.platform = $1)
             ORDER BY o.created_time DESC NULLS LAST LIMIT ${Number(batas) || 6}`, [PLAT(mp)]);
}
