import { fileURLToPath } from 'node:url';
import { buildApp } from './app.js';
import { connect, migrate } from './db.js';

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('DATABASE_URL is not set');
  process.exit(1);
}
const port = Number(process.env.PORT || 3000);

const sql = connect(url);
await migrate(sql);

const app = await buildApp({
  sql,
  secureCookies: process.env.NODE_ENV === 'production',
  webRoot: fileURLToPath(new URL('../web/', import.meta.url)),
});
await app.listen({ port, host: '0.0.0.0' });
console.log(`Taskboard is listening on http://localhost:${port}`);

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, async () => {
    await app.close();
    await sql.end({ timeout: 5 });
    process.exit(0);
  });
}
