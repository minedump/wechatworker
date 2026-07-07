import { createServer, type IncomingMessage as HttpRequest, type ServerResponse } from 'node:http';
import { authenticate, ownsAccount, registerAccount, listAccountsForClient } from './gatewayAuth.js';
import { getOrCreateBot, getHandle, sendMessage } from './botManager.js';
import { toSendContent } from './sendContent.js';

function readBody(req: HttpRequest): Promise<string> {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (chunk) => (data += chunk));
    req.on('end', () => resolve(data));
    req.on('error', reject);
  });
}

function send(res: ServerResponse, status: number, body: unknown): void {
  const json = JSON.stringify(body);
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(json);
}

export function startServer(port: number) {
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', 'http://localhost');

      // Unauthenticated health check for the hosting platform's own liveness probe
      if (req.method === 'GET' && url.pathname === '/health') {
        return send(res, 200, { ok: true });
      }

      const client = await authenticate(req.headers.authorization);

      if (!client) {
        send(res, 401, { error: 'invalid or missing API key' });
        return;
      }

      // POST /v1/accounts { bot_name }
      if (req.method === 'POST' && url.pathname === '/v1/accounts') {
        const { bot_name } = JSON.parse(await readBody(req));
        if (!bot_name) return send(res, 400, { error: 'bot_name is required' });

        await registerAccount(client.id, bot_name);
        const handle = getOrCreateBot(bot_name, client);
        return send(res, 200, { bot_name, status: handle.qrStatus, qr_url: handle.qrUrl });
      }

      // GET /v1/accounts
      if (req.method === 'GET' && url.pathname === '/v1/accounts') {
        const botNames = await listAccountsForClient(client.id);
        const accounts = botNames.map((name) => {
          const handle = getHandle(name);
          return {
            bot_name: name,
            status: handle?.qrStatus ?? 'not_started',
            qr_url: handle?.qrUrl,
            error: handle?.error,
            error_at: handle?.errorAt,
            fatal_error: handle?.fatalError,
            fatal_error_at: handle?.fatalErrorAt,
            last_message_at: handle?.lastMessageAt,
          };
        });
        return send(res, 200, { accounts });
      }

      // GET /v1/accounts/:bot_name/qr
      const qrMatch = url.pathname.match(/^\/v1\/accounts\/([^/]+)\/qr$/);
      if (req.method === 'GET' && qrMatch) {
        const botName = decodeURIComponent(qrMatch[1]);
        if (!(await ownsAccount(client.id, botName))) return send(res, 404, { error: 'unknown bot_name' });

        const handle = getHandle(botName);
        if (!handle) return send(res, 404, { error: 'bot not running — POST /v1/accounts first' });
        return send(res, 200, {
          bot_name: botName,
          status: handle.qrStatus,
          qr_url: handle.qrUrl,
          error: handle.error,
          error_at: handle.errorAt,
          fatal_error: handle.fatalError,
          fatal_error_at: handle.fatalErrorAt,
          last_message_at: handle.lastMessageAt,
        });
      }

      // POST /v1/send { bot_name, user_id, content }
      if (req.method === 'POST' && url.pathname === '/v1/send') {
        const { bot_name, user_id, content } = JSON.parse(await readBody(req));
        if (!bot_name || !user_id || content === undefined) {
          return send(res, 400, { error: 'bot_name, user_id and content are required' });
        }
        if (!(await ownsAccount(client.id, bot_name))) return send(res, 404, { error: 'unknown bot_name' });

        await sendMessage(bot_name, user_id, toSendContent(content));
        return send(res, 200, { ok: true });
      }

      send(res, 404, { error: 'not found' });
    } catch (err) {
      console.error('Request error:', err);
      send(res, 500, { error: err instanceof Error ? err.message : 'internal error' });
    }
  });

  server.listen(port, () => {
    console.log(`wechat-gateway listening on :${port}`);
  });

  return server;
}
