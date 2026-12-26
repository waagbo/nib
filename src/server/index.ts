import { startApp } from './app.js';

const { DATABASE_URL, PORT, TRUST_PROXY } = process.env;
if (!DATABASE_URL) {
  console.error('Set DATABASE_URL to the address of a PostgreSQL database.');
  process.exit(1);
}

const app = await startApp({
  databaseUrl: DATABASE_URL,
  port: Number(PORT || 3000),
  trustProxy: TRUST_PROXY === '1' || TRUST_PROXY === 'true',
});
console.log(`Taskboard is listening on ${app.url}`);

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => void app.close().finally(() => process.exit(0)));
}
