import { existsSync } from 'node:fs';
import type { AddressInfo, Socket } from 'node:net';
import { fileURLToPath } from 'node:url';
import fastifyCookie from '@fastify/cookie';
import fastifyStatic from '@fastify/static';
import Fastify, { type FastifyError, type FastifyReply } from 'fastify';
import { accountRoutes } from './accounts.js';
import { boardRoutes } from './boards.js';
import { migrate, openDatabase } from './db.js';
import { DatabaseUnavailable, HttpError } from './errors.js';
import { DEFAULT_LOGIN_FAILURE_LIMIT } from './loginLimit.js';

const RETRY_MS = 1_000;
/** How long a request may take to arrive, headers and body. */
const ARRIVAL_DEADLINE_MS = 10_000;
const WEB_ROOT = fileURLToPath(new URL('../../dist/web/', import.meta.url));

export interface RunningServer {
  url: string;
  /** Resolves once the tables are prepared. Until then the API answers 503. */
  ready: Promise<void>;
  close(): Promise<void>;
}

const SECURITY_HEADERS = {
  'content-security-policy':
    "default-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; object-src 'none'",
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'same-origin',
};

/** Answers a request that never became one, such as one that did not arrive in time. */
function refuseUnread(error: Error & { code?: string }, socket: Socket) {
  if (error.code !== 'ECONNRESET' && socket.writable) {
    const [status, message] =
      error.code === 'ERR_HTTP_REQUEST_TIMEOUT'
        ? ['408 Request Timeout', 'The request took too long to arrive.']
        : error.code === 'HPE_HEADER_OVERFLOW'
          ? ['431 Request Header Fields Too Large', 'The request headers are too large.']
          : ['400 Bad Request', 'The request could not be read.'];
    const body = JSON.stringify({ error: message });
    socket.write(
      `HTTP/1.1 ${status}\r\nContent-Type: application/json\r\nContent-Length: ${Buffer.byteLength(body)}\r\nConnection: close\r\n\r\n${body}`,
    );
  }
  socket.destroy(error);
}

export interface ServerOptions {
  databaseUrl: string;
  port: number;
  /** Failed logins allowed in 15 minutes for one email and address. */
  loginFailureLimit?: number;
  /** A reverse proxy stands in front: take the client's address and HTTPS from its headers. */
  trustProxy?: boolean;
}

export async function startServer(options: ServerOptions): Promise<RunningServer> {
  const db = openDatabase(options.databaseUrl);
  const app = Fastify({
    logger: { level: 'error' },
    forceCloseConnections: true,
    // Only the proxy itself, the nearest hop, is believed. What a sender claimed before it is not.
    trustProxy: options.trustProxy ? (_address: string, hop: number) => hop === 0 : false,
    requestTimeout: ARRIVAL_DEADLINE_MS,
    // Node looks for late requests only every 30 seconds unless told otherwise.
    http: { headersTimeout: ARRIVAL_DEADLINE_MS, connectionsCheckingInterval: 1_000 },
    clientErrorHandler: refuseUnread,
    // A path the router cannot read gets no hooks, so it is answered in full here.
    frameworkErrors: (error, _request, reply) => {
      void (reply as FastifyReply)
        .headers(SECURITY_HEADERS)
        .code(error.statusCode ?? 400)
        .send({ error: 'That address cannot be read.' });
    },
  });
  let prepared = false;
  let closed = false;

  app.removeContentTypeParser('text/plain');
  await app.register(fastifyCookie);

  app.addHook('onRequest', async (request, reply) => {
    reply.headers(SECURITY_HEADERS);
    // The route that matched, so that another spelling of the path is treated the same.
    if ((request.routeOptions.url ?? request.url).startsWith('/api/')) {
      reply.header('cache-control', 'no-store');
      if (!prepared) throw new DatabaseUnavailable();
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

  accountRoutes(app, db, options.loginFailureLimit ?? DEFAULT_LOGIN_FAILURE_LIMIT);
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
