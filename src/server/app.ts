import { existsSync } from 'node:fs';
import fastifyCookie from '@fastify/cookie';
import fastifyStatic from '@fastify/static';
import Fastify, { type FastifyError } from 'fastify';
import type { Db } from './db.js';
import { authRoutes } from './routes/auth.js';
import { boardRoutes } from './routes/boards.js';
import { cardRoutes } from './routes/cards.js';
import { listRoutes } from './routes/lists.js';

export interface AppOptions {
  db: Db;
  /** The folder with the built user interface. */
  webRoot?: string;
  /** How many proxies in front of the server add to X-Forwarded-For. */
  trustProxy?: number;
  now?: () => number;
  logger?: boolean;
}

export async function buildApp({ db, webRoot, trustProxy = 0, now = Date.now, logger = false }: AppOptions) {
  const app = Fastify({
    logger,
    // Believes that many entries at the end of X-Forwarded-For, one for each proxy.
    trustProxy: trustProxy > 0 ? (_address: string, hop: number) => hop < trustProxy : false,
    forceCloseConnections: true,
  });

  // JSON only. A form on another site cannot send it.
  const parseJson = app.getDefaultJsonParser('error', 'error');
  app.removeAllContentTypeParsers();
  app.addContentTypeParser('application/json', { parseAs: 'string' }, parseJson);

  app.addHook('onRequest', async (request, reply) => {
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('Referrer-Policy', 'same-origin');
    reply.header(
      'Content-Security-Policy',
      "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'",
    );
    if (request.url.startsWith('/api/')) reply.header('Cache-Control', 'no-store');
  });

  app.setErrorHandler((error: FastifyError, request, reply) => {
    const status = error.statusCode ?? 500;
    if (status >= 500) {
      request.log.error(error);
      return reply.code(500).send({ error: 'Something went wrong on the server' });
    }
    return reply.code(status).send({ error: error.message });
  });

  await app.register(fastifyCookie);
  await app.register(authRoutes, { db, now });
  await app.register(boardRoutes, { db });
  await app.register(listRoutes, { db });
  await app.register(cardRoutes, { db });

  const servesWeb = webRoot !== undefined && existsSync(webRoot);
  if (servesWeb) await app.register(fastifyStatic, { root: webRoot });

  app.setNotFoundHandler((request, reply) => {
    // The single-page app picks the screen from the address.
    if (servesWeb && request.method === 'GET' && !/^\/(api|assets)\//.test(request.url)) {
      return reply.sendFile('index.html');
    }
    return reply.code(404).send({ error: 'Not found' });
  });

  return app;
}
