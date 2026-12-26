import { fileURLToPath } from 'node:url';
import { buildApp } from './app.js';
import { createPool, migrate } from './db.js';

const { DATABASE_URL, PORT, TRUST_PROXY } = process.env;
if (!DATABASE_URL) {
  console.error('Set DATABASE_URL, such as postgres://user:password@localhost:5432/taskboard');
  process.exit(1);
}

const db = createPool(DATABASE_URL);
await migrate(db);

const app = await buildApp({
  db,
  // From dist/server/server to dist/web.
  webRoot: fileURLToPath(new URL('../../web', import.meta.url)),
  trustProxy: Number(TRUST_PROXY || 0),
  logger: true,
});
await app.listen({ port: Number(PORT || 3000), host: '0.0.0.0' });

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, async () => {
    await app.close();
    await db.end();
  });
}
