// ══════════════════════════════════════════════════════════════════
//  SATU-SATUNYA tempat path & parameter Shopee ditulis.
//  Kalau ada endpoint yang salah, cukup perbaiki di file ini —
//  tidak perlu menyentuh file lain.
//
//  Status:
//    TERKONFIRMASI = sudah terbukti jalan di proyek Ad Storm
//    PERIKSA       = tebakan wajar, WAJIB dicek di API Test Tool
//                    (Open Platform Console → API Test Tool →
//                     pilih Partner ID 1239240 → View API Details)
// ══════════════════════════════════════════════════════════════════

export const EP = {
  // ── Otorisasi ─────────────────────────────────────────────
  authPartner:  { path: '/api/v2/shop/auth_partner',    method: 'GET',  auth: 'public', status: 'TERKONFIRMASI' },
  tokenGet:     { path: '/api/v2/auth/token/get',        method: 'POST', auth: 'public', status: 'TERKONFIRMASI' },
  tokenRefresh: { path: '/api/v2/auth/access_token/get', method: 'POST', auth: 'public', status: 'TERKONFIRMASI' },
  // ── Tanggapi permintaan batal dari pembeli ──
  // TIDAK BISA DIBATALKAN. Menyetujui = pesanan asli pembeli benar-benar batal.
  tanggapiBatal: { path: '/api/v2/order/handle_buyer_cancellation', method: 'POST', auth: 'shop', status: 'ADA-BELUM-DIUJI' },

  cancelAuth:   { path: '/api/v2/shop/cancel_auth_partner', method: 'GET', auth: 'public', status: 'PERIKSA' },

  // ── Toko ──────────────────────────────────────────────────
  shopInfo:     { path: '/api/v2/shop/get_shop_info',    method: 'GET',  auth: 'shop',   status: 'TERKONFIRMASI' },

  // ── Pesanan ───────────────────────────────────────────────
  orderList:    { path: '/api/v2/order/get_order_list',   method: 'GET',  auth: 'shop',  status: 'PERIKSA' },
  orderDetail:  { path: '/api/v2/order/get_order_detail', method: 'GET',  auth: 'shop',  status: 'PERIKSA' },

  // ── Dana diterima ─────────────────────────────────────────
  escrowDetail: { path: '/api/v2/payment/get_escrow_detail', method: 'GET', auth: 'shop', status: 'PERIKSA' },
  // Satu-satunya sumber TANGGAL PENCAIRAN. get_escrow_detail tidak mengirim
  // field waktu sama sekali untuk akun ini — sudah dibuktikan lewat
  // /api/diagnosa-escrow, penelusur stempel waktunya pulang dengan tangan
  // kosong. Endpoint ini justru mencari BERDASARKAN rentang pencairan.
  // Parameter: release_time_from, release_time_to, page_size, page_no.
  // Balasan: response.escrow_list[] { order_sn, payout_amount,
  // escrow_release_time } + response.more untuk halaman berikutnya.
  escrowList:   { path: '/api/v2/payment/get_escrow_list',   method: 'GET', auth: 'shop', status: 'TERKONFIRMASI' },
  // Saldo Penjual (Alokasi Uang). TERBUKTI jalan lewat /api/diagnosa-dompet;
  // saringan waktunya create_time_from/to (transaction_time_* diabaikan),
  // rentang maks ±14 hari.
  dompetTransaksi: { path: '/api/v2/payment/get_wallet_transaction_list', method: 'GET', auth: 'shop', status: 'TERKONFIRMASI' },

  // ── Produk ────────────────────────────────────────────────
  itemList:     { path: '/api/v2/product/get_item_list',      method: 'GET',  auth: 'shop', status: 'PERIKSA' },
  itemBaseInfo: { path: '/api/v2/product/get_item_base_info', method: 'GET',  auth: 'shop', status: 'PERIKSA' },
  modelList:    { path: '/api/v2/product/get_model_list',     method: 'GET',  auth: 'shop', status: 'PERIKSA' },
  // update_price mengubah original_price; update_stock mengubah seller_stock.
  // Parameter dicek di dokumentasi resmi (15 Des 2026), belum pernah dipanggil.
  updatePrice:  { path: '/api/v2/product/update_price',       method: 'POST', auth: 'shop', status: 'DOK-DICEK' },
  // Dicek di dokumen resmi 15 Des 2026: get_item_limit (category_id opsional) dan update_item (cukup item_id + item_name).
  itemLimit:    { path: '/api/v2/product/get_item_limit',     method: 'GET',  auth: 'shop', status: 'DOK-DICEK' },
  updateItem:   { path: '/api/v2/product/update_item',        method: 'POST', auth: 'shop', status: 'DOK-DICEK' },
  updateStock:  { path: '/api/v2/product/update_stock',       method: 'POST', auth: 'shop', status: 'DOK-DICEK' },

  // ── Salin listing antar toko (semuanya TERKONFIRMASI ADA di app 1239240) ──
  addItem:      { path: '/api/v2/product/add_item',            method: 'POST', auth: 'shop', status: 'ADA-BELUM-DIUJI' },
  initTier:     { path: '/api/v2/product/init_tier_variation', method: 'POST', auth: 'shop', status: 'ADA-BELUM-DIUJI' },
  uploadImage:  { path: '/api/v2/media_space/upload_image',    method: 'POST', auth: 'public', status: 'ADA-BELUM-DIUJI', multipart: true },
  channelList:  { path: '/api/v2/logistics/get_channel_list',  method: 'GET',  auth: 'shop', status: 'ADA-BELUM-DIUJI' },

  // ── Pelacakan paket — hanya MEMBACA, tidak mengubah apa pun di Shopee ──
  trackingNumber: { path: '/api/v2/logistics/get_tracking_number', method: 'GET', auth: 'shop', status: 'ADA-BELUM-DIUJI' },
  trackingInfo:   { path: '/api/v2/logistics/get_tracking_info',   method: 'GET', auth: 'shop', status: 'ADA-BELUM-DIUJI' },

  // ── Cetak resi. Membuat dokumen TIDAK mengirim pesanan — ia hanya
  //    menyiapkan label untuk pesanan yang pengirimannya sudah diatur. ──
  docParam:    { path: '/api/v2/logistics/get_shipping_document_parameter', method: 'POST', auth: 'shop', status: 'ADA-BELUM-DIUJI' },
  docBuat:     { path: '/api/v2/logistics/create_shipping_document',        method: 'POST', auth: 'shop', status: 'ADA-BELUM-DIUJI' },
  docHasil:    { path: '/api/v2/logistics/get_shipping_document_result',    method: 'POST', auth: 'shop', status: 'ADA-BELUM-DIUJI' },
  docUnduh:    { path: '/api/v2/logistics/download_shipping_document',      method: 'POST', auth: 'shop', status: 'ADA-BELUM-DIUJI' },

  // Varian "job" — jalur massal/asinkron. Kemungkinan inilah yang dipakai
  // alat lain untuk mencetak banyak label sekaligus.
  docJobBuat:  { path: '/api/v2/logistics/create_shipping_document_job',    method: 'POST', auth: 'shop', status: 'ADA-BELUM-DIUJI' },
  docJobCek:   { path: '/api/v2/logistics/get_shipping_document_job_status', method: 'POST', auth: 'shop', status: 'ADA-BELUM-DIUJI' },
  docJobUnduh: { path: '/api/v2/logistics/download_shipping_document_job',  method: 'POST', auth: 'shop', status: 'ADA-BELUM-DIUJI' },
  docKeLabel:  { path: '/api/v2/logistics/download_to_label',               method: 'POST', auth: 'shop', status: 'ADA-BELUM-DIUJI' },

  // ── Atur pengiriman. TIDAK BISA DIBATALKAN: begitu berhasil, pesanan
  //    resmi diatur pengirimannya di Shopee dan resinya terbit. ──
  kirimParam:  { path: '/api/v2/logistics/get_shipping_parameter', method: 'GET',  auth: 'shop', status: 'ADA-BELUM-DIUJI' },
  kirimAtur:   { path: '/api/v2/logistics/ship_order',             method: 'POST', auth: 'shop', status: 'ADA-BELUM-DIUJI' },
  alamatList:  { path: '/api/v2/logistics/get_address_list',       method: 'GET',  auth: 'shop', status: 'ADA-BELUM-DIUJI' },

  // ── Boost (naikkan produk) — TERKONFIRMASI ADA di app 1239240 ──
  boostItem:    { path: '/api/v2/product/boost_item',        method: 'POST', auth: 'shop', status: 'ADA-BELUM-DIUJI' },
  boostedList:  { path: '/api/v2/product/get_boosted_list',  method: 'GET',  auth: 'shop', status: 'ADA-BELUM-DIUJI' },

  // ── Iklan ─────────────────────────────────────────────────
  adsDaily:     { path: '/api/v2/ads/get_all_cpc_ads_daily_performance', method: 'GET', auth: 'shop', status: 'PERIKSA' },
  // Performa iklan PER JAM tingkat toko, satu tanggal per panggilan.
  // Disalin dari dokumentasi (24 Nov 2026): param performance_date (WAJIB,
  // DD-MM-YYYY) → response[] { hour, date, impression, clicks, ctr,
  // direct_order, broad_order, direct_conversions, broad_conversions,
  // direct_item_sold, broad_item_sold, direct_gmv, broad_gmv, expense,
  // cost_per_conversion, direct_roas, broad_roas }. Bentuknya sama dengan
  // versi harian ditambah kolom hour.
  adsHourly:    { path: '/api/v2/ads/get_all_cpc_ads_hourly_performance', method: 'GET', auth: 'shop', status: 'ADA-BELUM-DIUJI' },

  // ── Iklan per PRODUK (untuk biaya iklan per SKU) ──
  // Parameter & bentuk balasan disalin dari View API Details, bukan tebakan.
  //
  // adsCampaignList     : params ad_type (all/auto/manual), offset, limit
  //                       → response.campaign_list[] { ad_type, campaign_id }
  //                       + has_next_page. Cuma ID, TIDAK ada item_id.
  // adsCampaignSetting  : info_type_list WAJIB ANGKA '1,2,3,4' (bukan nama —
  //                       ini yang dulu bikin tabel Campaign strip semua di
  //                       Ad Storm). campaign_id_list maks 100 per panggilan.
  //                       Di sinilah item_id iklan produk berada.
  // adsCampaignDaily    : start_date, end_date (DD-MM-YYYY), campaign_id_list
  //                       (koma, maks 100) → campaign_list[].metrics_list[]
  //                       { date, expense, ... }. Per HARI, tapi tanpa item_id.
  // adsGmsItem          : POST. start_date & end_date wajib (maks rentang 3
  //                       bulan, paling awal 6 bulan lalu), campaign_id
  //                       opsional, offset, limit (maks 100).
  //                       → result_list[] { item_id, report { expense, ... } }
  //                       SATU-SATUNYA yang punya item_id + expense sebaris,
  //                       tapi TANPA kolom date (total sepanjang rentang).
  adsCampaignList:    { path: '/api/v2/ads/get_product_level_campaign_id_list',     method: 'GET',  auth: 'shop', status: 'ADA-BELUM-DIUJI' },
  adsCampaignSetting: { path: '/api/v2/ads/get_product_level_campaign_setting_info', method: 'GET',  auth: 'shop', status: 'ADA-BELUM-DIUJI' },
  adsCampaignDaily:   { path: '/api/v2/ads/get_product_campaign_daily_performance',  method: 'GET',  auth: 'shop', status: 'ADA-BELUM-DIUJI' },
  adsGmsItem:         { path: '/api/v2/ads/get_gms_item_performance',                method: 'POST', auth: 'shop', status: 'ADA-BELUM-DIUJI' },
  // get_gms_campaign_performance: satu-satunya kandidat untuk MENDAFTAR
  // campaign GMV Max. Balasannya (dari catatan Ad Storm) cuma campaign_id +
  // objek "report" berisi angka performa — tanpa nama, budget, atau status.
  // Yang belum pernah diuji: apakah dia mau dipanggil TANPA campaign_id, dan
  // kalau ya apakah mengembalikan LEBIH DARI SATU campaign.
  adsGmsCampaign:     { path: '/api/v2/ads/get_gms_campaign_performance',            method: 'POST', auth: 'shop', status: 'ADA-BELUM-DIUJI' },
  // Ubah Iklan Individual ("manual" di API). Dari dokumentasi (15 Des 2026):
  // reference_id (wajib, acak, sekali pakai), campaign_id, edit_action
  // start|pause|resume|stop|delete|change_budget|... ; budget untuk change_budget.
  adsEditManual:      { path: '/api/v2/ads/edit_manual_product_ads',                 method: 'POST', auth: 'shop', status: 'DOK-DICEK' },

  // ── Purna jual / retur ────────────────────────────────────
  // Parameter & bentuk balasan diambil dari View API Details, bukan tebakan.
  // get_return_list: page_no, page_size, create_time_from/to,
  // update_time_from/to, status, negotiation_status, seller_proof_status,
  // seller_compensation_status → response.more + response.return[]
  returList:    { path: '/api/v2/returns/get_return_list',   method: 'GET', auth: 'shop', status: 'ADA-BELUM-DIUJI' },
  returDetail:  { path: '/api/v2/returns/get_return_detail', method: 'GET', auth: 'shop', status: 'ADA-BELUM-DIUJI' },
  returJejak:   { path: '/api/v2/returns/get_reverse_tracking_info', method: 'GET', auth: 'shop', status: 'ADA-BELUM-DIUJI' },

  // ── Ulasan produk ─────────────────────────────────────────
  // Disalin dari halaman dokumentasi v2.product.get_comment (24 Nov 2026).
  // params: cursor (WAJIB; permintaan pertama string kosong — kirim lewat
  // kosongBoleh, kalau tidak lib/shopee.js membuangnya), page_size (WAJIB,
  // 1–100), item_id & comment_id opsional.
  // → response.item_comment_list[] { comment_id, comment, buyer_username,
  //   order_sn, item_id, rating_star, editable, hidden, create_time,
  //   model_id_list[], media { image_url_list[], video_url_list[] },
  //   comment_reply { reply, hidden, create_time } } + more + next_cursor.
  // Contoh JSON di dokumentasi menulis balasan sebagai `cmt_reply` —
  // lib/ulasan.js membaca kedua nama.
  // Shopee memotong hasil di 500–1.000 ulasan dan `more` tetap true.
  ulasanList:   { path: '/api/v2/product/get_comment', method: 'GET', auth: 'shop', status: 'ADA-BELUM-DIUJI' },
  // ── Balas ulasan. TAMPIL PUBLIK dan HANYA SEKALI per ulasan: balasan
  //    kedua ditolak product.duplicate_request, dan tidak ada endpoint
  //    untuk mengubah atau menghapusnya. ──
  // Disalin dari dokumentasi v2.product.reply_comment (24 Nov 2026).
  // body: { comment_list: [ { comment_id (int), comment (1–500 huruf) } ] },
  // 1–100 ulasan per panggilan.
  // → response.result_list[] { comment_id, fail_error, fail_message }
  //   + response.warning[]. Kegagalan per ulasan ada di fail_error, bukan
  //   di error tingkat atas — panggilannya sendiri tetap "berhasil".
  ulasanBalas:  { path: '/api/v2/product/reply_comment', method: 'POST', auth: 'shop', status: 'ADA-BELUM-DIUJI' },

  // ── Kesehatan Toko dan Voucher: BACA SAJA, hanya lewat rute diagnosa ──
  // Nama endpoint dilihat di API Test Tool (SELURUH-FITUR.md bagian 1); parameter dan
  // bentuk balasan belum diketahui. Metode GET mengikuti pola get_* v2; rute diagnosa
  // bisa memaksa POST lewat ?metode=POST kalau Shopee menolak.
  ahShopPerformance:  { path: '/api/v2/account_health/get_shop_performance',      method: 'GET', auth: 'shop', status: 'NAMA-DILIHAT' },
  ahMetricSource:     { path: '/api/v2/account_health/get_metric_source_detail',  method: 'GET', auth: 'shop', status: 'NAMA-DILIHAT' },
  ahPenaltyHistory:   { path: '/api/v2/account_health/get_penalty_point_history', method: 'GET', auth: 'shop', status: 'NAMA-DILIHAT' },
  ahPunishment:       { path: '/api/v2/account_health/get_punishment_history',    method: 'GET', auth: 'shop', status: 'NAMA-DILIHAT' },
  ahListingIssues:    { path: '/api/v2/account_health/get_listings_with_issues',  method: 'GET', auth: 'shop', status: 'NAMA-DILIHAT' },
  ahLateOrders:       { path: '/api/v2/account_health/get_late_orders',           method: 'GET', auth: 'shop', status: 'NAMA-DILIHAT' },
  // add_voucher, update_voucher, end_voucher, delete_voucher SENGAJA tidak ditulis: mengubah data.
  voucherList:        { path: '/api/v2/voucher/get_voucher_list',                 method: 'GET', auth: 'shop', status: 'NAMA-DILIHAT' },
  voucherGet:         { path: '/api/v2/voucher/get_voucher',                      method: 'GET', auth: 'shop', status: 'NAMA-DILIHAT' },

  // ── Chat pembeli (SellerChat) ─────────────────────────────
  // Dokumentasi lengkap di docs/shopee-chat/. Tidak ada batas laju per endpoint
  // yang tertulis; tandanya hanya error system_busy.
  //
  // Bukti /api/diagnosa-chat (7 Des 2026, G HUNTER): endpoint baca HANYA menerima
  // GET dengan query string. POST dibalas string polos "ERROR_SP_SERVICE_NOT_FOUND",
  // walau kepala dokumentasi menulis POST. Untuk endpoint tulis metodenya belum terbukti.
  //
  // conversation_id dan message_id berupa int64 di atas Number.MAX_SAFE_INTEGER
  // (contoh dokumentasi: 38732689394223980). Jangan pernah dijadikan Number;
  // kirim sebagai teks di query, atau lewat bodyMentah di lib/shopee.js.
  //
  // get_conversation_list: direction ('older'|'latest', wajib), type
  // ('all'|'pinned'|'unread', wajib), next_timestamp_nano, page_size (25, maks 60),
  // business_type → response.page_result { next_cursor { next_message_time_nano,
  // conversation_id }, more } + conversations[] { conversation_id, to_id, to_name,
  // to_avatar, shop_id, unread_count, pinned, mute, last_read_message_id,
  // latest_message_id, latest_message_type, latest_message_content,
  // latest_message_from_id, last_message_timestamp (nanodetik) }
  // Terbukti: to_name = username UTUH (tidak disensor), to_avatar kadang kosong.
  // Kursor next_message_time_nano maju tanpa tumpang tindih; type=unread menyaring.
  chatDaftar:     { path: '/api/v2/sellerchat/get_conversation_list',         method: 'GET',  auth: 'shop', status: 'TERKONFIRMASI' },
  // conversation_id (wajib) → bentuk sama dengan satu baris conversations[]
  chatSatu:       { path: '/api/v2/sellerchat/get_one_conversation',          method: 'GET',  auth: 'shop', status: 'BELUM-DIUJI' },
  // conversation_id (wajib), offset (message_id, hanya ke yang lebih lama),
  // page_size (25, maks 60), message_id_list, business_type
  // → response.messages[] { message_id, message_type, from_id, from_shop_id, to_id,
  //   to_shop_id, conversation_id, created_timestamp, status, source, content,
  //   source_content { order_sn, item_id }, quoted_msg } + page_result.next_offset
  // Terbukti: terbaru dulu; offset = next_offset benar mengambil yang lebih lama
  // tanpa tumpang tindih; halaman terakhir pulang dengan page_size < 25.
  // created_timestamp dalam DETIK (last_message_timestamp di daftar: nanodetik).
  // Pesan pembeli: status 'user_chat', from_shop_id = shop milik akun pembeli
  // (BUKAN toko kita). Pesan toko: from_shop_id = shop_id toko, status 'normal'
  // (manual, source new_webchat) atau 'auto_reply' (source server).
  // notification 'join' memuat nama agen Seller Centre ("dila telah bergabung").
  // source_content.order_sn mengaitkan pesan ke pesanan.
  chatPesan:      { path: '/api/v2/sellerchat/get_message',                   method: 'GET',  auth: 'shop', status: 'TERKONFIRMASI' },
  // → response.total_unread_count (jumlah PERCAKAPAN belum dibaca, bukan pesan)
  chatBelumBaca:  { path: '/api/v2/sellerchat/get_unread_conversation_count', method: 'GET',  auth: 'shop', status: 'TERKONFIRMASI' },
  // ── Tulis: MENGIRIM pesan sungguhan ke pembeli dan TIDAK BISA DITARIK. ──
  // body: to_id (wajib), message_type ('text'|'image'|...), content { text |
  // image_url | ... }, conversation_id, business_type, source_content { order_sn }
  // (wajib untuk pesan pertama). Tidak ada parameter idempoten di sisi Shopee.
  // → response { message_id, conversation_id, created_timestamp, content, ... }
  chatKirim:      { path: '/api/v2/sellerchat/send_message',                  method: 'POST', auth: 'shop', status: 'BELUM-DIUJI' },
  // multipart field `file`: jpg/jpeg/png/gif, maks 10 MB → response { url,
  // thumbnail, url_hash, thumb_width, thumb_height, file_server_id }
  chatUnggahGambar: { path: '/api/v2/sellerchat/upload_image',                method: 'POST', auth: 'shop', status: 'BELUM-DIUJI', multipart: true },
  // Mengubah status di Shopee. body: conversation_id, last_read_message_id (wajib)
  chatTandaiBaca: { path: '/api/v2/sellerchat/read_conversation',             method: 'POST', auth: 'shop', status: 'BELUM-DIUJI' },
  chatTandaiBelumBaca: { path: '/api/v2/sellerchat/unread_conversation',      method: 'POST', auth: 'shop', status: 'BELUM-DIUJI' },
  // Hanya nama; parameter belum dibaca dari dokumentasi. Belum dipakai di tahap ini.
  chatUnggahVideo:   { path: '/api/v2/sellerchat/upload_video',              method: 'POST', auth: 'shop', status: 'BELUM-DIUJI', multipart: true },
  chatHasilVideo:    { path: '/api/v2/sellerchat/get_video_upload_result',   method: 'GET',  auth: 'shop', status: 'BELUM-DIUJI' },
  chatBalasOtomatis: { path: '/api/v2/sellerchat/send_autoreply_message',    method: 'POST', auth: 'shop', status: 'BELUM-DIUJI' },
  chatSemat:         { path: '/api/v2/sellerchat/pin_conversation',          method: 'POST', auth: 'shop', status: 'BELUM-DIUJI' },
  chatLepasSemat:    { path: '/api/v2/sellerchat/unpin_conversation',        method: 'POST', auth: 'shop', status: 'BELUM-DIUJI' },
  chatBisukan:       { path: '/api/v2/sellerchat/mute_conversation',         method: 'POST', auth: 'shop', status: 'BELUM-DIUJI' },
  chatLepasBisu:     { path: '/api/v2/sellerchat/unmute_conversation',       method: 'POST', auth: 'shop', status: 'BELUM-DIUJI' },
  chatHapusPercakapan: { path: '/api/v2/sellerchat/delete_conversation',     method: 'POST', auth: 'shop', status: 'BELUM-DIUJI' },
  chatHapusPesan:    { path: '/api/v2/sellerchat/delete_message',            method: 'POST', auth: 'shop', status: 'BELUM-DIUJI' },
  chatCsat:          { path: '/api/v2/sellerchat/get_csat_msg_details',      method: 'GET',  auth: 'shop', status: 'BELUM-DIUJI' },
};

// Batas panggilan: jeda antar permintaan ke Shopee (milidetik).
// Shopee punya rate limit bertingkat; untuk operasi massal multi-toko
// jangan pernah kirim semua sekaligus.
export const JEDA_MS = 350;

// Berapa pesanan per panggilan get_order_detail.
export const ORDER_DETAIL_BATCH = 50;
