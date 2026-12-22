# v2.push.confirm_consumed_lost_push_message

Sumber: open.shopee.com/documents/v2/v2.push.confirm_consumed_lost_push_message (diambil 2026-12-06)

- Method: POST
- Path: `/api/v2/push/confirm_consumed_lost_push_message`
- Izin app: ERP System, Seller In House System, Product Management, Order Management, Accounting And Finance, Marketing, Customer Service, Brand Membership, Customized APP, Ads Service, Consignment Service System, Custom APP, Swam ERP, Livestream Management, Affiliate Marketing Solution Management, Shopee Video Management, Migoo

## Deskripsi
Confirm consumed lost push message

## Parameter request
- `last_message_id` (int, wajib) — The last_message_id returned by v2.push.get_lost_push_message. [contoh: 176610]

## Parameter response
- `error` (string) — Indicate error type if hit error. Empty if no error happened.
- `message` (string) — Indicate error details if hit error. Empty if no error happened.
- `warning` (string) — Indicate waring details if hit waring. Empty if no waring happened.
- `request_id` (string) — The identifier for an API request for error tracking. [contoh: 668ea92da2a19f7d2e72bf98bd530c41]

## Contoh request
```
{
	"last_message_id": 176610
}
```
```
Unirest.setTimeouts(0, 0);
HttpResponse<String> response = Unirest.post("https://open.admin.shopee.io/api/v2/push/confirm_consumed_lost_push_message?<query>")
.header("Content-Type","application/json")
.body("{
   \"last_message_id\": 176610
}")
.asString();
```
```
<?php

$curl = curl_init();

curl_setopt_array($curl, array(
  CURLOPT_URL => 'https://open.admin.shopee.io/api/v2/push/confirm_consumed_lost_push_message?<query>',
  CURLOPT_RETURNTRANSFER => true,
  CURLOPT_ENCODING => '',
  CURLOPT_MAXREDIRS => 10,
  CURLOPT_TIMEOUT => 0,
  CURLOPT_FOLLOWLOCATION => true,
  CURLOPT_HTTP_VERSION => CURL_HTTP_VERSION_1_1,
  CURLOPT_CUSTOMREQUEST => 'POST',
  CURLOPT_POSTFIELDS => '{
    "last_message_id": 176610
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
curl --location --request POST 'https://open.admin.shopee.io/api/v2/push/confirm_consumed_lost_push_message?<query>' \
--header 'Content-Type: application/json' \
--data-raw '{
   "last_message_id": 176610
}'

```
```
import requests
import json

url = "https://open.admin.shopee.io/api/v2/push/confirm_consumed_lost_push_message?<query>"

payload=json.dumps({
  "last_message_id": 176610
})
headers = {
  'Content-Type': 'application/json'
}
response = requests.RPCRequest("POST",url,headers=headers, data=payload, allow_redirects=False)

print(response.text)

```

## Contoh response
```json
{
	"error": "-",
	"message": "-",
	"warning": "-",
	"request_id": "668ea92da2a19f7d2e72bf98bd530c41"
}
```

## Error
- `error_data` — parse data failed
- `error_data` — data not exist
- `error_param` — parameter invalid
- `error_param` — The information you queried is not found.
- `error_param` — Wrong parameters, detail: {msg}.
- `error_server` — Something wrong. Please try later.
- `error_param` — request not from gateway
- `error_server` — error server
