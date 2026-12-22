# v2.push.get_lost_push_message

Sumber: open.shopee.com/documents/v2/v2.push.get_lost_push_message (diambil 2026-12-06)

- Method: POST
- Path: `/api/v2/push/get_lost_push_message`
- Izin app: ERP System, Seller In House System, Product Management, Order Management, Accounting And Finance, Marketing, Customer Service, Brand Membership, Customized APP, Ads Service, Consignment Service System, Custom APP, Swam ERP, Livestream Management, Affiliate Marketing Solution Management, Shopee Video Management, Migoo

## Deskripsi
Get the lost push messages that were lost within 3 days of the current time and not confirmed to have been consumed

## Parameter request
(tidak ada selain common params)

## Parameter response
- `error` (string) — Indicate error type if hit error. Empty if no error happened.
- `message` (string) — Indicate error details if hit error. Empty if no error happened.
- `warning` (string) — Indicate waring details if hit waring. Empty if no waring happened.
- `request_id` (string) — The identifier for an API request for error tracking. [contoh: 1f34a2c99335ffe85744d98e07fe7d41]
- `response` (object)
  - `push_message_list` (object[]) — Returns the earliest 100 lost push messages that were lost within 3 days of the current time and not confirmed to have been consumed.
    - `shop_id` (int) — Shopee's unique identifier for a shop. If it's a partner level push (such as code: 1, 2, 12), shop_id will not be returned. [contoh: 727720655]
    - `code` (int) — Shopee's unique identifier for a push notification. [contoh: 3]
    - `timestamp` (timestamp) — Timestamp that indicates the message was lost. [contoh: 1660123127]
    - `data` (string) — Main Push message data. [contoh: {"data":{"items":[],"ordersn":"220810QSK8S7BX","status":"PROCESSED","completed_scenario":"","update_time":1660123127},"shop_id":727720655,"code":3,"timestamp":1660123127}]
  - `has_next_page` (boolean) — This is to indicate whether the lost push message to be consumed is more than 100. If this value is true, you may need to continue calling to get the remaining lost push messages to be consumed. [contoh: false]
  - `last_message_id` (int) — Specifies the end entry of data returned in the current call. [contoh: 176610]

## Contoh request
```
Unirest.setTimeouts(0, 0);
HttpResponse<String> response = Unirest.get("https://open.admin.shopee.io/api/v2/push/get_lost_push_message?<query>")
.asString();
```
```
<?php

$curl = curl_init();

curl_setopt_array($curl, array(
  CURLOPT_URL => 'https://open.admin.shopee.io/api/v2/push/get_lost_push_message?<query>',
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
curl --location --request GET 'https://open.admin.shopee.io/api/v2/push/get_lost_push_message?<query>' 
```
```
import requests

url = "https://open.admin.shopee.io/api/v2/push/get_lost_push_message?<query>"

payload={}
headers = {

}
response = requests.RPCRequest("GET",url,headers=headers, data=payload, allow_redirects=False)

print(response.text)

```

## Contoh response
```json
{
	"error": "-",
	"message": "-",
	"warning": "-",
	"request_id": "1f34a2c99335ffe85744d98e07fe7d41",
	"response": {
		"push_message_list": [
			{
				"shop_id": 727720655,
				"code": 3,
				"timestamp": 1660123127,
				"data": "{\"data\":{\"items\":[],\"ordersn\":\"220810QSK8S7BX\",\"status\":\"PROCESSED\",\"completed_scenario\":\"\",\"update_time\":1660123127},\"shop_id\":727720655,\"code\":3,\"timestamp\":1660123127}"
			}
		],
		"has_next_page": false,
		"last_message_id": 176610
	}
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


---

