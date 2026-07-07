import { randomBytes } from 'node:crypto';
import { supabaseAdmin } from './supabaseClient.js';
import { generateApiKey, hashApiKey } from './apiKey.js';

/**
 * Provisions a new gateway client (one of "our apps"). Prints the plaintext
 * API key ONCE — only its hash is stored, so save it now.
 *
 * Usage: npm run create-client -- --name "my-app" --webhook-url "https://my-app.example.com/api/wechat"
 */
async function main() {
  const args = process.argv.slice(2);
  const get = (flag: string) => {
    const i = args.indexOf(flag);
    return i >= 0 ? args[i + 1] : undefined;
  };

  const name = get('--name');
  const webhookUrl = get('--webhook-url');
  if (!name) {
    console.error('Usage: npm run create-client -- --name "<app name>" [--webhook-url "<url>"]');
    process.exit(1);
  }

  const apiKey = generateApiKey();
  const webhookSecret = webhookUrl ? randomBytes(24).toString('hex') : null;

  const { data, error } = await supabaseAdmin
    .from('wechat_gateway_clients')
    .insert({
      name,
      api_key_hash: hashApiKey(apiKey),
      webhook_url: webhookUrl ?? null,
      webhook_secret: webhookSecret,
    })
    .select('id')
    .single();

  if (error) {
    console.error('Failed to create client:', error.message);
    process.exit(1);
  }

  console.log('Client created:', data.id);
  console.log('API key (save now, shown only once):', apiKey);
  if (webhookSecret) console.log('Webhook secret (for verifying X-Wechat-Gateway-Signature):', webhookSecret);
}

main();
