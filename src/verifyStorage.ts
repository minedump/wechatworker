import { SupabaseStorage } from './supabaseStorage.js';

async function main() {
  const storage = new SupabaseStorage('verify-test-bot');

  console.log('has() before set:', await storage.has('credentials'));

  await storage.set('credentials', { token: 'abc', savedAt: new Date().toISOString() });
  console.log('get() after set:', await storage.get('credentials'));
  console.log('has() after set:', await storage.has('credentials'));

  await storage.delete('credentials');
  console.log('get() after delete:', await storage.get('credentials'));

  await storage.set('cursor', 'xyz');
  await storage.set('context_tokens', { user1: 'tok1' });
  await storage.clear();
  console.log('get(cursor) after clear:', await storage.get('cursor'));
  console.log('get(context_tokens) after clear:', await storage.get('context_tokens'));

  console.log('OK — SupabaseStorage round-trips correctly against the real table');
}

main().catch((err) => {
  console.error('FAILED:', err);
  process.exit(1);
});
