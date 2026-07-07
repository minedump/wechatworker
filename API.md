# wechat-worker API reference

Standalone service. No knowledge of any particular consuming app — every account is scoped to a client (API key), and everything the client needs comes back either as an HTTP response or a webhook push. Any number of apps can share one gateway deployment.

## Authentication

Every route except `GET /health` requires:

```
Authorization: Bearer <api_key>
```

API keys are minted with `npm run create-client -- --name "<app name>" [--webhook-url "<url>"]` (see [README.md](README.md)). The key is shown once at creation time — only its SHA-256 hash is stored (`wechat_gateway_clients.api_key_hash`). There is no way to recover a lost key; create a new client instead.

Missing/invalid key → `401 { "error": "invalid or missing API key" }`.

## Error format

Every non-2xx response is `{ "error": "<message>" }`. There is no machine-readable error code beyond the HTTP status:

| Status | Meaning |
|---|---|
| 400 | Malformed request body (missing required field, invalid `content` shape) |
| 401 | Missing/invalid API key |
| 404 | Unknown route, or `bot_name` not owned by this client / not running |
| 500 | Unhandled error (network failure to WeChat, SDK exception, etc.) — message is the caught error's `.message` |

## Endpoints

### `GET /health`

No auth. Liveness probe for the hosting platform.

```json
200 { "ok": true }
```

### `POST /v1/accounts`

Registers `bot_name` to the calling client (first call only — repeat calls for a name already owned by a *different* client are rejected) and starts (or resumes) its `WeChatBot` instance. If credentials are already persisted (`wechat_bot_storage`), it resumes the existing WeChat session with no QR needed. Otherwise it begins a fresh QR login — poll `GET /v1/accounts/:bot_name/qr` for the URL.

If a previous login attempt for this `bot_name` already failed fatally (see `fatal_error` below), this call discards it and starts a brand new attempt.

Request:
```json
{ "bot_name": "sales-account-1" }
```

Response:
```json
200 { "bot_name": "sales-account-1", "status": "pending_qr", "qr_url": null }
```

`qr_url` is usually `null` on the very first response — the QR request to WeChat happens asynchronously; poll the detail endpoint a second or two later.

Errors: `400` if `bot_name` missing; `500` (message `bot_name "..." is already registered to another client`) if owned elsewhere.

### `GET /v1/accounts`

Lists every `bot_name` registered to the calling client, with current status. Bots are process-local — after a gateway restart/redeploy this returns `status: "not_started"` for everything until `POST /v1/accounts` is called again per bot (credentials survive the restart; the running instance does not).

Response:
```json
{
  "accounts": [
    {
      "bot_name": "sales-account-1",
      "status": "logged_in",
      "qr_url": "https://liteapp.weixin.qq.com/q/...",
      "error": "ApiError: HTTP 524 from POST https://ilinkai.wechat.com/ilink/bot/getupdates {\"code\":\"API_ERROR\",\"httpStatus\":524}",
      "error_at": "2026-07-07T12:16:07.118Z",
      "fatal_error": null,
      "fatal_error_at": null,
      "last_message_at": "2026-07-07T12:15:16.883Z"
    }
  ]
}
```

### `GET /v1/accounts/:bot_name/qr`

Full status/diagnostics for one bot. `404` if `bot_name` isn't owned by the caller, or isn't currently running (`POST /v1/accounts` first — this includes right after every gateway restart).

| Field | Meaning |
|---|---|
| `status` | `pending_qr` \| `scanned` \| `logged_in` \| `expired` \| `error`. Only `error` is terminal — `POST /v1/accounts` again to retry. |
| `qr_url` | Current QR login URL. Refreshes automatically (SDK allows up to 3 refreshes before giving up). |
| `error` / `error_at` | Last **transient** error (e.g. a single poll cycle timing out) — does not mean the bot stopped working. In practice, sporadic `HTTP 524` from `getupdates` while idle is normal and self-recovers; check `last_message_at` to confirm messages are still arriving. |
| `fatal_error` / `fatal_error_at` | Set only when the entire login+run chain died (`status` will be `error`). Not auto-retried — call `POST /v1/accounts` again. |
| `last_message_at` | Timestamp of the last message this process has actually received and forwarded. Absent if none yet this process lifetime (resets on restart, even though history isn't lost — it's just a liveness signal, not a message log). |

### `POST /v1/send`

Sends a message to a WeChat user. Requires that user to have messaged this `bot_name` at least once, ever (the SDK tracks a `context_token` per user, persisted in `wechat_bot_storage`) — otherwise fails with a `NoContextError`-derived message via 500.

Request:
```json
{
  "bot_name": "sales-account-1",
  "user_id": "o9cq805iNiy2XacI4VLUQrX2kabk@im.wechat",
  "content": "plain text, or one of the shapes below"
}
```

`content` — one of:

| Shape | Notes |
|---|---|
| `"some text"` | Plain string shorthand |
| `{ "text": "some text" }` | Explicit form |
| `{ "image": "<base64>", "caption"?: "..." }` | Decoded to a Buffer server-side |
| `{ "video": "<base64>", "caption"?: "..." }` | Same |
| `{ "file": "<base64>", "fileName": "report.pdf", "caption"?: "..." }` | `fileName`'s extension decides image/video/file routing (mirrors the SDK's own `reply()`/`send()`) |
| `{ "url": "https://...", "fileName"?: "...", "caption"?: "..." }` | Gateway downloads the URL itself, then routes same as `file` |

Response: `200 { "ok": true }`. Errors: `400` if any of `bot_name`/`user_id`/`content` missing; `404` if `bot_name` not owned by caller; `500` for send failures (no context yet, WeChat API error, etc.).

## Incoming messages (webhook push)

If a client was created with `--webhook-url`, every message received by any of that client's bots is `POST`ed there — the client does not poll for this.

```json
{
  "bot_name": "sales-account-1",
  "userId": "o9cq805iNiy2XacI4VLUQrX2kabk@im.wechat",
  "text": "hello",
  "type": "text",
  "timestamp": "2026-07-07T12:15:16.883Z"
}
```

`type` is one of `text` \| `image` \| `voice` \| `file` \| `video` (the SDK's `MessageContentType`). For non-text messages, `text` holds a placeholder description (e.g. `[image]`) — the gateway does not currently forward media bytes or download URLs through the webhook; use `POST /v1/send` in the other direction only. Fetching received media isn't exposed yet.

If the client was created with a webhook secret (automatic whenever `--webhook-url` is set), each push carries:

```
X-Wechat-Gateway-Signature: <hex HMAC-SHA256 of the raw JSON body, using webhook_secret>
```

Verify in Node:

```js
import { createHmac, timingSafeEqual } from 'node:crypto';

function isValid(rawBody, signatureHeader, webhookSecret) {
  const expected = createHmac('sha256', webhookSecret).update(rawBody).digest('hex');
  const a = Buffer.from(expected);
  const b = Buffer.from(signatureHeader ?? '');
  return a.length === b.length && timingSafeEqual(a, b);
}
```

Delivery is fire-and-forget (best effort, no retries) — see `forwardToWebhook` in `src/botManager.ts`. If your endpoint is briefly down, that message is not redelivered.

## Known gaps / non-goals (current version)

- No pagination on `GET /v1/accounts`.
- No way to fetch/download media from a received message via the HTTP API (only the SDK-internal `bot.download()` is used, and only for `type` classification in the webhook payload).
- No webhook retry/backoff — a failed push is logged and dropped.
- `wechat_gateway_accounts` maps a `bot_name` to exactly one owning client; there's no sharing a single WeChat account across clients.
