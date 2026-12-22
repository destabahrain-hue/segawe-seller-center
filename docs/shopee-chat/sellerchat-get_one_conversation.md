# v2.sellerchat.get_one_conversation

Sumber: open.shopee.com/documents/v2/v2.sellerchat.get_one_conversation (diambil 2026-12-06)

- Method: POST
- Path: `/api/v2/sellerchat/get_one_conversation`
- Izin app: Seller In House System, Customer Service
- rate_limit di dokumentasi: [0, 0, 0]

## Deskripsi
To get a specific conversation's basic information.

## Parameter request
- `conversation_id` (int64, wajib) — Unique ID of the conversation. You can get from the get_conversation_list api.
- `business_type` (int32, opsional) — If this parameter is not passed, the default value is 0 0 is for seller buyer chat 11 is for seller affiliate chat

## Parameter response
- `error` (string) — Indicate error type if hit error. Empty if no error happened.
- `message` (string) — Indicate error details if hit error. Empty if no error happened.
- `request_id` (string) — The identifier for an API request for error tracking.
- `response` (object) — Result content.
  - `conversation_id` (string) — Unique ID of the conversation. You can get from the get_conversation_list api.
  - `to_id` (int) — The user id for the message recipient in the conversation.
  - `to_name` (string) — The user name for the message recipient in the conversation.
  - `to_avatar` (string) — The avatar for the message recipient in the conversation
  - `shop_id` (int) — The shop id for the message belongs to.
  - `unread_count` (int) — The unread count number for this conversation.
  - `pinned` (boolean) — To indicate if the conversation is a pinned conversation or not.
  - `mute` (boolean) — To indicate if the conversation is a mute conversation or not.
  - `last_read_message_id` (string) — The last message id read by the seller.
  - `latest_message_id` (string) — The last message id of this conversation.
  - `latest_message_type` (string) — The message type of the last message of the conversation.
  - `latest_message_content` (object) — The last message content of this conversation.
    - `text` (string) — The last message text of this conversation.
  - `latest_message_from_id` (int) — The user id of the sender of the last message.
  - `last_message_timestamp` (int) — The creation time of the last message.
  - `last_message_option` (int) — This response data is for some special developers only.
  - `max_general_option_hide_time` (string) — This response data is for some special developers only.

## Contoh request
```
Unirest.setTimeouts(0, 0);
HttpResponse<String> response = Unirest.get("https://partner.shopeemobile.com/api/v2/sellerchat/get_one_conversation?<query>")
.asString();
```
```
<?php

$curl = curl_init();

curl_setopt_array($curl, array(
  CURLOPT_URL => 'https://partner.shopeemobile.com/api/v2/sellerchat/get_one_conversation?<query>',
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
curl --location --request GET 'https://partner.shopeemobile.com/api/v2/sellerchat/get_one_conversation?<query>' 
```
```
import requests

url = "https://partner.shopeemobile.com/api/v2/sellerchat/get_one_conversation?<query>"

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
    "request_id": "46734cfb546fa7615311704bb05b8620",
    "response": {
        "conversation_id": "310858248266896841",
        "last_message_option": 0,
        "last_message_timestamp": 1668071463120639000,
        "last_read_message_id": "2181170212812276081",
        "latest_message_content": {
            "text": "Terima kasih atas pesanan Kakak. Kami akan segera mengirimkan paket Kakak ya. Silakan periksa informasi pesanan, jika produk atau alamat yang diisi salah, Kakak bisa hubungi kami ya"
        },
        "latest_message_from_id": 72377326,
        "latest_message_id": "2181170212812276081",
        "latest_message_type": "text",
        "max_general_option_hide_time": "9223372036854775",
        "mute": false,
        "pinned": false,
        "shop_id": 72375863,
        "to_avatar": "https://cf.shopee.co.id/file/b49a03f405b5a4d56bf11943d078bbf1",
        "to_id": 124966345,
        "to_name": "jsgage",
        "unread_count": 0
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
- 2022-11-10: add the mute parameter
- 2021-03-12: update the description for last_message_option and max_general_option_hide_time


---

