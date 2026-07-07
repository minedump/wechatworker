# wechat-worker

Standalone WeChat gateway service built on [`@wechatbot/wechatbot`](https://github.com/corespeed-io/wechatbot). Runs as a persistent process (long-poll loop) — not deployable as a serverless function.

Multiple apps can use this gateway concurrently via API keys; each owns a subset of WeChat bot accounts. Incoming messages are pushed to each client's `webhook_url`; sending and account/QR status are pulled via HTTP.

## Requirements

- Node.js >= 22 (required by `@wechatbot/wechatbot`; the Dockerfile pins `node:22-slim`)
- A Supabase project with `migrations/0001_gateway_schema.sql` applied, plus `wechat_bot_storage` (see the main app's `supabase/migrations/20240707000002_wechat_channel.sql`)

## Setup

```bash
npm install
cp .env.example .env   # fill in SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY
npm run create-client -- --name "my-app" --webhook-url "https://my-app.example.com/api/wechat"
npm run dev             # or: npm run build && npm start
```

`create-client` prints an API key once — save it, only its hash is stored.

## HTTP API

All routes except `/health` require `Authorization: Bearer <api_key>`.

| Method | Path | Body | Notes |
|---|---|---|---|
| GET | `/health` | — | Unauthenticated liveness check |
| POST | `/v1/accounts` | `{ bot_name }` | Registers (if new) and starts the bot; triggers QR login on first run |
| GET | `/v1/accounts` | — | Lists this client's accounts + status |
| GET | `/v1/accounts/:bot_name/qr` | — | Current QR url / login status |
| POST | `/v1/send` | `{ bot_name, user_id, content }` | `content` matches the SDK's `SendContent` (string or `{text}`/`{image}`/`{video}`/`{file}`/`{url}`) |

Incoming messages are POSTed to the client's `webhook_url` as `{ bot_name, userId, text, type, timestamp }`, signed with `X-Wechat-Gateway-Signature` (HMAC-SHA256 over the raw body, using the client's `webhook_secret` from `create-client`/`wechat_gateway_clients`).

## Known SDK gotcha

`WeChatBotOptions.loginCallbacks` (constructor option) is declared in the SDK's types but never read by its compiled runtime — confirmed by inspecting `node_modules/@wechatbot/wechatbot/dist/core/client.js`. Callbacks must be passed to `bot.login({ callbacks })` instead (see `src/botManager.ts`).

## Deployment

Build via the included `Dockerfile` (guarantees Node 22 regardless of the platform's default buildpack). The server honors `PORT` (common PaaS convention) or `GATEWAY_PORT`, falling back to `8787`.
