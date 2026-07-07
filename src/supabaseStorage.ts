import type { Storage } from '@wechatbot/wechatbot';
import { supabaseAdmin } from './supabaseClient.js';

/**
 * Storage implementation backed by the wechat_bot_storage table (see
 * wechat-worker/migrations). One instance per bot_name — namespaces the
 * SDK's credentials/cursor/context_tokens/typing_tickets so the worker
 * process can restart or redeploy without re-scanning a QR code.
 */
export class SupabaseStorage implements Storage {
  constructor(private readonly botName: string) {}

  async get<T>(key: string): Promise<T | undefined> {
    const { data, error } = await supabaseAdmin
      .from('wechat_bot_storage')
      .select('value')
      .eq('bot_name', this.botName)
      .eq('key', key)
      .maybeSingle();

    if (error) throw error;
    return data?.value as T | undefined;
  }

  async set<T>(key: string, value: T): Promise<void> {
    const { error } = await supabaseAdmin
      .from('wechat_bot_storage')
      .upsert({ bot_name: this.botName, key, value, updated_at: new Date().toISOString() });

    if (error) throw error;
  }

  async delete(key: string): Promise<void> {
    const { error } = await supabaseAdmin
      .from('wechat_bot_storage')
      .delete()
      .eq('bot_name', this.botName)
      .eq('key', key);

    if (error) throw error;
  }

  async has(key: string): Promise<boolean> {
    const { count, error } = await supabaseAdmin
      .from('wechat_bot_storage')
      .select('key', { count: 'exact', head: true })
      .eq('bot_name', this.botName)
      .eq('key', key);

    if (error) throw error;
    return (count ?? 0) > 0;
  }

  async clear(): Promise<void> {
    const { error } = await supabaseAdmin
      .from('wechat_bot_storage')
      .delete()
      .eq('bot_name', this.botName);

    if (error) throw error;
  }
}
