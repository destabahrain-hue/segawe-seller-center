# v2.sellerchat.upload_image

Sumber: open.shopee.com/documents/v2/v2.sellerchat.upload_image (diambil 2026-12-06)

- Method: POST
- Path: `/api/v2/sellerchat/upload_image`
- Izin app: Seller In House System, Customer Service
- rate_limit di dokumentasi: [0, 0, 0]

## Deskripsi
When you need to send an image type message, please request this API first to upload the image file to get image url. Then proceed to request the send message API with the image url.

## Parameter request
- `file` (file, wajib) — can only support "jpg","jpeg","png","gif".The maximum limit is 10M

## Parameter response
- `error` (string) — Indicate error type if hit error. Empty if no error happened.
- `message` (string) — Indicate error details if hit error. Empty if no error happened.
- `request_id` (string) — The identifier for an API request for error tracking.
- `response` (object) — result content
  - `url` (string) — the full image URL [contoh: https://cf.shopee.com.my/file/633bfa78283de791d5d6766d0226421c]
  - `thumbnail` (string) — the thumbnail image URL [contoh: https://cf.shopee.com.my/file/633bfa78283de791d5d6766d0226421c_tn_dynamic]
  - `file_server_id` (int) — Image file service id. [contoh: 0]
  - `thumb_height` (int) — The height of the thumbnail. [contoh: 220]
  - `thumb_width` (int) — The width of the thumbnail. [contoh: 220]
  - `url_hash` (string) — Image url id. [contoh: 633bfa78283de791d5d6766d0226421c]

## Contoh request
```
{
	"file": "path/to/file"
}
```
```
Unirest.setTimeouts(0, 0);
HttpResponse<String> response = Unirest.post("https://open.admin.uat.shopee.io/api/v2/sellerchat/upload_image?<query>")
.field("file", new File("/path/to/file"))  //replace the sample path with your file path
.asString();
```
```
<?php

$curl = curl_init();

curl_setopt_array($curl, array(
  CURLOPT_URL => 'https://open.admin.uat.shopee.io/api/v2/sellerchat/upload_image?<query>',
  CURLOPT_RETURNTRANSFER => true,
  CURLOPT_ENCODING => '',
  CURLOPT_MAXREDIRS => 10,
  CURLOPT_TIMEOUT => 0,
  CURLOPT_FOLLOWLOCATION => true,
  CURLOPT_HTTP_VERSION => CURL_HTTP_VERSION_1_1,
  CURLOPT_CUSTOMREQUEST => 'POST',
  CURLOPT_POSTFIELDS => array('file'=> new CURLFILE('/path/to/file') /* Replace with actual file path */),
  CURLOPT_HTTPHEADER => array(
    'Content-Type: application/json'
  ),
));

$response = curl_exec($curl);

curl_close($curl);
echo $response;

```
```
curl --location --request POST 'https://open.admin.uat.shopee.io/api/v2/sellerchat/upload_image?<query>' \
--form 'file=@"/path/to/file"'  #replace the sample path with your file path
```
```
import requests

url = "https://open.admin.uat.shopee.io/api/v2/sellerchat/upload_image?<query>"

payload={}
files=[
  ('file',('file',open('/path/to/file','rb'),'application/octet-stream')) # Replace with actual file path
]
headers = {

}
response = requests.request("POST",url,headers=headers, data=payload, files=files, allow_redirects=False)

print(response.text)

```

## Contoh response
```json
{
    "error": "",
    "message": "",
    "request_id": "9ebdca61cadb02bc00b293ec45048a20",
    "response": {
        "file_server_id": 0,
        "thumb_height": 220,
        "thumb_width": 330,
        "thumbnail": "https://cf.shopee.com.my/file/633bfa78283de791d5d6766d0226421c_tn_dynamic",
        "url": "https://cf.shopee.com.my/file/633bfa78283de791d5d6766d0226421c",
        "url_hash": "633bfa78283de791d5d6766d0226421c"
    }
}
```

## Error
- `error_network` — Inner http call failed
- `error_data` — parse data failed
- `error_data` — data not exist
- `error_param` — parameter invalid
- `internal_server_error` — Server error from system. Please retry later.
- `error_param` — The information you queried is not found.
- `error_param` — Wrong parameters, detail: {msg}.
- `error_server` — Something wrong. Please try later.
- `error_shop` — shopid is invalid
- `error_param` — request not from gateway
- `not_open_market` — Market is not open.
- `param_error` — Error or loss in request parameter.
- `system_busy` — System is busy now. Please decrease the QPS then retry later.
- `user_is_unauthorized` — Missing authorization information.

## Update log
- 2022-11-03: update
- 2021-09-09: update the description
- 2021-03-12: New API


---

