import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import cookie from '@fastify/cookie';
import fastifyStatic from '@fastify/static';
import Fastify, { type FastifyError } from 'fastify';
import type { Db } from './db.js';
import { authRoutes } from './routes/auth.js';
import { boardRoutes } from './routes/boards.js';
import { cardRoutes } from './routes/cards.js';
import { listRoutes } from './routes/lists.js';

// A host's proxy connects from a private address; a stranger on the internet
// does not, so their X-Forwarded-For is ignored.
const PRIVATE_NETWORKS = 'loopback,linklocal,uniquelocal';

export interface AppOptions {
  db: Db;
  /** The addresses a proxy in front of the server may connect from. */
  trustProxy?: string;
  logger?: boolean;
}

const WEB = fileURLToPath(new URL('../web/', import.meta.url));

export async function buildApp({ db, trustProxy = PRIVATE_NETWORKS, logger = false }: AppOptions) {
  const app = Fastify({ logger, trustProxy: trustProxy || false, bodyLimit: 100 * 1024 });

  // JSON only: a form on another site cannot send it.
  app.removeContentTypeParser('text/plain');
  await app.register(cookie);

  app.addHook('onRequest', async (request, reply) => {
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('Referrer-Policy', 'same-origin');
    reply.header(
      'Content-Security-Policy',
      "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
    );
    if (request.url.startsWith('/api/')) reply.header('Cache-Control', 'no-store');
  });

  app.setErrorHandler((error: FastifyError, request, reply) => {
    const status = error.statusCode ?? 500;
    if (status >= 500) {
      request.log.error(error);
      if (!logger) console.error(error);
      return reply.code(500).send({ error: 'Something went wrong' });
    }
    const message = status === 415 ? 'Send JSON' : error.message;
    return reply.code(status).send({ error: message });
  });

  await app.register(authRoutes, { db });
  await app.register(boardRoutes, { db });
  await app.register(listRoutes, { db });
  await app.register(cardRoutes, { db });

  const hasWeb = existsSync(WEB);
  if (hasWeb) await app.register(fastifyStatic, { root: WEB });

  app.setNotFoundHandler((request, reply) => {
    // Any other address is a screen of the app, which the browser code draws.
    const isPage = request.method === 'GET' && !/^\/(api|assets)(\/|\?|$)/.test(request.url);
    if (hasWeb && isPage) return reply.sendFile('index.html');
    return reply.code(404).send({ error: 'Not found' });
  });

  return app;
}
