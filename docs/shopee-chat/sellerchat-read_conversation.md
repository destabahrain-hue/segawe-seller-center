# v2.sellerchat.read_conversation

Sumber: open.shopee.com/documents/v2/v2.sellerchat.read_conversation (diambil 2026-12-06)

- Method: POST
- Path: `/api/v2/sellerchat/read_conversation`
- Izin app: Seller In House System, Customer Service
- rate_limit di dokumentasi: [0, 0, 0]

## Deskripsi
To send read request for a specific conversation

## Parameter request
- `conversation_id` (int, wajib) — Unique ID of the conversation. You can get from the get_conversation_list api.
- `last_read_message_id` (string, wajib) — Unique ID of the message, you can get the message_id from "v2.sellerchat.get_message" API. If you upload this field, the message_id you pass will be last_read_message_id.
- `business_type` (int32, opsional) — If this parameter is not passed, the default value is 0 0 is for seller buyer chat 11 is for seller affiliate chat

## Parameter response
- `error` (string) — Indicate error type if hit error. Empty if no error happened.
- `message` (string) — Indicate error details if hit error. Empty if no error happened.
- `request_id` (string) — The identifier for an API request for error tracking.
- `response` (object) — result content

## Contoh request
```
{
	"conversation_id": 0,
	"last_read_message_id": "-"
}
```
```
Unirest.setTimeouts(0, 0);
HttpResponse<String> response = Unirest.post("https://partner.shopeemobile.com/api/v2/sellerchat/read_conversation?<query>")
.header("Content-Type","application/json")
.body("{
   \"conversation_id\": 0,
   \"last_read_message_id\": \"-\"
}")
.asString();
```
```
<?php

$curl = curl_init();

curl_setopt_array($curl, array(
  CURLOPT_URL => 'https://partner.shopeemobile.com/api/v2/sellerchat/read_conversation?<query>',
  CURLOPT_RETURNTRANSFER => true,
  CURLOPT_ENCODING => '',
  CURLOPT_MAXREDIRS => 10,
  CURLOPT_TIMEOUT => 0,
  CURLOPT_FOLLOWLOCATION => true,
  CURLOPT_HTTP_VERSION => CURL_HTTP_VERSION_1_1,
  CURLOPT_CUSTOMREQUEST => 'POST',
  CURLOPT_POSTFIELDS => '{
    "conversation_id": 0,
    "last_read_message_id": "-"
}',
  CURLOPT_HTTPHEADER => array(
    'Content-Type: application/json'
  ),
));

$response = curl_exec($curl);

curl_close($curl);
echo $response;

```
```
curl --location --request POST 'https://partner.shopeemobile.com/api/v2/sellerchat/read_conversation?<query>' \
--header 'Content-Type: application/json' \
--data-raw '{
   "conversation_id": 0,
   "last_read_message_id": "-"
}'

```
```
import requests
import json

url = "https://partner.shopeemobile.com/api/v2/sellerchat/read_conversation?<query>"

payload=json.dumps({
  "conversation_id": 0,
  "last_read_message_id": "-"
})
headers = {
  'Content-Type': 'application/json'
}
response = requests.request("POST",url,headers=headers, data=payload, allow_redirects=False)

print(response.text)

```

## Contoh response
```json
{
    "error":"",
    "message": "",
    "request_id":"85450489784f7f8d699658fa1a79e7d7",
    "response":{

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
- 2022-06-20: update the description of last_read_message_id
- 2021-03-12: New API


---

