-- Схема шлюза WeChat: несколько наших приложений авторизуются по API-ключу
-- и владеют своим подмножеством WeChat-аккаунтов (bot_name). Отдельно от
-- wechat_bot_storage (см. supabase/migrations/20240707000002_wechat_channel.sql
-- в основном приложении) — та таблица хранит состояние самого SDK
-- (credentials/cursor/context_tokens), эта — кто и куда может обращаться.

create table if not exists public.wechat_gateway_clients (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  api_key_hash text not null unique,
  webhook_url text,
  webhook_secret text,
  created_at timestamptz not null default now()
);

create table if not exists public.wechat_gateway_accounts (
  bot_name text primary key,
  client_id uuid not null references public.wechat_gateway_clients(id) on delete cascade,
  created_at timestamptz not null default now()
);

create index if not exists wechat_gateway_accounts_client_idx
  on public.wechat_gateway_accounts (client_id);

-- Только сам gateway-процесс (service role) читает/пишет эти таблицы —
-- в них секреты (api_key_hash, webhook_secret), поэтому RLS без политик.
alter table public.wechat_gateway_clients enable row level security;
alter table public.wechat_gateway_accounts enable row level security;
