# v2.sellerchat.get_video_upload_result

`GET /api/v2/sellerchat/get_video_upload_result` (auth toko). Status pemrosesan video yang diunggah.
Disalin dari screenshot dokumen Shopee Open Platform (Desember 2026). Izin: Seller In House System, Customer Service. API baru 2024-12-16.

## Parameter request
- `vid` (string, wajib) — the vid return in v2.sellerchat.upload_video API

## Response
- `response` (object)
  - `status` (string) — "reported" (masih diproses), "successful", "failed"
  - `size` (int32)
  - `height` (int32)
  - `width` (int32)
  - `thumbnail` (string)
  - `video` (string)
  - `duration` (int32) — millisecond
- `error` (string), `message` (string)

## Dipakai di send_message (message_type "video")
`vid` ← upload_video, `video_url` ← video, `thumb_url` ← thumbnail, `thumb_width` ← width,
`thumb_height` ← height, `duration_seconds` ← duration / 1000.

## Error bisnis
Sama dengan upload_video: error_data, error_param, error_server, error_shop.
