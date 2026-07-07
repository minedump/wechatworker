import { supabaseAdmin } from './supabaseClient.js';
import { hashApiKey } from './apiKey.js';

export interface GatewayClient {
  id: string;
  name: string;
  webhookUrl: string | null;
  webhookSecret: string | null;
}

/** Resolves an `Authorization: Bearer <api_key>` header to the owning client, or null. */
export async function authenticate(authHeader: string | undefined): Promise<GatewayClient | null> {
  if (!authHeader?.startsWith('Bearer ')) return null;
  const apiKey = authHeader.slice('Bearer '.length).trim();
  if (!apiKey) return null;

  const { data, error } = await supabaseAdmin
    .from('wechat_gateway_clients')
    .select('id, name, webhook_url, webhook_secret')
    .eq('api_key_hash', hashApiKey(apiKey))
    .maybeSingle();

  if (error || !data) return null;

  return {
    id: data.id,
    name: data.name,
    webhookUrl: data.webhook_url,
    webhookSecret: data.webhook_secret,
  };
}

/** Whether bot_name belongs to this client (creates the mapping if `create` is true and it doesn't exist yet). */
export async function ownsAccount(clientId: string, botName: string): Promise<boolean> {
  const { data, error } = await supabaseAdmin
    .from('wechat_gateway_accounts')
    .select('client_id')
    .eq('bot_name', botName)
    .maybeSingle();

  if (error) throw error;
  if (!data) return false;
  return data.client_id === clientId;
}

export async function registerAccount(clientId: string, botName: string): Promise<{ created: boolean }> {
  const { data: existing, error: selErr } = await supabaseAdmin
    .from('wechat_gateway_accounts')
    .select('client_id')
    .eq('bot_name', botName)
    .maybeSingle();

  if (selErr) throw selErr;

  if (existing) {
    if (existing.client_id !== clientId) {
      throw new Error(`bot_name "${botName}" is already registered to another client`);
    }
    return { created: false };
  }

  const { error: insErr } = await supabaseAdmin
    .from('wechat_gateway_accounts')
    .insert({ bot_name: botName, client_id: clientId });

  if (insErr) throw insErr;
  return { created: true };
}

export async function listAccountsForClient(clientId: string): Promise<string[]> {
  const { data, error } = await supabaseAdmin
    .from('wechat_gateway_accounts')
    .select('bot_name')
    .eq('client_id', clientId);

  if (error) throw error;
  return (data ?? []).map((row) => row.bot_name);
}
