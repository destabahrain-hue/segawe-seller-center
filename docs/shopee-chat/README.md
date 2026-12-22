# Dokumentasi Shopee Chat untuk NSC

Diambil dari open.shopee.com pada 2026-12-06 (API dokumentasi resmi, bukan disalin tangan).
Pecah file ini per bagian `# ...` ke docs/shopee-chat/<nama>.md.

Catatan:
- Halaman dokumentasi tidak mencantumkan batas laju per endpoint (field rate_limit kosong atau [0, 0, 0]). Tanda kena batas adalah error `system_busy` ("decrease the QPS").
- Query string di contoh request diganti `?<query>`; parameter umum (partner_id, timestamp, access_token, shop_id, sign) sama seperti endpoint lain.

Isi: get_conversation_list, get_one_conversation, get_message, get_unread_conversation_count, send_message, upload_image, upload_video, get_video_upload_result, read_conversation, unread_conversation, webchat_push, push.set_app_push_config, push.get_app_push_config, push.get_lost_push_message, push.confirm_consumed_lost_push_message

---

