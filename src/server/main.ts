import { fileURLToPath } from 'node:url';
import { buildApp } from './app.js';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error('Set DATABASE_URL to the URL of a PostgreSQL database.');
  process.exit(1);
}

const app = await buildApp({
  databaseUrl,
  logger: true,
  trustProxy: process.env.TRUST_PROXY || undefined,
  webRoot: fileURLToPath(new URL('../web', import.meta.url)),
});
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => void app.close());
}
await app.listen({ port: Number(process.env.PORT || 3000), host: '0.0.0.0' });
