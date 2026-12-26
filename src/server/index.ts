import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';
import { connect, prepareTables } from './db.js';

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('Set DATABASE_URL to a PostgreSQL database, such as postgres://user:password@localhost:5432/taskboard');
  process.exit(1);
}
const port = Number(process.env.PORT || 3000);

const db = connect(url);
await prepareTables(db);

const app = createApp(db, fileURLToPath(new URL('../client', import.meta.url)));
const server = app.listen(port, (error) => {
  if (error) {
    console.error(`Could not listen on port ${port}: ${error.message}`);
    process.exit(1);
  }
  const address = server.address();
  const actual = typeof address === 'object' && address ? address.port : port;
  console.log(`Taskboard is listening on http://localhost:${actual}`);
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    server.close(() => void db.end());
    server.closeIdleConnections();
  });
}
