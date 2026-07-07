# wechat-worker

Standalone WeChat gateway service built on [`@wechatbot/wechatbot`](https://github.com/corespeed-io/wechatbot). Runs as a persistent process (long-poll loop) — not deployable as a serverless function.

Multiple apps can use this gateway concurrently via API keys; each owns a subset of WeChat bot accounts. Incoming messages are pushed to each client's `webhook_url`; sending and account/QR status are pulled via HTTP.

## Requirements

- Node.js >= 22 (required by `@wechatbot/wechatbot`; the Dockerfile pins `node:22-slim`)
- A Supabase project with both `migrations/0001_gateway_schema.sql` and `migrations/0002_bot_storage.sql` applied. This gateway owns and manages that schema itself — no dependency on any consuming app's own migrations.

## Setup

```bash
npm install
cp .env.example .env   # fill in SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY
npm run create-client -- --name "my-app" --webhook-url "https://my-app.example.com/api/wechat"
npm run dev             # or: npm run build && npm start
```

`create-client` prints an API key once — save it, only its hash is stored.

## HTTP API

Full reference, request/response schemas, error format, webhook signature verification and known gaps: **[API.md](API.md)**.

Quick summary — all routes except `/health` require `Authorization: Bearer <api_key>`:

| Method | Path | Body | Notes |
|---|---|---|---|
| GET | `/health` | — | Unauthenticated liveness check |
| POST | `/v1/accounts` | `{ bot_name }` | Registers (if new) and starts/resumes the bot; triggers QR login only if no session is stored yet |
| GET | `/v1/accounts` | — | Lists this client's accounts + status |
| GET | `/v1/accounts/:bot_name/qr` | — | Full status/diagnostics for one bot |
| POST | `/v1/send` | `{ bot_name, user_id, content }` | `content`: string, or `{text}`/`{image}`/`{video}`/`{file}`/`{url}` — binary fields are base64 |

Incoming messages are pushed to the client's `webhook_url`, signed with `X-Wechat-Gateway-Signature`.

## Known SDK gotcha

`WeChatBotOptions.loginCallbacks` (constructor option) is declared in the SDK's types but never read by its compiled runtime — confirmed by inspecting `node_modules/@wechatbot/wechatbot/dist/core/client.js`. Callbacks must be passed to `bot.login({ callbacks })` instead (see `src/botManager.ts`).

## Deployment

Build via the included `Dockerfile` (guarantees Node 22 regardless of the platform's default buildpack). The server honors `PORT` (common PaaS convention) or `GATEWAY_PORT`, falling back to `8787`.
