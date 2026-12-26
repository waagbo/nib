import fastifyCookie from '@fastify/cookie';
import fastifyStatic from '@fastify/static';
import path from 'node:path';
import Fastify, { type FastifyError, type FastifyInstance } from 'fastify';
import { Accounts } from './accounts.js';
import { api } from './api.js';
import { Boards } from './boards.js';
import { Database } from './db.js';
import { AppError } from './errors.js';
import { securityHeaders, webPage } from './security.js';

export interface AppOptions {
  databaseUrl: string;
  /** The directory of the built web app. Left out, only the API is served. */
  webRoot?: string;
  /** True behind a proxy that provides HTTPS: exactly one proxy is believed about the visitor. */
  trustProxy?: boolean;
}

const PREPARE_RETRY_MS = 1000;
const BODY_LIMIT_BYTES = 64 * 1024;
/** How long a whole request, body included, may take to arrive. As long as the browser waits. */
const REQUEST_TIMEOUT_MS = 10_000;

export function buildApp({ databaseUrl, webRoot, trustProxy = false }: AppOptions): FastifyInstance {
  const app = Fastify({
    // The connecting peer is the proxy, and what it saw is the last entry of each forwarding header.
    // A function, as Fastify trusts nobody when it is given a number of hops.
    trustProxy: trustProxy && ((_address: string, hop: number) => hop === 0),
    ajv: { customOptions: { coerceTypes: false, removeAdditional: false } },
    bodyLimit: BODY_LIMIT_BYTES,
    forceCloseConnections: true,
    requestTimeout: REQUEST_TIMEOUT_MS,
    http: {
      // Node swaps the two limits when this one is the longer, and its default is 60 seconds.
      headersTimeout: REQUEST_TIMEOUT_MS,
      // Node looks for overdue requests only this often; its default is 30 seconds.
      connectionsCheckingInterval: 1000,
    },
  });
  const db = new Database(databaseUrl);

  // Prepare the tables as soon as the database answers, without waiting for a request.
  let retry: NodeJS.Timeout | undefined;
  let closing = false;
  let reported = false;
  const prepare = () =>
    db.prepare().catch((error: unknown) => {
      if (closing) return;
      if (!reported) console.error('Cannot prepare the database yet; still trying.', error);
      reported = true;
      retry = setTimeout(prepare, PREPARE_RETRY_MS);
    });
  void prepare();
  app.addHook('onClose', async () => {
    closing = true;
    clearTimeout(retry);
    await db.close();
  });

  app.setErrorHandler((error: FastifyError | AppError, request, reply) => {
    const status = error instanceof AppError ? error.status : (error.statusCode ?? 500);
    if (status >= 500) console.error(`${request.method} ${request.url}`, error);
    if (error instanceof AppError) reply.headers(error.headers);
    const message = status >= 500 && !(error instanceof AppError) ? 'Something went wrong' : error.message;
    return reply.code(status).send({ error: message });
  });

  // On the server itself: Fastify answers some requests, such as an unreadable address, without its hooks.
  const headers = Object.entries(securityHeaders());
  app.server.prependListener('request', (_, response) => {
    for (const [name, value] of headers) response.setHeader(name, value);
  });
  // Only JSON is read; Fastify would read plain text too. Any other body gets 415.
  app.removeContentTypeParser('text/plain');

  app.register(fastifyCookie);
  const accounts = new Accounts(db);
  app.register(api, { prefix: '/api', accounts, boards: new Boards(db, accounts) });

  // Only the assets are served as files: the page itself needs a nonce on each load.
  if (webRoot) app.register(fastifyStatic, { root: path.join(webRoot, 'assets'), prefix: '/assets/' });
  const page = webRoot === undefined ? undefined : webPage(webRoot);
  app.setNotFoundHandler((request, reply) => {
    // Every other address is a screen of the web app.
    if (page && (request.method === 'GET' || request.method === 'HEAD')) return page(reply);
    return reply.code(404).send({ error: 'Not found' });
  });

  return app;
}
