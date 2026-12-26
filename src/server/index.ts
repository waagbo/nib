import type { AddressInfo } from 'node:net';
import { startApp } from './app.js';

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

/** A whole number from the environment, or the default when it is not set. */
function setting(name: string, fallback: number, min: number, max: number): number {
  const value = process.env[name];
  if (value === undefined || value === '') return fallback;
  const number = /^\d+$/.test(value) ? Number(value) : NaN;
  if (!(number >= min && number <= max)) fail(`${name} must be a whole number from ${min} to ${max}, not "${value}"`);
  return number;
}

const databaseUrl = process.env.DATABASE_URL || fail('DATABASE_URL is not set. Give the address of a PostgreSQL database.');
const port = setting('PORT', 3000, 0, 65535);
const loginAttemptLimit = setting('LOGIN_ATTEMPT_LIMIT', 10, 1, 1_000_000);

const app = await startApp({ databaseUrl, port, loginAttemptLimit }).catch((error: NodeJS.ErrnoException) => {
  if (error.code === 'EADDRINUSE') fail(`Port ${port} is already in use`);
  fail(`Cannot reach the database, or prepare its tables: ${error.message || error.code}`);
});
console.log(`Taskboard is listening on port ${(app.server.address() as AddressInfo).port}`);

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    void app.stop().then(() => process.exit(0));
  });
}
