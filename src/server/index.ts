import { fileURLToPath } from 'node:url';
import { buildApp } from './app.js';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error('DATABASE_URL is not set');
  process.exit(1);
}
const port = Number(process.env.PORT || 3000);

const app = await buildApp({
  databaseUrl,
  webRoot: fileURLToPath(new URL('../web', import.meta.url)),
  logger: true,
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    // Requests under way get a moment to finish. A connection a browser opened and has not
    // used yet is not idle to Node, and would otherwise hold the process for a minute.
    setTimeout(() => app.server.closeAllConnections(), 2000).unref();
    void app.close();
  });
}

await app.listen({ port, host: '0.0.0.0' });
