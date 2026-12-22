# v2.sellerchat.upload_video

`POST /api/v2/sellerchat/upload_video` (auth toko, multipart). Unggah berkas video untuk pesan chat.
Disalin dari screenshot dokumen Shopee Open Platform (Desember 2026).

## Parameter request
- `file` (file, wajib) — The video file. No more than 30M. Max 180s and min 1s for sending video message.

## Response
- `error` (string) — Indicate error type if hit error. Empty if no error happened.
- `message` (string) — Indicate error details if hit error. Empty if no error happened.
- `request_id` (string)
- `response` (object)
  - `vid` (string) — The unique ID for a uploaded video

## Error bisnis
- `error_data` — parse data failed / data not exist
- `error_param` — parameter invalid / The information you queried is not found. / Wrong parameters, detail: {msg}. / request not from gateway
- `error_server` — Something wrong. Please try later.
- `error_shop` — shopid is invalid
