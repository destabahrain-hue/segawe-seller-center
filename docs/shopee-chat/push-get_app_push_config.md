# v2.push.get_app_push_config

Sumber: open.shopee.com/documents/v2/v2.push.get_app_push_config (diambil 2026-12-06)

- Method: POST
- Path: `/api/v2/push/get_app_push_config`
- Izin app: ERP System, Seller In House System, Product Management, Order Management, Accounting And Finance, Marketing, Customer Service, Brand Membership, Customized APP, Ads Service, Consignment Service System, Custom APP, Swam ERP, Livestream Management, Affiliate Marketing Solution Management, Shopee Video Management, Migoo

## Deskripsi
you can get your app current push config setting through this api

## Parameter request
(tidak ada selain common params)

## Parameter response
- `request_id` (string) — The identifier for an API request for error tracking. [contoh: b937c04e554847789cbf3fe33a0ad5f1]
- `error` (string) — Indicate error type if hit error. Empty if no error happened. [contoh: common.error_auth]
- `message` (string) — Indicate error details if hit error. Empty if no error happened. [contoh: Invalid sign]
- `response` (object) — Detail informations you are querying.
  - `callback_url` (string) — The callback url of push mechanism. It is the address where the Shopee will send the push message to. If you don't set any callback_url before, this parameters is required. [contoh: https://open.shopee.com/]
  - `live_push_status` (string) — live push status:Normal,Warning,Suspended [contoh: suspended]
  - `suspended_time` (timestamp) — The live push suspended time caused by low successful rate of push mechanism.Only when live push status is suspended, this parameters will response. [contoh: 1577416181]
  - `blocked_shop_id` (int[]) — Use this filed to indicate that Shopee won't send any push message created by this shop. [contoh: [10010,20020,30030]]
  - `push_config_on_list` (int[]) — Use this field to indicate which push config turn on, and you can receive the push message. 1=Shop authorization for partners 2=Shop deauthorization for partners 3=Order status update push 4=TrackingNo push 5=Shopee Updates 6=Banned item push 7=item promotion push 8=reserved stock change push 9=promotionn update push 10=webchat push 11=video upload push 12=openapi authorization expiry push 13=brand register result [contoh: [1,2,3]]
  - `push_config_off_list` (int[]) — Use this field to indicate which push config turn on, and you can receive the push message. 1=Shop authorization for partners 2=Shop deauthorization for partners 3=Order status update push 4=TrackingNo push 5=Shopee Updates 6=Banned item push 7=item promotion push 8=reserved stock change push 9=promotionn update push 10=webchat push 11=video upload push 12=openapi authorization expiry push 13=brand register result [contoh: [4,5,6,7,8,9,10,11,12,13]]

## Contoh request
```
Unirest.setTimeouts(0, 0);
HttpResponse<String> response = Unirest.get("https://partner.uat.shopeemobile.com/api/v2/push/get_app_push_config?<query>")
.asString();
```
```
<?php

$curl = curl_init();

curl_setopt_array($curl, array(
  CURLOPT_URL => 'https://partner.uat.shopeemobile.com/api/v2/push/get_app_push_config?<query>',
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
curl --location --request GET 'https://partner.uat.shopeemobile.com/api/v2/push/get_app_push_config?<query>' 
```
```
import requests

url = "https://partner.uat.shopeemobile.com/api/v2/push/get_app_push_config?<query>"

payload={}
headers = {

}
response = requests.request("GET",url,headers=headers, data=payload, allow_redirects=False)

print(response.text)

```

## Contoh response
```json
{
	"request_id": "b937c04e554847789cbf3fe33a0ad5f1",
	"error": "",
	"message": "",
	"response": {
		"callback_url": "https://open.shopee.com/",
		"live_push_status": "suspended",
		"suspended_time": 1577416181,
		"blocked_shop_id": [
			10010,
			20020,
			30030
		],
		"push_config_on_list": [
			1,
			2,
			3
		],
		"push_config_off_list": [
			4,
			5,
			6,
			7,
			8,
			9,
			10,
			11,
			12,
			13
		]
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

