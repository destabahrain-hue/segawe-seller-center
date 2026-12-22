# v2.sellerchat.get_unread_conversation_count

Sumber: open.shopee.com/documents/v2/v2.sellerchat.get_unread_conversation_count (diambil 2026-12-06)

- Method: POST
- Path: `/api/v2/sellerchat/get_unread_conversation_count`
- Izin app: Seller In House System, Customer Service
- rate_limit di dokumentasi: [0, 0, 0]

## Deskripsi
To get the number of unread conversations from a shop (not unread messages)

## Parameter request
- `business_type` (int32, opsional) — If this parameter is not passed, the default value is 0 0 is for seller buyer chat 11 is for seller affiliate chat

## Parameter response
- `error` (string) — Indicate error type if hit error. Empty if no error happened.
- `message` (string) — error description
- `request_id` (string) — The identifier for an API request for error tracking.
- `response` (object) — result content
  - `total_unread_count` (int) — the unread count number for the request shop

## Contoh request
```
Unirest.setTimeouts(0, 0);
HttpResponse<String> response = Unirest.get("https://partner.shopeemobile.com/api/v2/sellerchat/get_unread_conversation_count?<query>")
.asString();
```
```
<?php

$curl = curl_init();

curl_setopt_array($curl, array(
  CURLOPT_URL => 'https://partner.shopeemobile.com/api/v2/sellerchat/get_unread_conversation_count?<query>',
  CURLOPT_RETURNTRANSFER => true,
  CURLOPT_ENCODING => '',
  CURLOPT_MAXREDIRS => 10,
  CURLOPT_TIMEOUT => 0,
  CURLOPT_FOLLOWLOCATION => true,
  CURLOPT_HTTP_VERSION => CURL_HTTP_VERSION_1_1,
  CURLOPT_CUSTOMREQUEST => 'GET',
  CURLOPT_HTTPHEADER => array(
    'Content-Type: application/json'
  ),
));

$response = curl_exec($curl);

curl_close($curl);
echo $response;

```
```
curl --location --request GET 'https://partner.shopeemobile.com/api/v2/sellerchat/get_unread_conversation_count?<query>' 
```
```
import requests

url = "https://partner.shopeemobile.com/api/v2/sellerchat/get_unread_conversation_count?<query>"

payload={}
headers = {

}
response = requests.request("GET",url,headers=headers, data=payload, allow_redirects=False)

print(response.text)

```

## Contoh response
```json
{
    "error": "",
    "message": "",
    "request_id": "7e2559b4-b9d8-4783-8bd4-3c49e1163ccd",
    "response": {
        "total_unread_count": 2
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
- 2024-10-30: Add business_type to differentiate seller buyer chat and seller affiliate chat
- 2021-03-12: New API


---

