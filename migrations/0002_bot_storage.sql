-- Storage backend for @wechatbot/wechatbot's Storage interface
-- (get/set/delete/has/clear — see src/supabaseStorage.ts). One bot_name per
-- WeChat account; keys are credentials/cursor/context_tokens/typing_tickets.
-- This is gateway-owned state, independent of any consuming app's schema —
-- kept here (not in a consuming app's migrations) so the gateway is fully
-- self-contained. `create table if not exists` makes this safe to apply even
-- if a consuming app's own migrations already created it in the same
-- Supabase project.
create table if not exists public.wechat_bot_storage (
  bot_name text not null,
  key text not null,
  value jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (bot_name, key)
);

-- Holds session credentials — service role (this gateway) only, no policies.
alter table public.wechat_bot_storage enable row level security;
