import { fileURLToPath } from 'node:url';
import { buildApp } from './app.js';

const { DATABASE_URL, PORT } = process.env;
if (!DATABASE_URL) {
  console.error('Set DATABASE_URL to a PostgreSQL connection string.');
  process.exit(1);
}

const app = await buildApp({
  databaseUrl: DATABASE_URL,
  webRoot: fileURLToPath(new URL('../web', import.meta.url)),
});
const address = await app.listen({ host: '0.0.0.0', port: Number(PORT || 3000) });
console.log(`Taskboard operates at ${address}`);

for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => void app.close());
