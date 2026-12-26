import { fileURLToPath } from 'node:url';
import express from 'express';
import { api } from './api.js';
import { createPool, prepareSchema } from './db.js';

const { DATABASE_URL, PORT } = process.env;
if (!DATABASE_URL) {
  console.error('Set DATABASE_URL, e.g. postgres://user:password@localhost:5432/taskboard');
  process.exit(1);
}

const pool = createPool(DATABASE_URL);
await prepareSchema(pool);

const app = express();
app.disable('x-powered-by');
app.use((_req, res, next) => {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'same-origin',
  });
  next();
});
app.use('/api', api(pool));

const client = fileURLToPath(new URL('../client', import.meta.url));
app.use(express.static(client));
// Every other page address is handled by the browser code.
app.get('/{*path}', (req, res, next) => {
  if (req.path.startsWith('/assets/')) return next();
  res.sendFile('index.html', { root: client });
});

const server = app.listen(Number(PORT || 3000), (err) => {
  if (err) {
    console.error(err.message);
    process.exit(1);
  }
  const address = server.address();
  console.log(`Taskboard listening on port ${typeof address === 'object' ? address?.port : PORT}`);
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    server.close(() => void pool.end().then(() => process.exit(0)));
    server.closeAllConnections();
  });
}
