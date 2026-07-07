import { WeChatBot, type IncomingMessage, type SendContent } from '@wechatbot/wechatbot';
import { SupabaseStorage } from './supabaseStorage.js';
import { signPayload } from './apiKey.js';
import type { GatewayClient } from './gatewayAuth.js';

export type QrStatus = 'pending_qr' | 'scanned' | 'logged_in' | 'expired' | 'error';

interface BotHandle {
  bot: WeChatBot;
  qrStatus: QrStatus;
  qrUrl?: string;
  /** Last error seen — may be a transient poll error even while qrStatus stays 'logged_in'. */
  error?: string;
  errorAt?: string;
  /** Set only when the whole login()+start() chain rejects (fatal, not auto-retried). */
  fatalError?: string;
  fatalErrorAt?: string;
  lastMessageAt?: string;
}

/** Extracts name/message/extra fields from any thrown value — avoids "[object Object]" for non-Error rejections. */
function describeError(err: unknown): string {
  if (err instanceof Error) {
    const extra: Record<string, unknown> = {};
    for (const key of ['code', 'httpStatus', 'errcode'] as const) {
      const value = (err as unknown as Record<string, unknown>)[key];
      if (value !== undefined) extra[key] = value;
    }
    const extraStr = Object.keys(extra).length ? ` ${JSON.stringify(extra)}` : '';
    return `${err.name}: ${err.message}${extraStr}`;
  }
  try {
    return JSON.stringify(err);
  } catch {
    return String(err);
  }
}

const bots = new Map<string, BotHandle>();

/**
 * Gets the live WeChatBot for bot_name, creating and starting it (QR login +
 * long-poll loop) on first use. Safe to call repeatedly — returns the same
 * handle. Login/start run in the background; check `getQrStatus` for progress.
 */
export function getOrCreateBot(botName: string, client: GatewayClient): BotHandle {
  const existing = bots.get(botName);
  // A handle whose login()/start() chain already rejected is dead — retrying
  // POST /v1/accounts should start a fresh attempt, not return the same husk.
  if (existing && existing.qrStatus !== 'error') return existing;

  const handle = {} as BotHandle;
  handle.qrStatus = 'pending_qr';

  const bot = new WeChatBot({
    storage: new SupabaseStorage(botName),
    botAgent: `wechat-gateway/${botName}`,
  });

  handle.bot = bot;
  bots.set(botName, handle);

  bot.onMessage(async (msg: IncomingMessage) => {
    handle.lastMessageAt = new Date().toISOString();
    await forwardToWebhook(botName, client, msg);
  });

  bot.on('error', (err) => {
    handle.error = describeError(err);
    handle.errorAt = new Date().toISOString();
  });

  // NOTE: WeChatBotOptions.loginCallbacks (constructor option) is declared in
  // the SDK's types but never read by the compiled runtime — confirmed by
  // grepping node_modules/@wechatbot/wechatbot/dist/core/client.js, which only
  // reads `options.callbacks` from the login() call itself. Callbacks MUST be
  // passed here, not via the constructor.
  void bot
    .login({
      callbacks: {
        onQrUrl: (url) => {
          handle.qrUrl = url;
          handle.qrStatus = 'pending_qr';
          console.log(`\n[${botName}] Scan this QR to log in: ${url}\n`);
        },
        onScanned: () => {
          handle.qrStatus = 'scanned';
          console.log(`[${botName}] QR scanned — confirm on your phone`);
        },
        onExpired: () => {
          handle.qrStatus = 'expired';
          console.log(`[${botName}] QR expired — requesting a new one`);
        },
      },
    })
    .then(() => {
      handle.qrStatus = 'logged_in';
      return bot.start();
    })
    .catch((err) => {
      handle.qrStatus = 'error';
      handle.fatalError = describeError(err);
      handle.fatalErrorAt = new Date().toISOString();
      console.error(`[${botName}] login()/start() chain rejected:`, err);
    });

  return handle;
}

export function getHandle(botName: string): BotHandle | undefined {
  return bots.get(botName);
}

export async function sendMessage(botName: string, userId: string, content: SendContent): Promise<void> {
  const handle = bots.get(botName);
  if (!handle) throw new Error(`bot "${botName}" is not running on this gateway instance`);
  await handle.bot.send(userId, content);
}

async function forwardToWebhook(botName: string, client: GatewayClient, msg: IncomingMessage): Promise<void> {
  if (!client.webhookUrl) return;

  const payload = {
    bot_name: botName,
    userId: msg.userId,
    text: msg.text,
    type: msg.type,
    timestamp: msg.timestamp,
  };
  const body = JSON.stringify(payload);

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (client.webhookSecret) {
    headers['X-Wechat-Gateway-Signature'] = signPayload(client.webhookSecret, body);
  }

  try {
    await fetch(client.webhookUrl, { method: 'POST', headers, body });
  } catch (err) {
    console.error(`Failed to deliver webhook for ${botName}:`, err);
  }
}

export type { BotHandle };
