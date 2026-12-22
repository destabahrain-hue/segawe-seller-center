# v2.push.set_app_push_config

Sumber: open.shopee.com/documents/v2/v2.push.set_app_push_config (diambil 2026-12-06)

- Method: POST
- Path: `/api/v2/push/set_app_push_config`
- Izin app: ERP System, Seller In House System, Product Management, Order Management, Accounting And Finance, Marketing, Customer Service, Brand Membership, Customized APP, Ads Service, Consignment Service System, Custom APP, Swam ERP, Livestream Management, Affiliate Marketing Solution Management, Shopee Video Management, Migoo

## Deskripsi
you can turn on or turn off your app push config setting through this open api

## Parameter request
- `callback_url` (string, opsional) — The callback url of push mechanism. It is the address where the Shopee will send the push message to. If you don't set any callback_url before, this parameters is required. [contoh: https://open.shopee.com/]
- `set_push_config_on` (int[], opsional) — Turn on push config, Shopee will send the push message into the callback url. 1=Shop authorization for partners 2=Shop deauthorization for partners 3=Order status update push 4=TrackingNo push 5=Shopee Updates 6=Banned item push 7=item promotion push 8=reserved stock change push 9=promotionn update push 10=webchat push 11=video upload push 12=openapi authorization expiry push 13=brand register result [contoh: [1,2,3,4,5,8,9,10]]
- `set_push_config_off` (int[], opsional) — Turn off Push config, Shopee won't send the push message into the callback url. 1=Shop authorization for partners 2=Shop deauthorization for partners 3=Order status update push 4=TrackingNo push 5=Shopee Updates 6=Banned item push 7=item promotion push 8=reserved stock change push 9=promotionn update push 10=webchat push 11=video upload push 12=openapi authorization expiry push 13=brand register result [contoh: [6,7,11,12,13]]
- `blocked_shop_id_list` (int[], opsional) — Use this filed to set shops that need to be blocked.Please input no more than 500 shop id. [contoh: [10010,20020,30030]]

## Parameter response
- `request_id` (string) — The identifier for an API request for error tracking. [contoh: b937c04e554847789cbf3fe33a0ad5f1]
- `error` (string) — Indicate error type if hit error. Empty if no error happened. [contoh: common.error_auth]
- `message` (string) — Indicate error details if hit error. Empty if no error happened. [contoh: Invalid sign]
- `response` (object) — Detail informations you are querying.
  - `result` (string) — Use this field to indicate whether the configuration is set successfully. [contoh: success]

## Contoh request
```
{
	"callback_url": "https://open.shopee.com/",
	"set_push_config_on": [
		1,
		2,
		3,
		4,
		5,
		8,
		9,
		10
	],
	"set_push_config_off": [
		6,
		7,
		11,
		12,
		13
	],
	"blocked_shop_id_list": [
		10010,
		20020,
		30030
	]
}
```
```
Unirest.setTimeouts(0, 0);
HttpResponse<String> response = Unirest.post("https://partner.uat.shopeemobile.com/api/v2/push/set_app_push_config?<query>")
.header("Content-Type","application/json")
.body("{
   \"blocked_shop_id_list\": [
      10010,
      20020,
      30030
   ],
   \"callback_url\": \"https://open.shopee.com/\",
   \"set_push_config_off\": [
      6,
      7,
      11,
      12,
      13
   ],
   \"set_push_config_on\": [
      1,
      2,
      3,
      4,
      5,
      8,
      9,
      10
   ]
}")
.asString();
```
```
<?php

$curl = curl_init();

curl_setopt_array($curl, array(
  CURLOPT_URL => 'https://partner.uat.shopeemobile.com/api/v2/push/set_app_push_config?<query>',
  CURLOPT_RETURNTRANSFER => true,
  CURLOPT_ENCODING => '',
  CURLOPT_MAXREDIRS => 10,
  CURLOPT_TIMEOUT => 0,
  CURLOPT_FOLLOWLOCATION => true,
  CURLOPT_HTTP_VERSION => CURL_HTTP_VERSION_1_1,
  CURLOPT_CUSTOMREQUEST => 'POST',
  CURLOPT_POSTFIELDS => '{
    "blocked_shop_id_list": [
        10010,
        20020,
        30030
    ],
    "callback_url": "https://open.shopee.com/",
    "set_push_config_off": [
        6,
        7,
        11,
        12,
        13
    ],
    "set_push_config_on": [
        1,
        2,
        3,
        4,
        5,
        8,
        9,
        10
    ]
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
curl --location --request POST 'https://partner.uat.shopeemobile.com/api/v2/push/set_app_push_config?<query>' \
--header 'Content-Type: application/json' \
--data-raw '{
   "blocked_shop_id_list": [
      10010,
      20020,
      30030
   ],
   "callback_url": "https://open.shopee.com/",
   "set_push_config_off": [
      6,
      7,
      11,
      12,
      13
   ],
   "set_push_config_on": [
      1,
      2,
      3,
      4,
      5,
      8,
      9,
      10
   ]
}'

```
```
import requests
import json

url = "https://partner.uat.shopeemobile.com/api/v2/push/set_app_push_config?<query>"

payload=json.dumps({
  "blocked_shop_id_list": [
    10010,
    20020,
    30030
  ],
  "callback_url": "https://open.shopee.com/",
  "set_push_config_off": [
    6,
    7,
    11,
    12,
    13
  ],
  "set_push_config_on": [
    1,
    2,
    3,
    4,
    5,
    8,
    9,
    10
  ]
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
	"request_id": "b937c04e554847789cbf3fe33a0ad5f1",
	"error": "",
	"message": "",
	"response": {
		"result": "success"
	}
}
```

## Error
- `error_param` — {msg}
- `error_param` — this callback_url is invalid, please check your callback_url.
- `error_param` — Your app's callback_url is empty, please input a callback_url before you turn on push config.
- `error_data` — parse data failed
- `error_data` — data not exist
- `error_param` — parameter invalid
- `error_param` — The call back url can not be Shopee intranet address, please change another new call back url
- `error_param` — The information you queried is not found.
- `error_param` — Wrong parameters, detail: {msg}.
- `error_server` — Something wrong. Please try later.
- `error_param` — Shopee have sent a test push to this call back url, but we didn't get any response in 3 seconds with 2xx code, please check your service.
- `error_param` — request not from gateway
- `error_param` — {msg}
- `error_server` — error server
- `error_param` — Shopee have sent a test push to this call back url, the response code we get from this callback_url is not 2xx code, please check your service.


---

