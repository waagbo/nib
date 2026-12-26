import { existsSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { fileURLToPath } from 'node:url';
import fastifyCookie from '@fastify/cookie';
import fastifyStatic from '@fastify/static';
import Fastify, { type FastifyError } from 'fastify';
import { accountRoutes } from './accounts.js';
import { boardRoutes } from './boards.js';
import { migrate, openDatabase } from './db.js';
import { HttpError } from './errors.js';

const RETRY_MS = 1_000;
const WEB_ROOT = fileURLToPath(new URL('../../dist/web/', import.meta.url));

export interface RunningServer {
  url: string;
  /** Resolves once the tables are prepared. Until then the API answers 503. */
  ready: Promise<void>;
  close(): Promise<void>;
}

export async function startServer(options: { databaseUrl: string; port: number }): Promise<RunningServer> {
  const db = openDatabase(options.databaseUrl);
  const app = Fastify({ logger: { level: 'error' }, forceCloseConnections: true });
  let prepared = false;
  let closed = false;

  app.removeContentTypeParser('text/plain');
  await app.register(fastifyCookie);

  app.addHook('onRequest', async (request, reply) => {
    reply.headers({
      'content-security-policy':
        "default-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; object-src 'none'",
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'same-origin',
    });
    // The route that matched, so that another spelling of the path is treated the same.
    if ((request.routeOptions.url ?? request.url).startsWith('/api/')) {
      reply.header('cache-control', 'no-store');
      if (!prepared) throw new HttpError(503, 'The database is not available. Try again in a moment.');
    }
  });

  app.setErrorHandler<FastifyError>((error, request, reply) => {
    if (error.code === 'FST_ERR_CTP_INVALID_MEDIA_TYPE') {
      return reply.code(415).send({ error: 'The request body must be JSON.' });
    }
    if (error instanceof HttpError) {
      if (error.status >= 500) request.log.error(error.cause ?? error);
      return reply.code(error.status).send({ error: error.message });
    }
    if (error.statusCode && error.statusCode < 500) {
      return reply.code(error.statusCode).send({ error: error.message });
    }
    request.log.error(error);
    return reply.code(500).send({ error: 'Something went wrong on the server.' });
  });

  const hasWebApp = existsSync(WEB_ROOT);
  if (hasWebApp) await app.register(fastifyStatic, { root: WEB_ROOT, wildcard: false });
  app.setNotFoundHandler((request, reply) => {
    // The web app reads the path itself, so a reload on /boards/… gets the page.
    if (hasWebApp && request.method === 'GET' && !request.url.startsWith('/api/')) {
      return reply.sendFile('index.html');
    }
    return reply.code(404).send({ error: 'Not found.' });
  });

  accountRoutes(app, db);
  boardRoutes(app, db);

  await app.listen({ port: options.port, host: '0.0.0.0' });

  let retry: NodeJS.Timeout | undefined;
  const ready = new Promise<void>((resolve) => {
    const attempt = async () => {
      try {
        await migrate(options.databaseUrl);
        prepared = true;
        resolve();
      } catch (error) {
        app.log.error(error, 'Could not prepare the tables. Trying again.');
        if (!closed) retry = setTimeout(attempt, RETRY_MS);
      }
    };
    void attempt();
  });

  return {
    url: `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`,
    ready,
    async close() {
      closed = true;
      clearTimeout(retry);
      await app.close();
      await db.close();
    },
  };
}
