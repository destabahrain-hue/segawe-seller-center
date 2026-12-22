-- Skema Segawe Seller Center. Aman dijalankan berulang kali.

CREATE TABLE IF NOT EXISTS shops (
  shop_id            BIGINT PRIMARY KEY,
  shop_name          TEXT,
  platform           TEXT NOT NULL DEFAULT 'shopee',
  access_token       TEXT,
  refresh_token      TEXT,
  expires_at         TIMESTAMPTZ,
  status             TEXT NOT NULL DEFAULT 'active',
  last_error         TEXT,
  last_sync_at       TIMESTAMPTZ,
  connected_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ── Master SKU: pusat HPP, penautan, dan komposisi bundling ──
CREATE TABLE IF NOT EXISTS master_sku (
  id          BIGSERIAL PRIMARY KEY,
  code        TEXT UNIQUE NOT NULL,
  name        TEXT NOT NULL,
  kind        TEXT NOT NULL DEFAULT 'tunggal',   -- tunggal | paket
  unit        TEXT DEFAULT 'pcs',
  reorder_at  INTEGER NOT NULL DEFAULT 0,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS master_sku_hpp (
  id            BIGSERIAL PRIMARY KEY,
  master_sku_id BIGINT NOT NULL REFERENCES master_sku(id) ON DELETE CASCADE,
  hpp           NUMERIC(14,2) NOT NULL,
  effective_from DATE NOT NULL,
  note          TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (master_sku_id, effective_from)
);
CREATE INDEX IF NOT EXISTS idx_hpp_lookup ON master_sku_hpp (master_sku_id, effective_from DESC);

CREATE TABLE IF NOT EXISTS master_sku_component (
  parent_id BIGINT NOT NULL REFERENCES master_sku(id) ON DELETE CASCADE,
  child_id  BIGINT NOT NULL REFERENCES master_sku(id) ON DELETE RESTRICT,
  qty       INTEGER NOT NULL CHECK (qty > 0),
  PRIMARY KEY (parent_id, child_id)
);

-- SKU toko -> master SKU
CREATE TABLE IF NOT EXISTS sku_mapping (
  id            BIGSERIAL PRIMARY KEY,
  shop_id       BIGINT REFERENCES shops(shop_id) ON DELETE CASCADE,
  shop_sku      TEXT NOT NULL,
  master_sku_id BIGINT REFERENCES master_sku(id) ON DELETE SET NULL,
  auto_linked   BOOLEAN NOT NULL DEFAULT false,
  UNIQUE (shop_id, shop_sku)
);

-- ── Produk (salinan dari Shopee) ──
CREATE TABLE IF NOT EXISTS products (
  id           BIGSERIAL PRIMARY KEY,
  shop_id      BIGINT NOT NULL REFERENCES shops(shop_id) ON DELETE CASCADE,
  item_id      BIGINT NOT NULL,
  name         TEXT,
  item_sku     TEXT,
  status       TEXT,
  image_url    TEXT,
  category_id  BIGINT,
  synced_at    TIMESTAMPTZ,
  UNIQUE (shop_id, item_id)
);

CREATE TABLE IF NOT EXISTS product_models (
  id          BIGSERIAL PRIMARY KEY,
  product_id  BIGINT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  model_id    BIGINT NOT NULL,
  model_name  TEXT,
  model_sku   TEXT,
  price       NUMERIC(14,2),
  stock       INTEGER,
  UNIQUE (product_id, model_id)
);

-- ── Pesanan ──
CREATE TABLE IF NOT EXISTS orders (
  id             BIGSERIAL PRIMARY KEY,
  shop_id        BIGINT NOT NULL REFERENCES shops(shop_id) ON DELETE CASCADE,
  order_sn       TEXT NOT NULL,
  status         TEXT,
  buyer_username TEXT,
  region         TEXT,
  carrier        TEXT,
  tracking_no    TEXT,
  total_amount   NUMERIC(14,2) DEFAULT 0,
  created_time   TIMESTAMPTZ,
  ship_time      TIMESTAMPTZ,          -- dipakai untuk potong stok gudang
  stock_applied  BOOLEAN NOT NULL DEFAULT false,
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (shop_id, order_sn)
);
CREATE INDEX IF NOT EXISTS idx_orders_created ON orders (created_time DESC);
CREATE INDEX IF NOT EXISTS idx_orders_ship    ON orders (ship_time DESC);

CREATE TABLE IF NOT EXISTS order_items (
  id        BIGSERIAL PRIMARY KEY,
  order_id  BIGINT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  item_id   BIGINT,
  model_id  BIGINT,
  item_name TEXT,
  item_sku  TEXT,
  model_sku TEXT,
  qty       INTEGER NOT NULL DEFAULT 1,
  price     NUMERIC(14,2) DEFAULT 0,
  image_url TEXT
);
CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items (order_id);

-- Rincian dana yang benar-benar diterima (escrow). Lambat keluar,
-- jadi laba harian sebelum ini tersedia bersifat PERKIRAAN.
CREATE TABLE IF NOT EXISTS order_escrow (
  order_id        BIGINT PRIMARY KEY REFERENCES orders(id) ON DELETE CASCADE,
  gross_amount    NUMERIC(14,2) DEFAULT 0,
  buyer_paid      NUMERIC(14,2) DEFAULT 0,
  commission_fee  NUMERIC(14,2) DEFAULT 0,
  service_fee     NUMERIC(14,2) DEFAULT 0,
  seller_discount NUMERIC(14,2) DEFAULT 0,
  shopee_subsidy  NUMERIC(14,2) DEFAULT 0,
  escrow_amount   NUMERIC(14,2) DEFAULT 0,
  fetched_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ── Gudang: buku besar stok fisik (tidak disinkronkan ke Shopee) ──
CREATE TABLE IF NOT EXISTS stock_moves (
  id            BIGSERIAL PRIMARY KEY,
  master_sku_id BIGINT NOT NULL REFERENCES master_sku(id) ON DELETE CASCADE,
  direction     TEXT NOT NULL CHECK (direction IN ('in','out','adjust')),
  qty           INTEGER NOT NULL,
  unit_cost     NUMERIC(14,2),          -- harga beli: sumber HPP
  ref_type      TEXT,                   -- 'order' | 'manual' | 'opname'
  ref_id        TEXT,
  note          TEXT,
  moved_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_moves_sku ON stock_moves (master_sku_id, moved_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_moves_order_unique
  ON stock_moves (ref_type, ref_id, master_sku_id) WHERE ref_type = 'order';

-- ── Biaya iklan harian per toko ──
CREATE TABLE IF NOT EXISTS ad_spend (
  shop_id  BIGINT NOT NULL REFERENCES shops(shop_id) ON DELETE CASCADE,
  day      DATE NOT NULL,
  expense  NUMERIC(14,2) NOT NULL DEFAULT 0,
  gmv      NUMERIC(14,2) NOT NULL DEFAULT 0,
  PRIMARY KEY (shop_id, day)
);

-- ── Biaya iklan per PRODUK ──
--
-- ad_spend di atas tetap jadi angka RESMI toko dan tidak diubah. Tabel ini
-- rinciannya, dan sengaja tidak pernah menggantikannya: jumlah baris di sini
-- SELALU lebih kecil, karena ada iklan yang memang tidak melekat ke produk.
-- Selisih keduanya ditampilkan apa adanya di laporan, bukan disembunyikan.
--
-- sumber membedakan dua jenis iklan yang bentuk datanya berbeda:
--   individu  Iklan Individual & Grup Iklan — satu campaign satu produk,
--             dibaca dari get_product_campaign_daily_performance
--   otomatis  Iklan Produk Otomatis — satu campaign berisi puluhan produk,
--             dibaca dari get_gms_item_performance
--
-- Penamaan ini mengikuti Seller Centre, BUKAN nama di API. Shopee menyebut
-- yang pertama "manual" di API padahal isinya GMV Max ROAS, bukan bidding
-- kata kunci — memakai istilah API di layar akan menyesatkan tim.
CREATE TABLE IF NOT EXISTS ad_spend_item (
  shop_id  BIGINT NOT NULL REFERENCES shops(shop_id) ON DELETE CASCADE,
  day      DATE NOT NULL,
  item_id  BIGINT NOT NULL,
  sumber   TEXT NOT NULL,
  expense  NUMERIC(14,2) NOT NULL DEFAULT 0,
  gmv      NUMERIC(14,2) NOT NULL DEFAULT 0,
  PRIMARY KEY (shop_id, day, item_id, sumber)
);
CREATE INDEX IF NOT EXISTS ad_spend_item_hari ON ad_spend_item (shop_id, day);

-- ── Antrean tugas ──
CREATE TABLE IF NOT EXISTS jobs (
  id           BIGSERIAL PRIMARY KEY,
  kind         TEXT NOT NULL,
  shop_id      BIGINT,
  payload      JSONB NOT NULL DEFAULT '{}'::jsonb,
  status       TEXT NOT NULL DEFAULT 'pending',  -- pending|running|done|failed
  attempts     INTEGER NOT NULL DEFAULT 0,
  total_steps  INTEGER NOT NULL DEFAULT 1,
  done_steps   INTEGER NOT NULL DEFAULT 0,
  last_error   TEXT,
  run_after    TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  finished_at  TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_jobs_pick ON jobs (status, run_after);

CREATE TABLE IF NOT EXISTS activity_log (
  id         BIGSERIAL PRIMARY KEY,
  kind       TEXT,
  shop_id    BIGINT,
  message    TEXT,
  ok         BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ── Tambahan untuk halaman Pesanan (aman dijalankan berulang) ──
ALTER TABLE orders ADD COLUMN IF NOT EXISTS ship_by_date   TIMESTAMPTZ;  -- batas waktu kirim
ALTER TABLE orders ADD COLUMN IF NOT EXISTS paid_at        TIMESTAMPTZ;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS printed_at     TIMESTAMPTZ;  -- resi dicetak
ALTER TABLE orders ADD COLUMN IF NOT EXISTS packed_at      TIMESTAMPTZ;  -- selesai dikemas
ALTER TABLE orders ADD COLUMN IF NOT EXISTS completed_at   TIMESTAMPTZ;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS cancel_reason  TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS payment_method TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS recipient_name TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS phone          TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS address        TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS city           TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS district       TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS zipcode        TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS buyer_message  TEXT;

CREATE INDEX IF NOT EXISTS idx_orders_shipby ON orders (ship_by_date)
  WHERE ship_by_date IS NOT NULL;

-- ── Boost otomatis ──
CREATE TABLE IF NOT EXISTS boost_setting (
  shop_id   BIGINT PRIMARY KEY REFERENCES shops(shop_id) ON DELETE CASCADE,
  otomatis  BOOLEAN NOT NULL DEFAULT false,
  slot      INTEGER NOT NULL DEFAULT 5,
  last_run  TIMESTAMPTZ,
  last_note TEXT
);

CREATE TABLE IF NOT EXISTS boost_pool (
  id            BIGSERIAL PRIMARY KEY,
  shop_id       BIGINT NOT NULL REFERENCES shops(shop_id) ON DELETE CASCADE,
  item_id       BIGINT NOT NULL,
  aktif         BOOLEAN NOT NULL DEFAULT true,
  last_boost_at TIMESTAMPTZ,
  boost_count   INTEGER NOT NULL DEFAULT 0,
  UNIQUE (shop_id, item_id)
);
CREATE INDEX IF NOT EXISTS idx_boost_giliran ON boost_pool (shop_id, aktif, last_boost_at NULLS FIRST);

-- ── Pengguna & peran ──
CREATE TABLE IF NOT EXISTS users (
  id            BIGSERIAL PRIMARY KEY,
  nama          TEXT NOT NULL,
  username      TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  peran         TEXT NOT NULL DEFAULT 'gudang',
  aktif         BOOLEAN NOT NULL DEFAULT true,
  last_login    TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username ON users (lower(username));

-- ── Penjadwal internal (kunci agar tidak dobel jalan) ──
CREATE TABLE IF NOT EXISTS jadwal (
  nama     TEXT PRIMARY KEY,
  last_run TIMESTAMPTZ,
  last_note TEXT
);

-- ── Pelacakan paket (Tahap 1 modul Logistics) ──
ALTER TABLE orders ADD COLUMN IF NOT EXISTS tracking_status TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS tracking_at     TIMESTAMPTZ;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS tracking_info   JSONB;
CREATE INDEX IF NOT EXISTS idx_orders_kurir ON orders (carrier) WHERE carrier IS NOT NULL;

-- Nomor paket. Wajib diikutkan saat meminta dokumen resi untuk pesanan
-- yang punya paket; tanpa ini Shopee membalas "tracking number is invalid".
ALTER TABLE orders ADD COLUMN IF NOT EXISTS package_number TEXT;

-- Berapa kali label pesanan ini pernah dicetak.
ALTER TABLE orders ADD COLUMN IF NOT EXISTS print_count INTEGER NOT NULL DEFAULT 0;

-- Kapan pengiriman diatur ke Shopee (ship_order berhasil). Inilah gerbang
-- keluar dari tab "Pesanan baru" — bukan lagi penanda resi dicetak.
ALTER TABLE orders ADD COLUMN IF NOT EXISTS ship_arranged_at TIMESTAMPTZ;

-- Kapan dana pesanan dilepas Shopee. Ini dasar periode laporan keuangan —
-- laporan berisi pesanan yang dananya CAIR pada periode itu, bukan yang
-- dipesan, sama seperti metodologi laporan bulanan.
ALTER TABLE order_escrow ADD COLUMN IF NOT EXISTS release_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS idx_escrow_release ON order_escrow (release_at)
  WHERE release_at IS NOT NULL;

-- ── Peran yang bisa dibuat sendiri ──
CREATE TABLE IF NOT EXISTS roles (
  id         BIGSERIAL PRIMARY KEY,
  nama       TEXT NOT NULL,
  jelas      TEXT,
  rute       TEXT[] NOT NULL DEFAULT '{}',
  uang       BOOLEAN NOT NULL DEFAULT false,
  kelola     BOOLEAN NOT NULL DEFAULT false,
  bawaan     BOOLEAN NOT NULL DEFAULT false,   -- peran bawaan tak bisa dihapus
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_roles_nama ON roles (lower(nama));
ALTER TABLE users ADD COLUMN IF NOT EXISTS role_id BIGINT REFERENCES roles(id);

-- Peran bawaan; hanya dibuat sekali, aman dijalankan berulang.
INSERT INTO roles (nama, jelas, rute, uang, kelola, bawaan)
SELECT * FROM (VALUES
  ('Pemilik', 'Akses penuh termasuk pengaturan pengguna',
   ARRAY['*'], true, true, true),
  ('Keuangan', 'Semua laporan dan angka uang',
   ARRAY['/','/realtime','/laporan-toko','/mingguan','/keuangan','/pesanan','/master-sku','/gudang','/antrean'], true, false, true),
  ('Gudang', 'Pesanan, stok, dan Master SKU. Angka rupiah disembunyikan',
   ARRAY['/pesanan','/gudang','/master-sku','/produk','/antrean'], false, false, true),
  ('Operator Toko', 'Produk, salin listing, dan boost. Angka rupiah disembunyikan',
   ARRAY['/produk','/salin-listing','/boost','/master-sku','/pesanan','/antrean'], false, false, true)
) AS v(nama, jelas, rute, uang, kelola, bawaan)
WHERE NOT EXISTS (SELECT 1 FROM roles);

-- Sambungkan pengguna lama yang masih memakai kolom teks `peran`.
UPDATE users u SET role_id = r.id
FROM roles r
WHERE u.role_id IS NULL
  AND lower(r.nama) = CASE lower(COALESCE(u.peran,''))
        WHEN 'pemilik' THEN 'pemilik' WHEN 'keuangan' THEN 'keuangan'
        WHEN 'gudang' THEN 'gudang'   WHEN 'toko' THEN 'operator toko'
        ELSE 'gudang' END;

-- Rincian permintaan pembatalan dari pembeli.
ALTER TABLE orders ADD COLUMN IF NOT EXISTS cancel_by      TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS cancel_req_at  TIMESTAMPTZ;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS cancelled_at   TIMESTAMPTZ;

-- ── Scan & Kirim: memindahkan pesanan dikemas → siap dijemput ──
-- Pencarian resi memakai bentuk yang sudah dinormalkan, jadi indexnya
-- harus atas bentuk yang sama persis. Tanpa index ini, tiap tembakan
-- barcode menyapu seluruh tabel pesanan dan halamannya merangkak
-- begitu antrean scan menumpuk.
CREATE INDEX IF NOT EXISTS idx_orders_resi_norm
  ON orders (upper(replace(tracking_no, ' ', '')))
  WHERE tracking_no IS NOT NULL;

-- Catatan setiap tembakan barcode, yang berhasil maupun yang gagal.
-- Angka besar dan riwayat di layar dibaca dari sini, bukan dari memori
-- peramban, supaya halaman boleh ditutup atau dimuat ulang kapan saja.
CREATE TABLE IF NOT EXISTS scan_log (
  id         BIGSERIAL PRIMARY KEY,
  resi       TEXT NOT NULL,
  order_id   BIGINT REFERENCES orders(id) ON DELETE SET NULL,
  shop_id    BIGINT,
  order_sn   TEXT,
  carrier    TEXT,
  ok         BOOLEAN NOT NULL DEFAULT false,
  sebab      TEXT,            -- sukses | duplikat | tidak-ada | belum-pack | batal | ...
  pesan      TEXT,
  oleh       TEXT,
  scanned_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_scan_waktu ON scan_log (scanned_at DESC);

-- ── Penyaring waktu di halaman Pesanan ──
-- Penyaringnya bisa dipindah kolom (dibuat / dibayar / dicetak / dikirim /
-- dibatalkan), jadi tiap kolom itu perlu indexnya sendiri. created_time dan
-- ship_time sudah punya di atas; tiga sisanya ditambahkan di sini.
CREATE INDEX IF NOT EXISTS idx_orders_paid ON orders (paid_at DESC)
  WHERE paid_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_orders_printed ON orders (printed_at DESC)
  WHERE printed_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_orders_cancelled ON orders (cancelled_at DESC)
  WHERE cancelled_at IS NOT NULL;

-- ── Penarikan tanggal pencairan (get_escrow_list) ──
-- get_escrow_detail tidak mengirim waktu sama sekali, jadi tanggal cair
-- ditarik terpisah lewat get_escrow_list yang mencari BERDASARKAN rentang
-- pencairan. Riwayatnya panjang, jadi penarikan mundur dikerjakan sepotong
-- demi sepotong dan posisinya disimpan di sini supaya tiap putaran
-- melanjutkan, bukan mengulang dari awal.
CREATE TABLE IF NOT EXISTS escrow_cair (
  shop_id       BIGINT PRIMARY KEY REFERENCES shops(shop_id) ON DELETE CASCADE,
  mundur_sampai TIMESTAMPTZ,                       -- sudah disapu mundur sampai kapan
  selesai       BOOLEAN NOT NULL DEFAULT false,    -- sudah mentok pesanan terlama
  ketemu        INTEGER NOT NULL DEFAULT 0,        -- tanggal cair yang berhasil diisi
  last_run      TIMESTAMPTZ,
  last_note     TEXT
);

-- ── Pack yang ditolak Shopee ──
-- Pesanan yang gagal di-Pack dipindahkan ke tabnya sendiri, jadi keadaannya
-- harus menempel di pesanan itu — bukan cuma tercatat di tabel jobs, yang
-- tidak bisa dipakai sebagai syarat tab.
-- jenis: 'gagal'       = ditolak Shopee, perlu ditindak
--        'marketplace' = Shopee belum siap memproses, coba lagi nanti
ALTER TABLE orders ADD COLUMN IF NOT EXISTS pack_gagal_at    TIMESTAMPTZ;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS pack_gagal_jenis TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS pack_gagal_kode  TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS pack_gagal_pesan TEXT;
CREATE INDEX IF NOT EXISTS idx_orders_pack_gagal ON orders (pack_gagal_jenis, pack_gagal_at DESC)
  WHERE pack_gagal_at IS NOT NULL;

-- ── Kode jemput kurir instan ──
-- SPX Instant tidak punya nomor resi sampai pengirimannya diatur; Shopee
-- memakai pickup_code sebagai gantinya, dan tetap mau membuat labelnya.
-- Kodenya disimpan supaya bisa ditampilkan di layar.
ALTER TABLE orders ADD COLUMN IF NOT EXISTS pickup_code TEXT;

-- ── Days of Supply: riwayat permintaan harus bertanggal KIRIM ──
-- Dulu stock_moves untuk pesanan memakai moved_at = waktu sinkronisasi,
-- sehingga seluruh riwayat menumpuk di hari saat sinkron kebetulan jalan.
-- Saldonya tidak terpengaruh (penjumlahan tidak peduli waktu), tapi
-- perhitungan permintaan harian jadi ngawur. Diperbaiki mundur di sini.
UPDATE stock_moves sm
   SET moved_at = o.ship_time
  FROM orders o
 WHERE sm.ref_type = 'order'
   AND sm.ref_id = o.id::text
   AND o.ship_time IS NOT NULL
   AND sm.moved_at <> o.ship_time;

CREATE INDEX IF NOT EXISTS idx_moves_waktu ON stock_moves (moved_at DESC);

-- ── Sisa penautan yang menggantung setelah Master SKU dihapus ──
-- sku_mapping.master_sku_id memakai ON DELETE SET NULL, jadi menghapus
-- Master SKU meninggalkan baris penautan tanpa tujuan. Baris itu tidak
-- berguna, dan dulu membuat SKU-nya tidak terlihat oleh mesin usulan
-- otomatis padahal daftar "belum tertaut" tetap menampilkannya.
DELETE FROM sku_mapping WHERE master_sku_id IS NULL;

-- ── Pesanan yang sudah punya resi berarti pengirimannya SUDAH diatur ──
-- Nomor resi hanya terbit setelah permintaan logistik dibuat — entah oleh
-- aplikasi ini lewat Pack, atau oleh Shopee/Seller Centre sendiri. Kalau
-- ship_arranged_at tetap kosong, pesanan itu menetap di tab "Pesanan baru",
-- tombol Pack menawarkannya lagi, dan Shopee menolak dengan
-- "Package ... not eligible for rescheduling" — pesanan tidak pernah maju.
UPDATE orders
   SET ship_arranged_at = COALESCE(ship_time, updated_at, now())
 WHERE ship_arranged_at IS NULL
   AND NULLIF(TRIM(COALESCE(tracking_no,'')),'') IS NOT NULL;

-- ── Pesanan disisihkan ──
-- Untuk pesanan yang stoknya kosong atau perlu ditahan: dikeluarkan dari
-- daftar siap-Pack supaya tidak ikut terproses, tanpa dibatalkan.
ALTER TABLE orders ADD COLUMN IF NOT EXISTS disisihkan_at     TIMESTAMPTZ;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS disisihkan_oleh   TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS disisihkan_alasan TEXT;
CREATE INDEX IF NOT EXISTS idx_orders_disisihkan ON orders (disisihkan_at DESC)
  WHERE disisihkan_at IS NOT NULL;

-- ── Antrean dikerjakan serombongan, per toko secara bersamaan ──
-- Karena beberapa tugas kini diambil sekaligus, proses yang mati di tengah
-- jalan bisa meninggalkan tugas berstatus 'running' selamanya. started_at
-- dipakai untuk mengenali dan mengembalikannya.
ALTER TABLE jobs ADD COLUMN IF NOT EXISTS started_at TIMESTAMPTZ;

-- ── ship_time diperbaiki dari jejak logistik ──
-- Sinkron pesanan mengisi ship_time dari update_time (waktu pesanan terakhir
-- BERUBAH), bukan waktu barang diserahkan ke kurir. Untuk pesanan yang
-- statusnya masih bergerak, angka itu terus maju: pesanan yang dikirim
-- tanggal 8 bisa tercatat tanggal 11 karena hari itu statusnya berubah lagi.
-- Jejak logistik menyimpan waktu tiap langkah dari kurir, jadi data lama
-- diperbaiki mundur dari situ. Yang lebih awal yang menang.
UPDATE orders o
   SET ship_time = t.serah
  FROM (
    SELECT o2.id,
           MIN((j->>'waktu')::timestamptz) AS serah
      FROM orders o2
      CROSS JOIN LATERAL jsonb_array_elements(o2.tracking_info) AS j
     WHERE jsonb_typeof(o2.tracking_info) = 'array'
       AND j->>'waktu' IS NOT NULL
       AND COALESCE(j->>'status','') || ' ' || COALESCE(j->>'catatan','')
           ~* '(PICKUP_DONE|PICKED_UP|LOGISTICS_REQUEST_CREATED|diserahkan|dijemput|handed over|picked up)'
     GROUP BY o2.id
  ) t
 WHERE o.id = t.id
   AND t.serah IS NOT NULL
   AND (o.ship_time IS NULL OR o.ship_time > t.serah);

-- ── Template ekspor pesanan ──
-- Susunan kolom yang bisa dibuat sendiri, dipakai bersama seluruh tim.
-- Isinya hanya daftar KUNCI kolom; nama dan cara mengambil datanya tetap
-- di lib/kolom-ekspor.js, supaya template lama tidak rusak saat definisi
-- kolomnya diperbaiki.
CREATE TABLE IF NOT EXISTS export_template (
  id         BIGSERIAL PRIMARY KEY,
  nama       TEXT NOT NULL,
  kunci      JSONB NOT NULL DEFAULT '[]'::jsonb,
  dibuat_oleh TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_template_nama ON export_template (lower(nama));

-- ── HPP pada tanggal tertentu, dengan cadangan ──
-- Dulu tiap laporan mencari HPP dengan syarat effective_from <= tanggal
-- pesanan. Akibatnya pesanan yang lebih TUA dari catatan HPP pertama
-- dihitung ber-HPP nol — laba jadi terlihat jauh lebih besar dari
-- sebenarnya, dan itu tidak kelihatan salah karena angkanya tetap wajar.
--
-- Sekarang: kalau tidak ada catatan yang berlaku pada tanggal itu, dipakai
-- catatan PALING AWAL yang ada. HPP yang dicatat belakangan tetap jauh
-- lebih dekat ke kenyataan daripada nol.
--
-- Ditaruh sebagai fungsi supaya definisinya hanya di satu tempat —
-- sebelumnya pola yang sama tersebar di lima kueri dan mudah berbeda
-- sendiri saat salah satunya diperbaiki.
CREATE OR REPLACE FUNCTION hpp_pada(p_sku BIGINT, p_tgl DATE)
RETURNS NUMERIC
LANGUAGE sql STABLE AS $$
  SELECT COALESCE(
    (SELECT h.hpp FROM master_sku_hpp h
      WHERE h.master_sku_id = p_sku AND h.effective_from <= p_tgl
      ORDER BY h.effective_from DESC LIMIT 1),
    (SELECT h.hpp FROM master_sku_hpp h
      WHERE h.master_sku_id = p_sku
      ORDER BY h.effective_from ASC LIMIT 1),
    0);
$$;

-- ── Purna jual: retur & pengembalian dana ──
-- Bentuk kolomnya mengikuti balasan get_return_list apa adanya, supaya
-- tidak ada penerjemahan yang bisa salah saat disimpan. Yang diterjemahkan
-- hanya saat DITAMPILKAN.
--
-- Perhatikan ada TIGA tenggat berbeda, dan ketiganya penting:
--   due_date              batas KITA menanggapi        ← paling mendesak
--   return_ship_due_date  batas pembeli mengirim balik
--   return_seller_due_date batas kita setelah barang dikirim
CREATE TABLE IF NOT EXISTS returns (
  return_sn       TEXT PRIMARY KEY,
  shop_id         BIGINT NOT NULL,
  order_sn        TEXT,
  status          TEXT,
  reason          TEXT,
  text_reason     TEXT,
  reassessed_reason TEXT,
  refund_amount   NUMERIC(14,2),
  amount_before_discount NUMERIC(14,2),
  currency        TEXT,
  create_time     TIMESTAMPTZ,
  update_time     TIMESTAMPTZ,
  due_date        TIMESTAMPTZ,
  ship_due_date   TIMESTAMPTZ,
  seller_due_date TIMESTAMPTZ,
  tracking_number TEXT,
  needs_logistics BOOLEAN,
  negotiation_status TEXT,
  proof_status    TEXT,
  compensation_status TEXT,
  refund_type     TEXT,          -- RRBOC (sebelum selesai) / RRAOC (sesudah)
  solution        INTEGER,       -- 0 = retur + refund, 1 = refund saja
  request_type    INTEGER,       -- 0 normal, 1 in-transit, 2 return-on-the-spot
  validation_type TEXT,          -- seller_validation / warehouse_validation
  arrived_at_wh   INTEGER,       -- 1 pending, 2 ditolak, 3 masuk, 4 batal
  seller_arrange  BOOLEAN,
  proof_mandatory BOOLEAN,
  buyer_username  TEXT,          -- disamarkan Shopee (app tanpa akses data sensitif)
  dispute_reason  JSONB,
  dispute_text    JSONB,
  images          JSONB,
  items           JSONB,         -- item[] apa adanya
  follow_up       JSONB,         -- follow_up_action_list[] apa adanya
  mentah          JSONB,         -- balasan penuh, untuk melacak field baru
  fetched_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_returns_shop_waktu ON returns (shop_id, create_time DESC);
CREATE INDEX IF NOT EXISTS idx_returns_status ON returns (status);
CREATE INDEX IF NOT EXISTS idx_returns_due ON returns (due_date) WHERE due_date IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_returns_order ON returns (order_sn);

-- Posisi sapuan mundur per toko. Riwayat retur bisa panjang dan Shopee
-- membatasi lebar rentang per panggilan, jadi penarikan dikerjakan
-- sepotong demi sepotong dan posisinya disimpan supaya tiap putaran
-- MELANJUTKAN, bukan mengulang dari awal.
CREATE TABLE IF NOT EXISTS returns_sapuan (
  shop_id       BIGINT PRIMARY KEY REFERENCES shops(shop_id) ON DELETE CASCADE,
  mundur_sampai TIMESTAMPTZ,
  selesai       BOOLEAN NOT NULL DEFAULT false,
  ketemu        INTEGER NOT NULL DEFAULT 0,
  hari_potong   INTEGER NOT NULL DEFAULT 15,   -- menyesuaikan sendiri kalau ditolak
  last_run      TIMESTAMPTZ,
  last_note     TEXT
);

-- ── printed_at untuk resi yang sudah telanjur dicetak ──
-- print_count sempat naik tanpa mengisi printed_at, jadi penyaring
-- "Waktu resi dicetak" buta terhadap resi yang benar-benar dicetak dari
-- aplikasi ini — paling terasa pada instan/sameday yang resinya dicetak
-- sebelum Pack dan tidak pernah discan.
--
-- Tanggal pastinya tidak tersimpan di mana pun, jadi dipakai penanda waktu
-- terdekat yang PASTI tidak lebih awal dari saat resi dibuat: waktu
-- pengiriman diatur, lalu waktu pesanan dibuat. Menebak "sekarang" akan
-- menumpuk seluruh riwayat di hari deploy dan merusak laporan harian.
UPDATE orders
   SET printed_at = COALESCE(ship_arranged_at, created_time)
 WHERE printed_at IS NULL
   AND COALESCE(print_count, 0) > 0;

-- ═══════════════════════════════════════════════════════════════════
--  Isi Saldo Otomatis iklan — perbaikan dobel potong (14 Sep 2026)
-- ═══════════════════════════════════════════════════════════════════
--
--  Shopee memotong "Biaya Isi Saldo Otomatis (dari Penghasilan)" langsung
--  dari penghasilan tiap pesanan, lewat field get_escrow_detail bernama
--  ads_escrow_top_up_fee_or_technical_support_fee.
--
--  Itu BUKAN biaya. Itu uang kita sendiri yang pindah ke dompet iklan,
--  yang nanti keluar lagi ketika iklannya jalan dan tercatat di ad_spend.
--  Karena laporan menghitung biaya platform sebagai (omzet - escrow_amount),
--  uang yang sama terhitung DUA KALI: sekali sebagai biaya platform, sekali
--  lagi sebagai iklan.
--
--  Terbukti pada pesanan 260831SP15N5FR: harga jual 765.520, top-up 42.375,
--  dan penjumlahan seluruh biaya cocok persis dengan escrow_amount 518.094.

--  ads_topup SENGAJA boleh NULL. NULL berarti "baris ini belum pernah
--  ditarik dengan kode yang menyimpan top-up", dan itulah penanda yang
--  dipakai tarikEscrow untuk menyegarkan seluruh riwayat. Setelah ditarik
--  nilainya jadi angka (boleh 0), jadi barisnya tidak diambil lagi.
--  Tidak perlu kolom pembukuan tambahan.
ALTER TABLE order_escrow ADD COLUMN IF NOT EXISTS ads_topup NUMERIC(14,2);

--  escrow_bersih = dana cair SEBELUM dipotong isi saldo iklan. Inilah yang
--  dipakai semua perhitungan biaya platform dan penjualan mingguan.
--
--  escrow_amount yang asli DIBIARKAN apa adanya, karena itu memang uang
--  tunai yang benar-benar masuk rekening — dipakai kartu "Dana diterima".
--  Dua kolom, dua arti, jangan tertukar.
--
--  Kolom terhitung (GENERATED), jadi tidak mungkin melenceng dari rumusnya
--  dan tidak ada tempat untuk lupa memperbarui.
ALTER TABLE order_escrow ADD COLUMN IF NOT EXISTS escrow_bersih NUMERIC(14,2)
  GENERATED ALWAYS AS (COALESCE(escrow_amount,0) + COALESCE(ads_topup,0)) STORED;

CREATE INDEX IF NOT EXISTS idx_escrow_belum_segar
  ON order_escrow (order_id) WHERE ads_topup IS NULL;

-- ═══════════════════════════════════════════════════════════════════
--  Beban operasional & toko manual — untuk Laporan Keuangan
-- ═══════════════════════════════════════════════════════════════════
--
--  Sampai sekarang aplikasi tidak pernah memotong opex sama sekali, jadi
--  angka "Laba bersih" di dashboard sebenarnya laba operasional
--  marketplace — omzet dikurangi HPP, biaya platform, dan iklan saja.
--  Gaji, cicilan, listrik, wifi, dan operasional gudang tidak punya
--  tempat di mana pun.
--
--  Keputusan Prima: opex dicatat di TINGKAT GRUP, tidak dialokasikan
--  per toko. Jadi tabel ini sengaja TIDAK punya kolom shop_id.

CREATE TABLE IF NOT EXISTS opex (
  id         BIGSERIAL PRIMARY KEY,
  -- Selalu tanggal 1 bulan bersangkutan. Dipaksa di lib/opex.js supaya
  -- tidak ada dua baris untuk bulan yang sama hanya karena beda tanggal.
  bulan      DATE NOT NULL,
  jenis      TEXT NOT NULL,
  nominal    NUMERIC(14,2) NOT NULL DEFAULT 0,
  catatan    TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (bulan, jenis)
);

CREATE INDEX IF NOT EXISTS idx_opex_bulan ON opex (bulan);

--  Toko yang datanya TIDAK ditarik lewat API — sekarang cuma TikTok.
--  Diinput bulanan, ikut dijumlah di Laporan Keuangan bulanan supaya
--  angkanya sebanding dengan laporan Excel yang memuat Humaira TikTok.
--
--  TIDAK ikut di laporan mingguan: laporan mingguan berbasis tanggal
--  dana cair per pesanan, dan data manual tidak punya rincian itu.
--  Memaksakannya masuk hanya akan membuat angka mingguan menyesatkan.
CREATE TABLE IF NOT EXISTS toko_manual (
  id         BIGSERIAL PRIMARY KEY,
  bulan      DATE NOT NULL,
  nama       TEXT NOT NULL,
  -- Penjualan = uang masuk bersih (Jumlah penyelesaian pembayaran),
  -- sudah net seluruh potongan platform — sejajar dengan escrow_bersih
  -- pada toko Shopee, bukan harga yang dibayar pembeli.
  penjualan  NUMERIC(14,2) NOT NULL DEFAULT 0,
  hpp        NUMERIC(14,2) NOT NULL DEFAULT 0,
  -- Sudah termasuk PPN 11%, supaya sejajar dengan kolom "Iklan + PPN".
  iklan      NUMERIC(14,2) NOT NULL DEFAULT 0,
  catatan    TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (bulan, nama)
);

CREATE INDEX IF NOT EXISTS idx_toko_manual_bulan ON toko_manual (bulan);

-- ═══════════════════════════════════════════════════════════════════
--  Bonus iklan Shopee — diunggah dari ekspor Riwayat Transaksi
-- ═══════════════════════════════════════════════════════════════════
--
--  Metode pembukuan Prima: biaya iklan = (beban x 1,11) - bonus.
--  Bonus dikurangkan SESUDAH PPN, karena rebate TIDAK dikenai PPN.
--  Jangan tertukar dengan (beban - bonus) x 1,11 — selisihnya 11% dari
--  nilai bonusnya.
--
--  Tanpa tabel ini biaya iklan selalu KELEBIHAN. Agustus 2026 selisihnya
--  Rp 18,8 juta untuk seluruh toko Shopee.
--
--  KENAPA TIDAK DARI API: sudah dibuktikan tuntas dan jangan diulang.
--  Seluruh daftar API Name kategori Ads diperiksa — isinya cuma performa
--  campaign dan get_total_balance (saldo sesaat tanpa rincian asal).
--  get_wallet_transaction_list disapu 500 baris untuk Humaira dan hanya
--  memuat 8 jenis transaksi, tidak satu pun bonus; yang ada justru
--  SPM_DEDUCT, yaitu uang KELUAR dari dompet penjual ke dompet iklan.
--  Bonus masuk langsung ke dompet iklan, dan dompet itu tidak punya
--  endpoint sama sekali.
--
--  Sumbernya: Shopee Ads > Riwayat Transaksi > ekspor CSV, satu berkas
--  per jenis bonus. Berkasnya sendiri menyebutkan ID Toko dan rentang
--  tanggalnya, jadi tidak ada yang perlu diketik.

--  Disimpan PER HARI, bukan per bulan. Ekspornya memang per hari, dan
--  dengan begitu laporan mingguan memakai angka nyata alih-alih bagi
--  rata per hari kalender.
--
--  Sengaja TANPA batasan unik: satu tanggal bisa punya beberapa baris
--  bonus yang sah (contoh nyata: 03/08/2026 ada dua baris proteksi ROAS
--  bernilai berbeda). Pengulangan unggah ditangani dengan menghapus
--  dulu seluruh baris toko+jenis di rentang berkas, lalu memasukkan
--  ulang — lihat ganti() di lib/bonus-iklan.js.
CREATE TABLE IF NOT EXISTS bonus_iklan (
  id         BIGSERIAL PRIMARY KEY,
  shop_id    BIGINT NOT NULL,
  tanggal    DATE   NOT NULL,
  jenis      TEXT   NOT NULL,          -- 'saldo' | 'roas'
  nominal    NUMERIC(14,2) NOT NULL DEFAULT 0,
  deskripsi  TEXT,
  catatan    TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_bonus_iklan_cari
  ON bonus_iklan (shop_id, tanggal);

-- ── Perkiraan penghasilan Shopee untuk pesanan yang BELUM selesai ──
--
--  get_escrow_detail sudah memulangkan rincian penghasilan lengkap sejak
--  pesanan dibayar (terbukti 22 Sep 2026 pada pesanan READY_TO_SHIP yang
--  belum di-Pack: harga jual − komisi − layanan − biaya proses = escrow_amount,
--  cocok sampai rupiah). Dengan ini biaya platform pesanan baru tidak perlu
--  lagi DITAKSIR dengan rata-rata 180 hari — biaya campaign & voucher ikut
--  terbaca per pesanan sejak hari pertama.
--
--  SENGAJA TABEL TERPISAH dari order_escrow. Di seluruh aplikasi,
--  order_escrow.escrow_amount > 0 berarti "dana sudah final" dan menjadi
--  dasar kartu Dana diterima, Laporan Mingguan, dan Laporan Keuangan
--  (berdasarkan tanggal dana dilepas). Perkiraan TIDAK BOLEH menyentuh
--  arti itu: yang memakai tabel ini hanya taksiran biaya di Laporan Toko,
--  Dashboard, dan SKU Bocor. Begitu escrow final masuk, baris di sini
--  tidak dipakai lagi dan disapu.
CREATE TABLE IF NOT EXISTS order_escrow_perkiraan (
  order_id        BIGINT PRIMARY KEY REFERENCES orders(id) ON DELETE CASCADE,
  escrow_amount   NUMERIC(14,2) NOT NULL DEFAULT 0,
  ads_topup       NUMERIC(14,2) NOT NULL DEFAULT 0,
  commission_fee  NUMERIC(14,2) NOT NULL DEFAULT 0,
  service_fee     NUMERIC(14,2) NOT NULL DEFAULT 0,
  campaign_fee    NUMERIC(14,2) NOT NULL DEFAULT 0,
  processing_fee  NUMERIC(14,2) NOT NULL DEFAULT 0,
  fetched_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ── Gudang: jenis mutasi, supplier, petugas (pengganti sheet stok manual) ──
--
--  jenis membedakan ASAL mutasi, supaya laporan stok bisa dipecah seperti
--  sheet lama (masuk supplier / dari retur / opname, keluar Shopee / TikTok /
--  offline). direction tetap satu-satunya penentu tambah-kurang saldo:
--    shopee       out   otomatis dari pesanan yang dikirim
--    supplier     in    barang datang dari supplier
--    retur        in    barang retur kembali ke rak
--    tiktok       out   penjualan TikTok Shop (dicatat manual)
--    offline      out   penjualan langsung (dicatat manual)
--    lain_masuk   in / lain_keluar out   sampel, rusak, pinjam, dll
--    opname       adjust  koreksi hasil hitung fisik (qty bertanda)
--  batch_id mengelompokkan satu kali simpan formulir (satu surat jalan,
--  satu rekap harian), supaya bisa dibatalkan utuh kalau salah input.
ALTER TABLE stock_moves ADD COLUMN IF NOT EXISTS jenis        TEXT;
ALTER TABLE stock_moves ADD COLUMN IF NOT EXISTS supplier     TEXT;
ALTER TABLE stock_moves ADD COLUMN IF NOT EXISTS dicatat_oleh TEXT;
ALTER TABLE stock_moves ADD COLUMN IF NOT EXISTS batch_id     TEXT;
UPDATE stock_moves SET jenis = CASE
    WHEN ref_type = 'order'                        THEN 'shopee'
    WHEN direction = 'adjust' OR ref_type = 'opname' THEN 'opname'
    WHEN direction = 'in'                          THEN 'supplier'
    ELSE 'lain_keluar' END
  WHERE jenis IS NULL;
CREATE INDEX IF NOT EXISTS idx_moves_jenis ON stock_moves (jenis, moved_at);
CREATE INDEX IF NOT EXISTS idx_moves_batch ON stock_moves (batch_id) WHERE batch_id IS NOT NULL;

--  Supplier langganan per Master SKU, untuk mengelompokkan daftar belanja.
ALTER TABLE master_sku ADD COLUMN IF NOT EXISTS supplier TEXT;

-- ── Stock opname ──
--  Tim mengisi hitungan fisik (draf); hanya akun master yang MENERAPKAN
--  selisihnya ke stok. stok_sistem dipotret saat hitungan dicatat, jadi
--  barang yang keluar-masuk SETELAH dihitung tidak ikut terkoreksi.
CREATE TABLE IF NOT EXISTS opname (
  id              BIGSERIAL PRIMARY KEY,
  status          TEXT NOT NULL DEFAULT 'draf' CHECK (status IN ('draf','diterapkan','dibatalkan')),
  catatan         TEXT,
  dibuat_oleh     TEXT,
  dibuat_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  diterapkan_oleh TEXT,
  diterapkan_at   TIMESTAMPTZ
);
CREATE TABLE IF NOT EXISTS opname_baris (
  opname_id     BIGINT NOT NULL REFERENCES opname(id) ON DELETE CASCADE,
  master_sku_id BIGINT NOT NULL REFERENCES master_sku(id) ON DELETE CASCADE,
  stok_sistem   INTEGER NOT NULL,
  stok_fisik    INTEGER NOT NULL,
  dicatat_oleh  TEXT,
  dicatat_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (opname_id, master_sku_id)
);
--  Paling banyak satu draf berjalan, supaya dua orang tidak menghitung di
--  dua lembar opname yang berbeda.
CREATE UNIQUE INDEX IF NOT EXISTS idx_opname_satu_draf ON opname ((true)) WHERE status = 'draf';

-- ── Perbaikan mundur ship_time dari jejak logistik (23 Sep 2026) ──
--  Versi lama mengira "Menunggu pesanan diserahkan ke pihak jasa kirim"
--  sebagai serah-terima, jadi ship_time = waktu Pack. Yang benar waktu
--  langkah berstatus PICKED_UP / PICKUP_DONE. Idempoten: kalau nilainya
--  sudah benar, tidak ada baris yang disentuh.
UPDATE orders o SET ship_time = x.serah
  FROM (
    SELECT o2.id, MIN((e->>'waktu')::timestamptz) AS serah
      FROM orders o2, jsonb_array_elements(o2.tracking_info) e
     WHERE jsonb_typeof(o2.tracking_info) = 'array'
       AND o2.created_time >= now() - interval '120 days'
       AND UPPER(COALESCE(e->>'status','')) IN ('PICKED_UP','PICKUP_DONE','LOGISTICS_PICKUP_DONE')
       AND (e->>'waktu') IS NOT NULL
     GROUP BY o2.id
  ) x
 WHERE x.id = o.id AND o.ship_time IS DISTINCT FROM x.serah;

-- ── Izin koreksi stok per akun ──
--  Koreksi (+/−) dan pembatalan catatan gudang tadinya khusus akun master.
--  Sekarang bisa dibuka per akun dari halaman Pengguna, tanpa memberi akses
--  penuh master. Bawaannya mati: akun baru tidak bisa mengoreksi stok.
ALTER TABLE users ADD COLUMN IF NOT EXISTS boleh_koreksi BOOLEAN NOT NULL DEFAULT false;

-- ── Sidik pembeli & batas simpan data pribadi ──
--
--  pembeli_id adalah sidik SATU ARAH dari username pembeli. Dipakai untuk
--  mengelompokkan pesanan milik orang yang sama (retensi, pelanggan
--  berulang, segmen) TANPA menyimpan identitasnya. Sekali terisi tidak
--  pernah dihapus, jadi riwayat retensi tetap utuh walau data pribadi
--  pesanannya sudah dibersihkan.
--
--  Sidiknya dihitung di kode (lib/pembeli.js), bukan di SQL, karena butuh
--  kunci rahasia dari environment.
ALTER TABLE orders ADD COLUMN IF NOT EXISTS pembeli_id TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS privasi_bersih_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS idx_orders_pembeli ON orders (shop_id, pembeli_id)
  WHERE pembeli_id IS NOT NULL;
--  Pencari pekerjaan untuk dua tugas berkala di lib/pembeli.js.
CREATE INDEX IF NOT EXISTS idx_orders_pembeli_kosong ON orders (id)
  WHERE pembeli_id IS NULL AND buyer_username IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_orders_privasi ON orders (created_time)
  WHERE privasi_bersih_at IS NULL;

ALTER TABLE returns ADD COLUMN IF NOT EXISTS pembeli_id TEXT;
ALTER TABLE returns ADD COLUMN IF NOT EXISTS privasi_bersih_at TIMESTAMPTZ;

--  Kapan penarikan awal toko ini diantrikan (dipakai halaman Toko Terhubung
--  untuk membedakan "belum pernah ditarik" dari "sedang berjalan").
ALTER TABLE shops ADD COLUMN IF NOT EXISTS tarik_awal_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS idx_jobs_tarik ON jobs (shop_id, kind, status);

-- ── TikTok Shop ──
--  SENGAJA TABEL SENDIRI, bukan baris di `shops`. Seluruh penyinkron Shopee
--  membaca tokoAktif() dari shops; kalau toko TikTok ikut di sana, setiap
--  putaran akan memanggil API Shopee memakai token TikTok dan gagal terus.
--
--  shop_cipher wajib disertakan di hampir semua panggilan TikTok dan
--  berbeda per toko — tanpa itu balasannya "shop not authorized".
CREATE TABLE IF NOT EXISTS tiktok_shops (
  shop_id            TEXT PRIMARY KEY,
  shop_name          TEXT,
  shop_cipher        TEXT,
  shop_code          TEXT,
  region             TEXT,
  seller_type        TEXT,
  seller_name        TEXT,
  open_id            TEXT,
  access_token       TEXT,
  refresh_token      TEXT,
  expires_at         TIMESTAMPTZ,
  refresh_expires_at TIMESTAMPTZ,
  status             TEXT DEFAULT 'active',
  last_error         TEXT,
  last_sync_at       TIMESTAMPTZ,
  connected_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ── Data TikTok Shop ──
--  Tabel terpisah dari pesanan Shopee. Bentuk datanya berbeda cukup jauh
--  (harga per baris, escrow diganti "statement", status memakai nama lain),
--  dan mencampurnya ke tabel orders akan memaksa setiap laporan Shopee
--  menyaring platform di semua kueri — gampang terlewat, dan sekali
--  terlewat angkanya salah tanpa ketahuan.
CREATE TABLE IF NOT EXISTS tiktok_orders (
  order_id          TEXT PRIMARY KEY,
  shop_id           TEXT NOT NULL,
  status            TEXT,
  order_type        TEXT,
  create_time       TIMESTAMPTZ,
  update_time       TIMESTAMPTZ,
  rts_time          TIMESTAMPTZ,          -- diserahkan ke kurir
  collection_time   TIMESTAMPTZ,          -- dijemput kurir
  delivery_type     TEXT,
  shipping_provider TEXT,
  tracking_number   TEXT,
  is_cod            BOOLEAN,
  currency          TEXT,
  -- Semua nilai uang dari TikTok datang sebagai string; disimpan numeric.
  total_amount      NUMERIC(18,2),
  sub_total         NUMERIC(18,2),
  shipping_fee      NUMERIC(18,2),
  original_shipping_fee NUMERIC(18,2),
  platform_discount NUMERIC(18,2),
  seller_discount   NUMERIC(18,2),
  buyer_service_fee NUMERIC(18,2),
  tax               NUMERIC(18,2),
  -- Kota & provinsi dari district_info. TikTok TIDAK menyensornya seperti
  -- Shopee, tapi nama penerima, telepon, dan alamat sengaja TIDAK disimpan.
  kota              TEXT,
  provinsi          TEXT,
  pembeli_id        TEXT,                 -- sidik dari user_id, lihat lib/pembeli.js
  fetched_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_tiktok_orders_waktu ON tiktok_orders (create_time DESC);
CREATE INDEX IF NOT EXISTS idx_tiktok_orders_toko ON tiktok_orders (shop_id, create_time DESC);
CREATE INDEX IF NOT EXISTS idx_tiktok_orders_status ON tiktok_orders (status);

CREATE TABLE IF NOT EXISTS tiktok_order_items (
  line_item_id      TEXT PRIMARY KEY,
  order_id          TEXT NOT NULL REFERENCES tiktok_orders(order_id) ON DELETE CASCADE,
  shop_id           TEXT NOT NULL,
  product_id        TEXT,
  product_name      TEXT,
  sku_id            TEXT,
  seller_sku        TEXT,
  sku_name          TEXT,
  sku_image         TEXT,
  display_status    TEXT,
  sale_price        NUMERIC(18,2),
  original_price    NUMERIC(18,2),
  platform_discount NUMERIC(18,2),
  seller_discount   NUMERIC(18,2),
  currency          TEXT
);
CREATE INDEX IF NOT EXISTS idx_tiktok_items_order ON tiktok_order_items (order_id);
CREATE INDEX IF NOT EXISTS idx_tiktok_items_sku ON tiktok_order_items (seller_sku);

--  Statement = padanan escrow Shopee: berapa uang yang benar-benar masuk.
CREATE TABLE IF NOT EXISTS tiktok_statements (
  statement_id        TEXT PRIMARY KEY,
  shop_id             TEXT NOT NULL,
  statement_time      TIMESTAMPTZ,
  payment_id          TEXT,
  payment_status      TEXT,
  payment_time        TIMESTAMPTZ,
  currency            TEXT,
  settlement_amount   NUMERIC(18,2),
  revenue_amount      NUMERIC(18,2),
  fee_amount          NUMERIC(18,2),
  adjustment_amount   NUMERIC(18,2),
  shipping_cost_amount NUMERIC(18,2),
  net_sales_amount    NUMERIC(18,2),
  fetched_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_tiktok_statement_waktu ON tiktok_statements (statement_time DESC);

CREATE TABLE IF NOT EXISTS tiktok_returns (
  return_id         TEXT PRIMARY KEY,
  shop_id           TEXT NOT NULL,
  order_id          TEXT,
  return_status     TEXT,
  return_type       TEXT,
  return_reason     TEXT,
  return_reason_text TEXT,
  refund_amount     NUMERIC(18,2),
  shipping_fee_amount NUMERIC(18,2),
  discount_amount   NUMERIC(18,2),
  create_time       TIMESTAMPTZ,
  update_time       TIMESTAMPTZ,
  items             JSONB,
  fetched_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_tiktok_returns_waktu ON tiktok_returns (create_time DESC);
CREATE INDEX IF NOT EXISTS idx_tiktok_returns_order ON tiktok_returns (order_id);

--  Penanda sampai mana pesanan sudah ditarik per toko, supaya penarikan
--  berkala tidak mengulang dari awal.
ALTER TABLE tiktok_shops ADD COLUMN IF NOT EXISTS pesanan_sampai TIMESTAMPTZ;
ALTER TABLE tiktok_shops ADD COLUMN IF NOT EXISTS statement_sampai TIMESTAMPTZ;

--  Penautan SKU TikTok ke Master SKU.
--
--  TIDAK memakai tabel sku_mapping yang sudah ada: kolom shop_id di sana
--  BIGINT dan mengacu ke shops (Shopee), sementara shop_id TikTok berupa
--  teks 19 digit di tabelnya sendiri. Memaksa keduanya jadi satu tabel
--  berarti melonggarkan foreign key yang justru menjaga data Shopee.
CREATE TABLE IF NOT EXISTS tiktok_sku_mapping (
  id            BIGSERIAL PRIMARY KEY,
  shop_id       TEXT NOT NULL,
  seller_sku    TEXT NOT NULL,
  master_sku_id BIGINT REFERENCES master_sku(id) ON DELETE SET NULL,
  auto_linked   BOOLEAN NOT NULL DEFAULT false,
  UNIQUE (shop_id, seller_sku)
);
CREATE INDEX IF NOT EXISTS idx_tiktok_map_master ON tiktok_sku_mapping (master_sku_id);

--  Biaya iklan TikTok (GMV Max) — DIISI MANUAL.
--
--  Shopee memberi biaya iklan lewat API, TikTok tidak: iklan TikTok Shop
--  dikelola lewat TikTok Ads (API bisnis yang terpisah, aplikasi dan
--  otorisasinya sendiri). Daripada membiarkan laba TikTok terlihat lebih
--  besar dari kenyataan, angkanya diisi tangan per hari per toko —
--  sumbernya Seller Center, sama seperti yang selama ini dipakai di laporan
--  bulanan.
CREATE TABLE IF NOT EXISTS tiktok_ad_spend (
  shop_id   TEXT NOT NULL,
  day       DATE NOT NULL,
  biaya     NUMERIC(18,2) NOT NULL DEFAULT 0,
  catatan   TEXT,
  diubah_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (shop_id, day)
);

-- ══════════════════════════════════════════════════════════════════════
--  PESANAN GABUNGAN SHOPEE + TIKTOK (30 Sep 2026)
--
--  Halaman Pesanan kini satu untuk dua marketplace. Tabelnya TETAP
--  terpisah (tiktok_orders tidak boleh masuk ke orders — penyinkron
--  Shopee akan memanggil API Shopee untuk tiap baris di sana), yang
--  digabung hanya CARA MEMBACANYA, lewat dua view di bawah.
--
--  Pesanan TikTok diterjemahkan ke kosakata status Shopee supaya tab,
--  filter, dan pengurutan yang sudah ada berlaku apa adanya:
--     AWAITING_SHIPMENT   → READY_TO_SHIP       (tab Pesanan baru)
--     AWAITING_COLLECTION → PROCESSED + diatur  (tab Sedang dikemas)
--     IN_TRANSIT / PARTIALLY_SHIPPING → SHIPPED (tab Dikirim)
--     DELIVERED           → TO_CONFIRM_RECEIVE  (tab Dikirim)
--     COMPLETED / CANCELLED sama
--     UNPAID / ON_HOLD    → UNPAID              (tab Belum dibayar)
--  Status aslinya tetap dibawa di kolom status_asli dan itu yang tampil.
--
--  id pesanan TikTok = NEGATIF dari order_id-nya. Id Shopee selalu
--  positif (BIGSERIAL), jadi tidak mungkin bertabrakan, dan setiap rute
--  aksi Shopee (Pack, cetak resi, sisihkan) yang mencari `orders.id`
--  otomatis tidak menemukan pesanan TikTok — tidak ada yang bisa
--  terkirim ke API yang salah.
-- ══════════════════════════════════════════════════════════════════════
ALTER TABLE tiktok_orders ADD COLUMN IF NOT EXISTS batas_kirim TIMESTAMPTZ;
ALTER TABLE tiktok_orders ADD COLUMN IF NOT EXISTS bayar_time  TIMESTAMPTZ;
ALTER TABLE tiktok_orders ADD COLUMN IF NOT EXISTS paket_id    TEXT;
ALTER TABLE tiktok_shops  ADD COLUMN IF NOT EXISTS segar_kursor TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS idx_tiktok_orders_update ON tiktok_orders (update_time DESC);

-- ══════════════════════════════════════════════════════════════════════
--  TRANSAKSI STATEMENT TIKTOK (1 Okt 2026) — sumber Laporan Keuangan TikTok
--  Satu baris per transaksi di statement: pesanan yang cair, potongan
--  iklan, penyesuaian. Dibuktikan lewat /api/tiktok/uji-endpoint.
--  Hanya angka yang dipakai laporan yang disimpan — bukan JSON mentah —
--  supaya volume Postgres yang pernah penuh tidak terbebani.
-- ══════════════════════════════════════════════════════════════════════
ALTER TABLE tiktok_statements ADD COLUMN IF NOT EXISTS tx_ditarik_at TIMESTAMPTZ;
ALTER TABLE tiktok_statements ADD COLUMN IF NOT EXISTS tx_jumlah INTEGER;
CREATE TABLE IF NOT EXISTS tiktok_statement_tx (
  statement_id        TEXT NOT NULL,
  tx_id               TEXT NOT NULL,
  shop_id             TEXT NOT NULL,
  statement_time      TIMESTAMPTZ,
  order_id            TEXT,
  order_create_time   TIMESTAMPTZ,
  tipe                TEXT,
  settlement_amount   NUMERIC(18,2),
  revenue_amount      NUMERIC(18,2),
  fee_amount          NUMERIC(18,2),
  shipping_cost_amount NUMERIC(18,2),
  adjustment_amount   NUMERIC(18,2),
  gross_sales_amount  NUMERIC(18,2),
  net_sales_amount    NUMERIC(18,2),
  platform_commission_amount NUMERIC(18,2),
  transaction_fee_amount NUMERIC(18,2),
  affiliate_commission_amount NUMERIC(18,2),
  affiliate_ads_commission_amount NUMERIC(18,2),
  seller_discount_amount NUMERIC(18,2),
  platform_discount_amount NUMERIC(18,2),
  customer_payment_amount NUMERIC(18,2),
  fetched_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (statement_id, tx_id)
);
CREATE INDEX IF NOT EXISTS idx_tt_tx_waktu ON tiktok_statement_tx (statement_time);
CREATE INDEX IF NOT EXISTS idx_tt_tx_order ON tiktok_statement_tx (order_id);

-- ══════════════════════════════════════════════════════════════════════
--  ATUR KIRIM & CETAK RESI TIKTOK DARI NSC (1 Okt 2026)
--  atur_kirim_at terisi begitu Ship Package berhasil — pesanan langsung
--  pindah ke tab Sedang dikemas tanpa menunggu sinkron berikutnya.
--  cetak_count/dicetak_at = print_count/printed_at versi TikTok, supaya
--  penjaga resi kembar dan saringan Status resi berlaku sama.
-- ══════════════════════════════════════════════════════════════════════
ALTER TABLE tiktok_orders ADD COLUMN IF NOT EXISTS atur_kirim_at     TIMESTAMPTZ;
ALTER TABLE tiktok_orders ADD COLUMN IF NOT EXISTS atur_kirim_metode TEXT;
ALTER TABLE tiktok_orders ADD COLUMN IF NOT EXISTS cetak_count       INTEGER NOT NULL DEFAULT 0;
ALTER TABLE tiktok_orders ADD COLUMN IF NOT EXISTS dicetak_at        TIMESTAMPTZ;

-- ══════════════════════════════════════════════════════════════════════
--  SCAN & STOK TIKTOK (2 Okt 2026)
--  packed_at     — discan di Scan & Kirim (sama artinya dengan orders).
--  stok_applied  — stok gudang sudah dipotong untuk pesanan ini.
--  Potongan stok TikTok memakai ref_type 'tiktok_order' supaya tidak pernah
--  bertabrakan dengan id pesanan Shopee di ref_type 'order'.
-- ══════════════════════════════════════════════════════════════════════
ALTER TABLE tiktok_orders ADD COLUMN IF NOT EXISTS packed_at    TIMESTAMPTZ;
ALTER TABLE tiktok_orders ADD COLUMN IF NOT EXISTS stok_applied BOOLEAN NOT NULL DEFAULT false;
CREATE INDEX IF NOT EXISTS idx_tiktok_resi_norm
  ON tiktok_orders (upper(replace(tracking_number, ' ', '')));
ALTER TABLE scan_log ADD COLUMN IF NOT EXISTS toko_nama TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_moves_tiktok_order
  ON stock_moves (ref_type, ref_id, master_sku_id) WHERE ref_type = 'tiktok_order';

-- Tayangan & klik iklan per item per hari (Laporan SKU, 6 Okt 2026).
-- Baris lama bernilai 0 sampai ditarik ulang.
ALTER TABLE ad_spend_item ADD COLUMN IF NOT EXISTS impression BIGINT NOT NULL DEFAULT 0;
ALTER TABLE ad_spend_item ADD COLUMN IF NOT EXISTS clicks     BIGINT NOT NULL DEFAULT 0;

-- ══════════════════════════════════════════════════════════════════════
--  ALOKASI UANG (12 Okt 2026, diangkat dari Rida Seller Center)
--  Saldo Penjual Shopee per toko + saldo rekening bank yang diketik tangan.
-- ══════════════════════════════════════════════════════════════════════
CREATE TABLE IF NOT EXISTS saldo_toko (
  shop_id       BIGINT PRIMARY KEY REFERENCES shops(shop_id) ON DELETE CASCADE,
  saldo         NUMERIC(16,2),
  mata_uang     TEXT,
  transaksi_at  TIMESTAMPTZ,
  diambil_at    TIMESTAMPTZ,
  kolom         TEXT,
  contoh_kolom  TEXT,
  galat         TEXT
);
CREATE TABLE IF NOT EXISTS rekening (
  id         BIGSERIAL PRIMARY KEY,
  nama       TEXT NOT NULL,
  bank       TEXT,
  aktif      BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS saldo_rekening (
  id          BIGSERIAL PRIMARY KEY,
  rekening_id BIGINT NOT NULL REFERENCES rekening(id) ON DELETE CASCADE,
  saldo       NUMERIC(16,2) NOT NULL,
  tanggal     DATE NOT NULL DEFAULT CURRENT_DATE,
  catatan     TEXT,
  oleh        TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_saldo_rekening ON saldo_rekening (rekening_id, created_at DESC);
CREATE TABLE IF NOT EXISTS mutasi_rekening (
  id          BIGSERIAL PRIMARY KEY,
  rekening_id BIGINT NOT NULL REFERENCES rekening(id) ON DELETE CASCADE,
  arah        TEXT NOT NULL CHECK (arah IN ('masuk','keluar')),
  nominal     NUMERIC(16,2) NOT NULL CHECK (nominal > 0),
  sumber      TEXT NOT NULL DEFAULT 'manual',
  ref_id      TEXT,
  keterangan  TEXT,
  tanggal     DATE NOT NULL DEFAULT CURRENT_DATE,
  oleh        TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_mutasi_rekening ON mutasi_rekening (rekening_id, created_at DESC);

DROP VIEW IF EXISTS pesanan_item_v;
DROP VIEW IF EXISTS pesanan_v;

CREATE VIEW pesanan_v AS
SELECT o.id,
       'shopee'::text        AS platform,
       o.shop_id::text       AS shop_id,
       s.shop_name,
       o.order_sn,
       o.status,
       o.status              AS status_asli,
       o.buyer_username, o.region, o.city, o.district, o.zipcode, o.address,
       o.recipient_name, o.phone, o.buyer_message, o.payment_method,
       o.carrier, o.tracking_no, o.tracking_status, o.tracking_info,
       o.package_number, o.pickup_code,
       o.total_amount, o.created_time, o.paid_at, o.ship_by_date,
       o.printed_at, o.print_count, o.ship_arranged_at, o.packed_at,
       o.ship_time, o.completed_at,
       o.cancel_reason, o.cancel_by, o.cancel_req_at, o.cancelled_at,
       o.pack_gagal_at, o.pack_gagal_jenis, o.pack_gagal_kode, o.pack_gagal_pesan,
       o.disisihkan_at, o.disisihkan_oleh, o.disisihkan_alasan,
       o.stock_applied
  FROM orders o
  LEFT JOIN shops s ON s.shop_id = o.shop_id
UNION ALL
SELECT CASE WHEN t.order_id ~ '^[0-9]{1,18}$' THEN -(t.order_id::bigint) END,
       'tiktok',
       t.shop_id,
       ts.shop_name,
       t.order_id,
       CASE t.status
         WHEN 'AWAITING_SHIPMENT'   THEN 'READY_TO_SHIP'
         WHEN 'PROCESSING'          THEN 'READY_TO_SHIP'
         WHEN 'AWAITING_COLLECTION' THEN 'PROCESSED'
         WHEN 'PARTIALLY_SHIPPING'  THEN 'SHIPPED'
         WHEN 'IN_TRANSIT'          THEN 'SHIPPED'
         WHEN 'DELIVERED'           THEN 'TO_CONFIRM_RECEIVE'
         WHEN 'ON_HOLD'             THEN 'UNPAID'
         ELSE t.status END,
       t.status,
       NULL, t.provinsi, t.kota, NULL, NULL, NULL,
       NULL, NULL, NULL,
       CASE WHEN t.is_cod THEN 'COD' END,
       t.shipping_provider, t.tracking_number, NULL, NULL::jsonb,
       t.paket_id, NULL,
       t.total_amount, t.create_time, t.bayar_time, t.batas_kirim,
       t.dicetak_at, t.cetak_count,
       -- "Diatur kirim" = penjual sudah menyatakan siap kirim di TikTok,
       -- lewat NSC (atur_kirim_at) atau lewat Seller Center (status).
       COALESCE(t.atur_kirim_at,
         CASE WHEN t.status IN ('AWAITING_COLLECTION','PARTIALLY_SHIPPING','IN_TRANSIT',
                                'DELIVERED','COMPLETED')
              THEN COALESCE(t.rts_time, t.update_time) END),
       t.packed_at,
       CASE WHEN t.status IN ('PARTIALLY_SHIPPING','IN_TRANSIT','DELIVERED','COMPLETED')
            THEN COALESCE(t.collection_time, t.rts_time) END,
       CASE WHEN t.status = 'COMPLETED' THEN t.update_time END,
       NULL, NULL, NULL::timestamptz,
       CASE WHEN t.status = 'CANCELLED' THEN t.update_time END,
       NULL::timestamptz, NULL, NULL, NULL,
       NULL::timestamptz, NULL, NULL,
       t.stok_applied
  FROM tiktok_orders t
  LEFT JOIN tiktok_shops ts ON ts.shop_id = t.shop_id;

--  Baris barang gabungan. TikTok menyimpan SATU BARIS PER UNIT, jadi di
--  sini dikelompokkan per SKU + harga supaya tampil "× 2" seperti Shopee,
--  bukan dua baris kembar.
CREATE VIEW pesanan_item_v AS
SELECT oi.id, oi.order_id, 'shopee'::text AS platform,
       oi.item_id::text AS item_id, oi.item_name, oi.item_sku, oi.model_sku,
       oi.qty, oi.price, oi.image_url
  FROM order_items oi
UNION ALL
SELECT -(abs(hashtext(MIN(i.line_item_id)))::bigint) - 1,
       CASE WHEN i.order_id ~ '^[0-9]{1,18}$' THEN -(i.order_id::bigint) END,
       'tiktok',
       MAX(i.product_id), i.product_name, i.seller_sku, NULL,
       COUNT(*)::int, i.sale_price, MAX(i.sku_image)
  FROM tiktok_order_items i
 GROUP BY i.order_id, i.product_name, i.seller_sku, i.sale_price;

-- ── Log aktivitas berpelaku (Virtual Office paket 3, 19 Nov 2026) ──
--  Sebelumnya activity_log tidak mencatat siapa pelakunya. Meja Audit di
--  Virtual Office butuh pelaku untuk perubahan harga, HPP, dan cetak resi.
--  sumber: layar (orang lewat aplikasi), penjadwal (proses otomatis),
--  virtual-office (tindakan yang sudah di-ACC Prima).
--  detail menyimpan nilai lama dan baru supaya perubahan bisa ditelusuri.
ALTER TABLE activity_log ADD COLUMN IF NOT EXISTS pelaku_id   BIGINT;
ALTER TABLE activity_log ADD COLUMN IF NOT EXISTS pelaku_nama TEXT;
ALTER TABLE activity_log ADD COLUMN IF NOT EXISTS sumber      TEXT;
ALTER TABLE activity_log ADD COLUMN IF NOT EXISTS detail      JSONB;
CREATE INDEX IF NOT EXISTS idx_activity_waktu ON activity_log (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_activity_kind  ON activity_log (kind, created_at DESC);
ALTER TABLE master_sku_hpp ADD COLUMN IF NOT EXISTS dicatat_oleh TEXT;

-- ═══════════════════════════════════════════════════════════════════
--  Ulasan produk (24 Nov 2026)
-- ═══════════════════════════════════════════════════════════════════
--  Sumber: v2.product.get_comment. Bentuk kolom mengikuti balasan yang
--  tertulis di dokumentasi Shopee; `mentah` menyimpan balasan penuh supaya
--  field baru tidak hilang diam-diam sebelum sempat ditampilkan.
--
--  buyer_username SENGAJA tidak disimpan (juga dibuang dari `mentah`).
--  Yang disimpan hanya pembeli_id — sidik yang sama dengan tabel orders —
--  jadi ulasan tetap bisa dikaitkan ke pelanggan tanpa menambah satu
--  tempat lagi yang harus dibersihkan oleh aturan privasi 90 hari.
--
--  comment_id TEXT, bukan BIGINT: dokumentasi menyebut tipenya string
--  sementara contohnya angka. Teks menampung keduanya.
CREATE TABLE IF NOT EXISTS ulasan (
  shop_id       BIGINT NOT NULL,
  comment_id    TEXT   NOT NULL,
  item_id       BIGINT,
  order_sn      TEXT,
  rating        SMALLINT,
  komentar      TEXT,
  pembeli_id    TEXT,
  model_ids     JSONB NOT NULL DEFAULT '[]'::jsonb,   -- model_id_list sebagai teks
  gambar        JSONB NOT NULL DEFAULT '[]'::jsonb,   -- media.image_url_list
  video         JSONB NOT NULL DEFAULT '[]'::jsonb,   -- media.video_url_list
  editable      TEXT,                                 -- EXPIRED / EDITABLE / HAVE_EDIT_ONCE
  tersembunyi   BOOLEAN,
  dibuat        TIMESTAMPTZ,
  balasan       TEXT,
  balasan_waktu TIMESTAMPTZ,
  balasan_tersembunyi BOOLEAN,
  mentah        JSONB,
  fetched_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (shop_id, comment_id)
);
CREATE INDEX IF NOT EXISTS idx_ulasan_waktu  ON ulasan (dibuat DESC);
CREATE INDEX IF NOT EXISTS idx_ulasan_item   ON ulasan (shop_id, item_id, dibuat DESC);
CREATE INDEX IF NOT EXISTS idx_ulasan_rating ON ulasan (rating, dibuat DESC);
CREATE INDEX IF NOT EXISTS idx_ulasan_order  ON ulasan (order_sn);

--  Satu baris per unit sapuan: item_id = 0 berarti sapuan seluruh toko,
--  selain itu sapuan satu produk.
--
--  terpotong = Shopee masih punya ulasan yang tidak dipulangkan (batas
--  500–1.000 per sapuan). Penanda ini yang memutuskan apakah produk toko
--  itu perlu disapu satu per satu, dan ditampilkan di halaman supaya
--  "sudah ditarik" tidak dibaca sebagai "sudah lengkap".
--
--  urutan = baru_dulu / lama_dulu, dideteksi dari data. Tidak tertulis di
--  dokumentasi Shopee, padahal menentukan apakah sapuan yang terpotong
--  kehilangan ulasan lama atau justru ulasan terbaru.
--  Siapa yang membalas dari NSC. Kosong berarti balasannya ditulis di
--  Seller Centre (atau sebelum fitur balas ada). ALTER, bukan kolom di
--  CREATE di atas, supaya database yang sudah telanjur punya tabel ulasan
--  ikut mendapat kolomnya.
ALTER TABLE ulasan ADD COLUMN IF NOT EXISTS balasan_oleh TEXT;

CREATE TABLE IF NOT EXISTS ulasan_sapuan (
  shop_id    BIGINT  NOT NULL REFERENCES shops(shop_id) ON DELETE CASCADE,
  item_id    BIGINT  NOT NULL DEFAULT 0,
  last_run   TIMESTAMPTZ,
  ketemu     INTEGER NOT NULL DEFAULT 0,
  halaman    INTEGER NOT NULL DEFAULT 0,
  terpotong  BOOLEAN NOT NULL DEFAULT false,
  urutan     TEXT,
  last_note  TEXT,
  galat      TEXT,
  PRIMARY KEY (shop_id, item_id)
);

-- ═══════════════════════════════════════════════════════════════════
--  Halaman Iklan (24 Nov 2026)
-- ═══════════════════════════════════════════════════════════════════
--  ad_spend selama ini hanya menyimpan biaya dan omzet. Halaman Iklan
--  butuh tayangan, klik, dan pesanan — semuanya sudah dikirim
--  get_all_cpc_ads_daily_performance, hanya tidak pernah disimpan.
--
--  Kolom baru SENGAJA boleh NULL. NULL berarti "hari ini ditarik sebelum
--  kode menyimpan rinciannya", bukan nol tayangan. Halaman memakainya untuk
--  bilang terus terang berapa hari yang rinciannya belum ada, alih-alih
--  menampilkan CTR 0% yang terlihat seperti fakta.
ALTER TABLE ad_spend ADD COLUMN IF NOT EXISTS impression BIGINT;
ALTER TABLE ad_spend ADD COLUMN IF NOT EXISTS clicks     BIGINT;
ALTER TABLE ad_spend ADD COLUMN IF NOT EXISTS pesanan    INTEGER;   -- broad_order
ALTER TABLE ad_spend ADD COLUMN IF NOT EXISTS terjual    INTEGER;   -- broad_item_sold

ALTER TABLE ad_spend_item ADD COLUMN IF NOT EXISTS pesanan INTEGER NOT NULL DEFAULT 0;

--  Performa iklan PER JAM, tingkat toko. Sumber:
--  get_all_cpc_ads_hourly_performance (satu tanggal per panggilan).
--  day + jam adalah jam dinding WIB seperti yang dikirim Shopee.
CREATE TABLE IF NOT EXISTS ad_spend_jam (
  shop_id    BIGINT   NOT NULL REFERENCES shops(shop_id) ON DELETE CASCADE,
  day        DATE     NOT NULL,
  jam        SMALLINT NOT NULL,
  expense    NUMERIC(14,2) NOT NULL DEFAULT 0,
  gmv        NUMERIC(14,2) NOT NULL DEFAULT 0,
  impression BIGINT   NOT NULL DEFAULT 0,
  clicks     BIGINT   NOT NULL DEFAULT 0,
  pesanan    INTEGER  NOT NULL DEFAULT 0,
  terjual    INTEGER  NOT NULL DEFAULT 0,
  fetched_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (shop_id, day, jam)
);

--  Daftar campaign. jenis memakai istilah Seller Centre, bukan istilah API:
--    individu = "Iklan Individual & Grup Iklan" (API menyebutnya manual)
--    otomatis = "Iklan Produk Otomatis"         (API: gms)
--  Campaign otomatis tidak punya endpoint pengaturan, jadi nama, status,
--  dan budgetnya kosong — yang ada hanya ID dan performanya.
CREATE TABLE IF NOT EXISTS ad_campaign (
  shop_id     BIGINT NOT NULL REFERENCES shops(shop_id) ON DELETE CASCADE,
  campaign_id BIGINT NOT NULL,
  jenis       TEXT   NOT NULL,
  nama        TEXT,
  status      TEXT,
  budget      NUMERIC(14,2),
  penempatan  TEXT,
  bidding     TEXT,
  item_id     BIGINT,
  mulai       TIMESTAMPTZ,
  selesai     TIMESTAMPTZ,
  mentah      JSONB,
  diperbarui  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (shop_id, campaign_id)
);

--  Performa harian per campaign. Untuk iklan individual angkanya sama
--  dengan ad_spend_item (satu campaign satu produk), tapi disimpan sendiri
--  karena beberapa campaign bisa mengiklankan produk yang sama dan di
--  ad_spend_item keduanya sudah melebur jadi satu baris.
CREATE TABLE IF NOT EXISTS ad_spend_campaign (
  shop_id     BIGINT NOT NULL REFERENCES shops(shop_id) ON DELETE CASCADE,
  day         DATE   NOT NULL,
  campaign_id BIGINT NOT NULL,
  expense     NUMERIC(14,2) NOT NULL DEFAULT 0,
  gmv         NUMERIC(14,2) NOT NULL DEFAULT 0,
  impression  BIGINT  NOT NULL DEFAULT 0,
  clicks      BIGINT  NOT NULL DEFAULT 0,
  pesanan     INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (shop_id, day, campaign_id)
);
CREATE INDEX IF NOT EXISTS ad_spend_campaign_hari ON ad_spend_campaign (shop_id, day);

--  Kapan (toko, hari) terakhir ditarik per jam. Dicatat terpisah dari
--  ad_spend_jam karena hari yang memang tanpa aktivitas iklan tidak
--  menghasilkan baris apa pun di sana — tanpa catatan ini hari sepi akan
--  ditarik ulang selamanya.
CREATE TABLE IF NOT EXISTS ad_jam_tarik (
  shop_id  BIGINT NOT NULL REFERENCES shops(shop_id) ON DELETE CASCADE,
  day      DATE   NOT NULL,
  last_run TIMESTAMPTZ NOT NULL DEFAULT now(),
  jam      INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (shop_id, day)
);

-- ── Target GMV bulanan (Dashboard, 30 Nov 2026) ──
--  Satu baris per bulan (tanggal 1 WIB). Dipakai kotak "Laju Bulan Ini"
--  untuk menghitung berapa yang harus dikejar per hari.
CREATE TABLE IF NOT EXISTS target_gmv (
  bulan  DATE PRIMARY KEY,
  nilai  NUMERIC(16,2) NOT NULL CHECK (nilai > 0),
  oleh   TEXT,
  pada   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ── Tugas dari temuan (Insight, 30 Nov 2026) ──
--  "+ Jadikan tugas" pada temuan Insight membuat satu baris di sini.
--  `kunci` mencegah temuan yang sama dijadikan tugas dua kali selama
--  tugas itu masih terbuka.
CREATE TABLE IF NOT EXISTS tugas (
  id            BIGSERIAL PRIMARY KEY,
  judul         TEXT NOT NULL,
  isi           TEXT,
  sumber        TEXT NOT NULL DEFAULT 'insight',
  kunci         TEXT,
  dibuat_oleh   TEXT,
  dibuat_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  selesai_oleh  TEXT,
  selesai_at    TIMESTAMPTZ
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_tugas_kunci_terbuka ON tugas (kunci) WHERE selesai_at IS NULL;

-- ── Tutup Buku laporan bulanan (30 Nov 2026) ──
--  Saat buku ditutup, angka laporan disimpan sebagai potret beserta sidik
--  data mentahnya. Halaman lalu menampilkan potret itu dan memperingatkan
--  kalau data mentah berubah sesudahnya. Membuka kembali wajib beralasan
--  dan tercatat di tutup_buku_log.
CREATE TABLE IF NOT EXISTS tutup_buku (
  bulan        DATE PRIMARY KEY,
  potret       JSONB NOT NULL,
  sidik        TEXT NOT NULL,
  skor         INTEGER,
  ditutup_oleh TEXT,
  ditutup_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS tutup_buku_log (
  id      BIGSERIAL PRIMARY KEY,
  bulan   DATE NOT NULL,
  aksi    TEXT NOT NULL CHECK (aksi IN ('tutup','buka')),
  oleh    TEXT,
  alasan  TEXT,
  pada    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_tutup_buku_log ON tutup_buku_log (bulan, pada DESC);

-- ── Tugas Tim: PIC, tenggat, status, target (1 Des 2026) ──
--  SELURUH-FITUR.md bagian 5: cukup yang kecil di tabel tugas yang sudah ada.
ALTER TABLE tugas ADD COLUMN IF NOT EXISTS pic     TEXT;
ALTER TABLE tugas ADD COLUMN IF NOT EXISTS tenggat DATE;
ALTER TABLE tugas ADD COLUMN IF NOT EXISTS status  TEXT NOT NULL DEFAULT 'belum';
ALTER TABLE tugas ADD COLUMN IF NOT EXISTS target  TEXT;
CREATE INDEX IF NOT EXISTS idx_tugas_terbuka ON tugas (tenggat NULLS LAST) WHERE selesai_at IS NULL;

-- ── Pemasukan di luar marketplace (1 Des 2026) ──
--  Masuk ke Arus Kas dan Laporan Bulanan. Kategori dibatasi supaya bisa
--  dipetakan ke aktivitas arus kas (operasional / investasi / pendanaan).
CREATE TABLE IF NOT EXISTS pemasukan (
  id        BIGSERIAL PRIMARY KEY,
  tanggal   DATE NOT NULL,
  kategori  TEXT NOT NULL CHECK (kategori IN ('Penjualan offline','Pendapatan lain','Penjualan aset','Pinjaman / modal masuk')),
  nominal   NUMERIC(16,2) NOT NULL CHECK (nominal > 0),
  sumber    TEXT,
  catatan   TEXT,
  oleh      TEXT,
  dibuat_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_pemasukan_tanggal ON pemasukan (tanggal);

-- ═══════════════════════════════════════════════════════════════════
--  Chat pembeli (7 Des 2026)
-- ═══════════════════════════════════════════════════════════════════
--  Satu kotak masuk untuk semua marketplace. Kunci tiap tabel adalah
--  (platform, shop_id TEXT): shops.shop_id BIGINT dan tiktok_shops.shop_id
--  TEXT, jadi tabel chat sengaja tanpa foreign key dan join lewat view
--  toko_semua, satu-satunya tempat cast ditulis.
--  Dibuat hanya bila belum ada: membuat ulang tiap boot mengunci view ini
--  selagi halaman Chat membacanya. Kalau definisinya diubah, tulis
--  CREATE OR REPLACE VIEW terpisah dengan syarat kolom barunya belum ada.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_views WHERE schemaname = current_schema() AND viewname = 'toko_semua') THEN
    CREATE VIEW toko_semua AS
    SELECT 'shopee'::text AS platform, s.shop_id::text AS shop_id, s.shop_name AS nama, s.status
      FROM shops s WHERE COALESCE(s.platform, 'shopee') = 'shopee'
    UNION ALL
    SELECT 'tiktok'::text, t.shop_id, t.shop_name, COALESCE(t.status, 'active')
      FROM tiktok_shops t;
  END IF;
END $$;

--  Username pembeli DISIMPAN tanpa batas waktu (keputusan Prima, sama dengan
--  pesanan; HAPUS_USERNAME_90H tetap mati). pembeli_id = sidikPembeli() dari
--  lib/pembeli.js, untuk menautkan ke riwayat pesanan.
--
--  menunggu_sejak = pesan pembeli tertua yang belum disusul balasan MANUSIA
--  dari toko. Balasan otomatis Shopee (auto_reply, chatbot) tidak dihitung
--  sebagai balasan. NULL = tidak sedang menunggu. Dihitung dari chat_pesan,
--  jadi hanya terisi untuk percakapan yang pesannya sudah dimuat.
CREATE TABLE IF NOT EXISTS chat_percakapan (
  platform          TEXT NOT NULL,
  shop_id           TEXT NOT NULL,
  conversation_id   TEXT NOT NULL,
  pembeli_user_id   TEXT,
  pembeli_username  TEXT,
  pembeli_avatar    TEXT,
  pembeli_id        TEXT,
  belum_dibaca      INTEGER NOT NULL DEFAULT 0,
  disematkan        BOOLEAN NOT NULL DEFAULT false,
  dibisukan         BOOLEAN NOT NULL DEFAULT false,
  terakhir_id       TEXT,
  terakhir_jenis    TEXT,
  terakhir_teks     TEXT,
  terakhir_dari_pembeli BOOLEAN,
  terakhir_waktu    TIMESTAMPTZ,
  terakhir_dibaca_id TEXT,
  menunggu_sejak    TIMESTAMPTZ,
  pesan_dimuat_id   TEXT,          -- terakhir_id saat pesan terakhir kali dimuat
  pesan_tertua_habis BOOLEAN NOT NULL DEFAULT false,
  diperbarui        TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (platform, shop_id, conversation_id)
);
CREATE INDEX IF NOT EXISTS idx_chat_perc_toko    ON chat_percakapan (platform, shop_id);
CREATE INDEX IF NOT EXISTS idx_chat_perc_waktu   ON chat_percakapan (terakhir_waktu DESC);
CREATE INDEX IF NOT EXISTS idx_chat_perc_tunggu  ON chat_percakapan (menunggu_sejak) WHERE menunggu_sejak IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_chat_perc_pembeli ON chat_percakapan (pembeli_id);

--  Isi pesan (teks, isi, media) dikosongkan setelah 90 hari oleh
--  bersihkanChat(); metadata tetap untuk hitungan waktu balas. Tidak ada
--  kolom `mentah`: bentuknya sudah terbukti, dan `isi` hanya menyimpan
--  content pesan untuk jenis yang belum punya kolom sendiri.
CREATE TABLE IF NOT EXISTS chat_pesan (
  platform        TEXT NOT NULL,
  shop_id         TEXT NOT NULL,
  conversation_id TEXT NOT NULL,
  message_id      TEXT NOT NULL,
  dari_pembeli    BOOLEAN NOT NULL,
  jenis           TEXT,
  status          TEXT,            -- user_chat / normal / auto_reply / offwork_autoreply / ...
  sumber          TEXT,            -- android / new_webchat / server / crm / openapi / chatbot / ...
  teks            TEXT,
  media           JSONB,           -- { url, thumb, lebar, tinggi, video, durasi }
  isi             JSONB,
  order_sn        TEXT,
  item_id         TEXT,
  dibuat          TIMESTAMPTZ NOT NULL,
  dikirim_oleh    TEXT,            -- pengguna NSC, hanya untuk balasan dari halaman Chat
  isi_dibersihkan TIMESTAMPTZ,
  PRIMARY KEY (platform, shop_id, message_id)
);
CREATE INDEX IF NOT EXISTS idx_chat_pesan_toko  ON chat_pesan (platform, shop_id);
CREATE INDEX IF NOT EXISTS idx_chat_pesan_perc  ON chat_pesan (platform, shop_id, conversation_id, dibuat DESC);
CREATE INDEX IF NOT EXISTS idx_chat_pesan_waktu ON chat_pesan (dibuat);
CREATE INDEX IF NOT EXISTS idx_chat_pesan_order ON chat_pesan (order_sn) WHERE order_sn IS NOT NULL;

--  Satu baris per tekan tombol Kirim. `kunci` dibuat browser; indeks unik
--  menolak kiriman kedua dengan kunci yang sama SEBELUM Shopee dipanggil.
--    proses      : kunci tercatat, Shopee sedang dipanggil
--    terkirim    : Shopee membalas sukses
--    gagal       : Shopee membalas error; CS boleh kirim ulang dengan kunci baru
--    belum_pasti : timeout / tanpa jawaban; TIDAK dikirim ulang otomatis,
--                  dicocokkan dengan get_message saat percakapan dimuat lagi
CREATE TABLE IF NOT EXISTS chat_kirim (
  kunci           TEXT PRIMARY KEY,
  platform        TEXT NOT NULL,
  shop_id         TEXT NOT NULL,
  conversation_id TEXT NOT NULL,
  jenis           TEXT NOT NULL,
  teks            TEXT,
  gambar_url      TEXT,
  status          TEXT NOT NULL CHECK (status IN ('proses','terkirim','gagal','belum_pasti')),
  message_id      TEXT,
  galat           TEXT,
  respons         JSONB,
  oleh            TEXT,
  dibuat          TIMESTAMPTZ NOT NULL DEFAULT now(),
  selesai         TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_chat_kirim_toko ON chat_kirim (platform, shop_id);
CREATE INDEX IF NOT EXISTS idx_chat_kirim_perc ON chat_kirim (platform, shop_id, conversation_id, dibuat DESC);
CREATE INDEX IF NOT EXISTS idx_chat_kirim_status ON chat_kirim (status) WHERE status IN ('proses','belum_pasti');

--  Posisi sinkron daftar percakapan per toko.
CREATE TABLE IF NOT EXISTS chat_sinkron (
  platform     TEXT NOT NULL,
  shop_id      TEXT NOT NULL,
  last_run     TIMESTAMPTZ,
  belum_dibaca INTEGER,
  galat        TEXT,
  PRIMARY KEY (platform, shop_id)
);
-- Kapan webchat_push terakhir memicu tarikan untuk toko ini.
ALTER TABLE chat_sinkron ADD COLUMN IF NOT EXISTS push_terakhir TIMESTAMPTZ;

-- Template balasan chat. shop_id NULL = berlaku di semua toko. Template hanya
-- mengisi kotak balas; pesan tetap terkirim saat CS menekan Kirim.
CREATE TABLE IF NOT EXISTS chat_template (
  id          BIGSERIAL PRIMARY KEY,
  platform    TEXT NOT NULL DEFAULT 'shopee',
  shop_id     TEXT,
  judul       TEXT NOT NULL,
  isi         TEXT NOT NULL,
  dibuat_oleh TEXT,
  diubah_oleh TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_chat_template_judul ON chat_template (platform, COALESCE(shop_id, ''), lower(judul));
CREATE INDEX IF NOT EXISTS idx_chat_template_toko ON chat_template (platform, shop_id);

-- Kartu produk dan kartu pesanan yang dikirim dari halaman Chat.
ALTER TABLE chat_kirim ADD COLUMN IF NOT EXISTS item_id TEXT;
ALTER TABLE chat_kirim ADD COLUMN IF NOT EXISTS order_sn TEXT;

-- Pesan yang dikutip pembeli (quoted_msg.message_id dari get_message).
ALTER TABLE chat_pesan ADD COLUMN IF NOT EXISTS kutip_id TEXT;

-- Label percakapan buatan tim (seperti daftar di aplikasi chat), berlaku untuk semua toko.
CREATE TABLE IF NOT EXISTS chat_label (
  id        BIGSERIAL PRIMARY KEY,
  platform  TEXT NOT NULL,
  nama      TEXT NOT NULL,
  warna     TEXT NOT NULL,
  dibuat    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_chat_label_nama ON chat_label (platform, lower(nama));
CREATE TABLE IF NOT EXISTS chat_label_percakapan (
  platform        TEXT NOT NULL,
  shop_id         TEXT NOT NULL,
  conversation_id TEXT NOT NULL,
  label_id        BIGINT NOT NULL REFERENCES chat_label(id) ON DELETE CASCADE,
  oleh            TEXT,
  dibuat          TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (platform, shop_id, conversation_id, label_id)
);
CREATE INDEX IF NOT EXISTS idx_chat_label_pc_label ON chat_label_percakapan (label_id);

-- ── Sinkron hemat (Des 2026) ──
-- Sidik isi pesanan dari Shopee pada sinkron terakhir. Kalau sidik balasan
-- baru sama persis, baris pesanan dan order_items TIDAK ditulis ulang.
-- Sebelumnya tiap putaran 5 menit menulis ulang SEMUA pesanan yang berubah
-- dalam 3 hari terakhir (upsert + hapus/isi ulang order_items), siang-malam,
-- walau tidak ada satu pun yang berubah — sekitar 90 GB/minggu trafik ke DB.
ALTER TABLE orders ADD COLUMN IF NOT EXISTS sinkron_sidik TEXT;
-- Dipakai tautkanOtomatis versi ringan (hanya pesanan yang baru berubah).
CREATE INDEX IF NOT EXISTS idx_orders_updated ON orders (updated_at DESC);

-- ── Notifikasi chat (Web Push) ──
-- Kunci VAPID dibuat otomatis sekali; VAPID_PUBLIC_KEY/VAPID_PRIVATE_KEY di env menimpanya.
CREATE TABLE IF NOT EXISTS push_vapid (
  id      SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  publik  TEXT NOT NULL,
  privat  TEXT NOT NULL,
  dibuat  TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- Satu baris per browser/perangkat. Endpoint yang ditolak layanan push (404/410) dihapus.
CREATE TABLE IF NOT EXISTS push_langganan (
  endpoint       TEXT PRIMARY KEY,
  p256dh         TEXT NOT NULL,
  auth           TEXT NOT NULL,
  pengguna_id    BIGINT NOT NULL,
  nama           TEXT,
  perangkat      TEXT,
  dibuat         TIMESTAMPTZ NOT NULL DEFAULT now(),
  terakhir_kirim TIMESTAMPTZ,
  gagal          INT NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_push_langganan_pengguna ON push_langganan (pengguna_id);

-- ══════════════════════════════════════════════════════════════════════
--  TIKTOK ADS — Marketing API, biaya GMV Max otomatis (16 Des 2026)
--
--  Aplikasi TikTok API for Business TERPISAH dari TikTok Shop: tokennya
--  tidak disimpan di tiktok_shops maupun shops. Token Marketing API
--  berjangka panjang (tidak kedaluwarsa kecuali dicabut). RAHASIA: kolom
--  access_token tidak boleh dibaca ke log atau ke layar. Integrasi ini
--  HANYA BACA (lihat JALUR_IZIN di lib/tiktok-ads-murni.js).
CREATE TABLE IF NOT EXISTS tiktok_ads_auth (
  id              BIGSERIAL PRIMARY KEY,
  access_token    TEXT NOT NULL,
  scope           JSONB,
  advertiser_ids  JSONB,
  terhubung_oleh  TEXT,
  terhubung_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  aktif           BOOLEAN NOT NULL DEFAULT true,
  galat_terakhir  TEXT,
  diubah_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Akun iklan yang diizinkan; auth_id = token terbaru yang bisa mengaksesnya.
CREATE TABLE IF NOT EXISTS tiktok_ads_advertisers (
  advertiser_id   TEXT PRIMARY KEY,
  advertiser_name TEXT,
  auth_id         BIGINT REFERENCES tiktok_ads_auth(id) ON DELETE SET NULL,
  mata_uang       TEXT,
  zona_waktu      TEXT,
  aktif           BOOLEAN NOT NULL DEFAULT true,
  diubah_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Toko GMV Max per akun iklan (dari /gmv_max/store/list/) dan pemetaannya
-- ke toko NSC (tiktok_shops.shop_id). Hanya baris ber-shop_id yang disinkron.
CREATE TABLE IF NOT EXISTS tiktok_ads_peta (
  advertiser_id   TEXT NOT NULL,
  store_id        TEXT NOT NULL,
  store_name      TEXT,
  gmv_max_tersedia BOOLEAN,
  shop_id         TEXT,
  dipetakan_at    TIMESTAMPTZ,
  diubah_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (advertiser_id, store_id)
);

-- Angka harian mentah per akun iklan + toko GMV Max (hari = tanggal laporan TikTok).
CREATE TABLE IF NOT EXISTS tiktok_ads_harian (
  advertiser_id   TEXT NOT NULL,
  store_id        TEXT NOT NULL,
  day             DATE NOT NULL,
  cost            NUMERIC(18,2) NOT NULL DEFAULT 0,
  net_cost        NUMERIC(18,2),
  gross_revenue   NUMERIC(18,2),
  orders          INTEGER,
  roi             NUMERIC(12,4),
  ditarik_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (advertiser_id, store_id, day)
);

-- tiktok_ad_spend kini punya dua sumber. Satu baris per toko per hari tetap
-- dipertahankan (semua laporan membaca kolom biaya):
--   sumber='api'    → biaya = angka API; input manual hari itu (kalau ada)
--                     disimpan di biaya_manual dan TIDAK hilang.
--   sumber='manual' → biaya = biaya_manual = angka yang diketik.
ALTER TABLE tiktok_ad_spend ADD COLUMN IF NOT EXISTS sumber TEXT NOT NULL DEFAULT 'manual';
ALTER TABLE tiktok_ad_spend ADD COLUMN IF NOT EXISTS biaya_manual NUMERIC(18,2);
ALTER TABLE tiktok_ad_spend ADD COLUMN IF NOT EXISTS api_ditarik_at TIMESTAMPTZ;
UPDATE tiktok_ad_spend SET biaya_manual = biaya WHERE sumber = 'manual' AND biaya_manual IS NULL;

-- ── Chat pembeli TikTok Shop (Des 2026) ──
-- Memakai tabel chat yang sama dengan platform = 'tiktok' (lihat lib/tiktok-chat.js).
-- bisa_kirim = can_send_message dari Get Conversations (NULL untuk Shopee).
-- pesan_token_lama = next_page_token Get Conversation Messages untuk "Muat pesan lebih lama";
-- TikTok berhalaman lewat token, bukan offset message_id seperti Shopee.
ALTER TABLE chat_percakapan ADD COLUMN IF NOT EXISTS bisa_kirim BOOLEAN;
ALTER TABLE chat_percakapan ADD COLUMN IF NOT EXISTS pesan_token_lama TEXT;
-- Webhook TikTok dikirim ulang bila tak dijawab; tts_notification_id mencegah diproses dua kali.
-- Hanya ID dan waktu, tanpa isi pesan; dibuang setelah 7 hari oleh bersihkanChat().
CREATE TABLE IF NOT EXISTS tiktok_webhook_terima (
  notification_id TEXT PRIMARY KEY,
  tipe            INTEGER,
  shop_id         TEXT,
  diterima        TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_tiktok_webhook_waktu ON tiktok_webhook_terima (diterima);

-- Riwayat perjalanan paket TikTok (Get Order Tracking), dimuat saat Rincian dibuka di Chat.
ALTER TABLE tiktok_orders ADD COLUMN IF NOT EXISTS tracking_info JSONB;
ALTER TABLE tiktok_orders ADD COLUMN IF NOT EXISTS tracking_at   TIMESTAMPTZ;

-- ── Status pesanan yang tertinggal di TO_RETURN (Des 2026) ──
-- Pembatalan retur tidak menggeser update_time pesanan, jadi sinkron rutin
-- tidak menangkap pesanan yang kembali COMPLETED. lib/retur.js
-- selarasStatusRetur menarik ulang detailnya; kolom ini mencatat kapan
-- terakhir dicek supaya tidak ditarik tiap putaran.
ALTER TABLE orders ADD COLUMN IF NOT EXISTS retur_cek_at TIMESTAMPTZ;
