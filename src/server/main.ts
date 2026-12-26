import { fileURLToPath } from 'node:url';
import Fastify from 'fastify';
import { buildApp } from './app.js';
import { connect, migrate } from './db.js';
import { DEFAULT_RATE_LIMITS, type Limit } from './rate-limit.js';

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('DATABASE_URL is not set');
  process.exit(1);
}
const port = Number(process.env.PORT || 3000);

/** A whole number above 0 from the environment, or the default when it is not set. */
function setting(name: string, otherwise: number): number {
  const value = process.env[name];
  if (!value) return otherwise;
  if (!/^[1-9]\d{0,8}$/.test(value)) {
    console.error(`${name} must be a whole number above 0`);
    process.exit(1);
  }
  return Number(value);
}
/** A rate limit, each part of which can be set on its own. */
function limit(prefix: 'LOGIN' | 'SIGNUP', otherwise: Limit): Limit {
  return {
    max: setting(`${prefix}_LIMIT`, otherwise.max),
    windowSeconds: setting(`${prefix}_WINDOW_SECONDS`, otherwise.windowSeconds),
  };
}
const rateLimits = {
  login: limit('LOGIN', DEFAULT_RATE_LIMITS.login),
  signup: limit('SIGNUP', DEFAULT_RATE_LIMITS.signup),
};

// Tried on a server of its own, so that only a fault in this setting is blamed on it.
const trustProxy = process.env.TRUST_PROXY;
if (trustProxy) {
  try {
    Fastify({ trustProxy });
  } catch (error) {
    console.error(`TRUST_PROXY must list IP addresses or CIDR ranges: ${(error as Error).message}`);
    process.exit(1);
  }
}

const sql = connect(url);
await migrate(sql);

const app = await buildApp({
  sql,
  secureCookies: process.env.NODE_ENV === 'production',
  webRoot: fileURLToPath(new URL('../web/', import.meta.url)),
  rateLimits,
  trustProxy,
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
