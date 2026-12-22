# v2.sellerchat.send_message

Sumber: open.shopee.com/documents/v2/v2.sellerchat.send_message (diambil 2026-12-06)

- Method: POST
- Path: `/api/v2/sellerchat/send_message`
- Izin app: Seller In House System, Customer Service
- rate_limit di dokumentasi: [0, 0, 0]

## Deskripsi
{"content":"To send a message and select the correct message type (Do not use this API to send batch messages) ","raw_content":[{"name":"paragraph","children":[{"data":"To send a message and select the correct message type (Do not use this API to send batch messages) "}]}]}

## Parameter request
- `to_id` (int, wajib) — The user id for the recipient of this message.
- `message_type` (string, wajib) — Can be "text", "sticker", "image", "item", "order","voucher", "video".
- `content` (object, wajib) — The specific message request content.
  - `text` (string, opsional) — If you need to send text message, please add this parameter.
  - `sticker_id` (string, opsional) — If you need to send sticker message, please add this parameter. For the way to get the list of sticker_id with images please follow this FAQ https://open.shopee.com/faq/239
  - `sticker_package_id` (string, opsional) — If you need to send sticker message, please add this parameter. For the way to get sticker package id please follow this FAQ https://open.shopee.com/faq/239
  - `image_url` (string, opsional) — If you need to send image message, please add this parameter. You can use "v2.sellerchat.upload_image" API to generate image url.
  - `item_id` (int, opsional) — If you need to send product message, please add this parameter.
  - `order_sn` (string, opsional) — If you need to send order message, please add this parameter.
  - `voucher_id` (string, opsional) — If need to send voucher message, should add this parameter.
  - `voucher_code` (string, opsional) — If need to send voucher message, should add this parameter.
  - `vid` (int32, opsional) — If need to send video message, should add this parameter. You can get it from v2.sellerchat.upload_video
  - `video_url` (string, opsional) — If need to send video message, should add this parameter. you can get from "video" in v2.sellerchat.get_video_upload_result
  - `thumb_url` (string, opsional) — If need to send video message, should add this parameter. You can get it from "thumbnail" in v2.sellerchat.get_video_upload_result
  - `thumb_width` (int32, opsional) — If need to send video message, should add this parameter. You can get it from "width" in v2.sellerchat.get_video_upload_result
  - `thumb_height` (int32, opsional) — If need to send video message, should add this parameter. You can get it from "height" in v2.sellerchat.get_video_upload_result
  - `duration_seconds` (int32, opsional) — seconds. max 180s and min 1s If need to send video message, should add this parameter. You can convert the "duration" value from milliseconds to seconds in the response of the v2.sellerchat.get_video_upload_result API.
- `conversation_id` (int64, opsional) — if business_type is not 0. this field is required. the specific conversation needed to request
- `business_type` (int32, opsional) — If this parameter is not passed, the default value is 0 0 is for seller buyer chat 11 is for seller affiliate chat
- `source_content` (object, opsional) — must pass when send conversation‘s first message.
  - `order_sn` (string, opsional) — Shopee's unique identifier for an order.

## Parameter response
- `error` (string) — Indicate error type if hit error. Empty if no error happened.
- `message` (string) — Indicate error details if hit error. Empty if no error happened.
- `request_id` (string) — The identifier for an API request for error tracking.
- `response` (object) — result content
  - `content` (object) — Message content that has been sent out.
    - `text` (string) — If sending text type message, it will show the request text content.
  - `region` (string) — The shop region.
  - `to_id` (int) — The user id of the recipient of this message.
  - `created_timestamp` (int) — Timestamp that indicates the date and time that the message was sent.
  - `conversation_id` (string) — Unique ID of the conversation.
  - `message_type` (string) — The type of message.
  - `message_id` (string) — Unique ID of the message.
  - `message_option` (int) — meaningless

## Contoh request
```
{
	"to_id": 0,
	"message_type": "-",
	"content": {
		"text": "-",
		"sticker_id": "-",
		"sticker_package_id": "-",
		"image_url": "-",
		"item_id": 0,
		"order_sn": "-"
	}
}
```
```
Unirest.setTimeouts(0, 0);
HttpResponse<String> response = Unirest.post("https://partner.shopeemobile.com/api/v2/sellerchat/send_message?<query>")
.header("Content-Type","application/json")
.body("{
   \"content\": {
      \"image_url\": \"-\",
      \"item_id\": 0,
      \"order_sn\": \"-\",
      \"sticker_id\": \"-\",
      \"sticker_package_id\": \"-\",
      \"text\": \"-\"
   },
   \"message_type\": \"-\",
   \"to_id\": 0
}")
.asString();
```
```
<?php

$curl = curl_init();

curl_setopt_array($curl, array(
  CURLOPT_URL => 'https://partner.shopeemobile.com/api/v2/sellerchat/send_message?<query>',
  CURLOPT_RETURNTRANSFER => true,
  CURLOPT_ENCODING => '',
  CURLOPT_MAXREDIRS => 10,
  CURLOPT_TIMEOUT => 0,
  CURLOPT_FOLLOWLOCATION => true,
  CURLOPT_HTTP_VERSION => CURL_HTTP_VERSION_1_1,
  CURLOPT_CUSTOMREQUEST => 'POST',
  CURLOPT_POSTFIELDS => '{
    "content": {
        "image_url": "-",
        "item_id": 0,
        "order_sn": "-",
        "sticker_id": "-",
        "sticker_package_id": "-",
        "text": "-"
    },
    "message_type": "-",
    "to_id": 0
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
curl --location --request POST 'https://partner.shopeemobile.com/api/v2/sellerchat/send_message?<query>' \
--header 'Content-Type: application/json' \
--data-raw '{
   "content": {
      "image_url": "-",
      "item_id": 0,
      "order_sn": "-",
      "sticker_id": "-",
      "sticker_package_id": "-",
      "text": "-"
   },
   "message_type": "-",
   "to_id": 0
}'

```
```
import requests
import json

url = "https://partner.shopeemobile.com/api/v2/sellerchat/send_message?<query>"

payload=json.dumps({
  "content": {
    "image_url": "-",
    "item_id": 0,
    "order_sn": "-",
    "sticker_id": "-",
    "sticker_package_id": "-",
    "text": "-"
  },
  "message_type": "-",
  "to_id": 0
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
    "error": "",
    "message": "",
    "request_id": "de00f169-e0bb-46ea-9939-62ed8fad4b64",
    "response": {
        "message_id": "2065633925008539788",
        "to_id": 9018093,
        "message_type": "text",
        "content": {
            "text": "你好"
        },
        "conversation_id": 38732414516304685,
        "created_timestamp": 1615260187,
        "message_option": 6464
    }
}
```

## Error
- `assigned_to_subaccount` — Successfully assigned to the main/sub account for reception. Please reply to the message using the main/sub account.
- `bad_message_type` — Wrong image uploading routing.
- `block_by_internal_safety_strategies` — This message is blocked by Shopee's safety strategies, because your messages sending behaviour is suspicious.
- `bot_session_expired` — Expired chatbot session.
- `error_affiliate_msg_type_not_supported` — Business type 11 (seller affiliate chat) does not support sending stickers.
- `error_blocked` — Receiver blocks the sender
- `error_sender_block_receiver` — you cannot send message to this user as you have blocked the user.
- `exceed_send_limitaion` — Messages sent too much / too frequently / to too many receivers. Please limit sending message frequency or quota.
- `first_chat_without_order_info` — If user send message from Open API, must satisfy the following conditions: If 2 users have no existing conversation, the message must contain order information between 2 users.
- `frozen_reveiver` — You can not send messages as opposite user is frozen
- `frozen_sender` — You can not send messages as you are frozen
- `error_network` — Inner http call failed
- `error_data` — parse data failed
- `error_data` — data not exist
- `error_param` — parameter invalid
- `internal_server_error` — Server error from system. Please retry later.
- `invalid_content` — Invalid content
- `invalid_field` — message contains invalid field
- `invalid_message_type` — Invalid message_type
- `invalid_to_id` — Invalid to_id
- `error_param` — The information you queried is not found.
- `error_param` — Wrong parameters, detail: {msg}.
- `error_server` — Something wrong. Please try later.
- `error_shop` — shopid is invalid
- `message_is_censored` — Message is censored due to blacklist keywords.
- `error_business` — The message contains repetitive content and cannot be sent. Repeated or inappropriate messages may affect shop performance.
- `message_too_long` — The text message content can not be longer than 600 characters limitation.
- `need_verify_phone` — Phone number needs to be verified.
- `error_param` — request not from gateway
- `not_open_market` — Market is not open.
- `p2p_disable` — Receiver shop's p2p chat toggle is turn off
- `param_error` — Error or loss in request parameter.
- `reach_5_message_limit` — You can send up to 5 messages before the buyer responds
- `sender_banned` — Sender's account is banned
- `shop_bound_subaccount` — Successfully assigned to the main/sub account for reception. Please reply to the message using the main/sub account; if you still want to send message through openapi, please toggle off chat distribution on shopee subaccount platform
- `to_id_region_mismatch` — to_id does not match sender region
- `system_busy` — System is busy now. Please decrease the QPS then retry later.
- `unexpected_bot_msg` — Unexpected chatbot message.
- `user_is_forbidden` — You can only message the buyer if they start a conversation with you within 7 days, place an order within 30 days, or have an unresolved return or refund.
- `user_is_unauthorized` — Missing authorization information.

## Update log
- 2026-09-24: Remove the description of not supported in TW region
- 2024-12-16: Support to send video type message;
- 2024-10-30: Add business_type and conversation_id to differentiate seller buyer chat and seller affiliate chat
- 2024-09-24: Support to send voucher type message;
- 2022-07-18: add error example


---

