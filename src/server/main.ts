import { fileURLToPath } from 'node:url';
import { buildApp } from './app.js';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error('DATABASE_URL is not set. Set it to the address of a PostgreSQL database.');
  process.exit(1);
}
const port = Number(process.env.PORT || 3000);

// A misspelt value would silently count every visitor as the proxy, so it is refused.
const trustProxy = process.env.TRUST_PROXY ?? '';
if (!['', '0', '1'].includes(trustProxy)) {
  console.error('TRUST_PROXY must be 1 behind a proxy, or 0 or not set without one.');
  process.exit(1);
}

const app = buildApp({
  databaseUrl,
  webRoot: fileURLToPath(new URL('../web', import.meta.url)),
  trustProxy: trustProxy === '1',
});
const address = await app.listen({ port, host: '0.0.0.0' });
console.log(`Taskboard is listening on ${address}`);

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => void app.close().then(() => process.exit(0)));
}
