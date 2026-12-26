import { execSync } from 'node:child_process';
import { createDatabase } from '../support/database.js';
import { startServer } from '../support/server.js';

/** Builds the app and runs it on an empty database, the way the README says. */
export default async function globalSetup() {
  execSync('npm run build', { stdio: 'inherit' });
  const database = await createDatabase();
  const server = await startServer({ DATABASE_URL: database.url, PORT: process.env.E2E_PORT ?? '3100' });
  return async () => {
    await server.stop();
    await database.drop();
  };
}
