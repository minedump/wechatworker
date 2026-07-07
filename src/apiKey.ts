import { randomBytes, createHash, createHmac, timingSafeEqual } from 'node:crypto';

const KEY_PREFIX = 'wcgw_';

/** Generates a new plaintext API key. Only ever shown once, at creation time. */
export function generateApiKey(): string {
  return KEY_PREFIX + randomBytes(24).toString('hex');
}

/** SHA-256 hex digest — what we store/compare, never the plaintext key. */
export function hashApiKey(key: string): string {
  return createHash('sha256').update(key).digest('hex');
}

/** HMAC-SHA256 signature for webhook payloads, hex-encoded. */
export function signPayload(secret: string, body: string): string {
  return createHmac('sha256', secret).update(body).digest('hex');
}

export function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}
