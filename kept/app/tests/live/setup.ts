import 'fake-indexeddb/auto';

if (!process.env.AI_GATEWAY_API_KEY) {
  throw new Error('test:ai-live needs AI_GATEWAY_API_KEY (real calls to the Vercel AI Gateway).');
}
