import fastifyCookie from '@fastify/cookie';
import fastifyStatic from '@fastify/static';
import Fastify, { type FastifyError, type FastifyInstance } from 'fastify';
import { Accounts } from './accounts.js';
import { api } from './api.js';
import { Boards } from './boards.js';
import { Database } from './db.js';
import { AppError } from './errors.js';

export interface AppOptions {
  databaseUrl: string;
  /** The directory of the built web app. Left out, only the API is served. */
  webRoot?: string;
}

const PREPARE_RETRY_MS = 1000;
/** How long a whole request, body included, may take to arrive. As long as the browser waits. */
const REQUEST_TIMEOUT_MS = 10_000;

export function buildApp({ databaseUrl, webRoot }: AppOptions): FastifyInstance {
  const app = Fastify({
    ajv: { customOptions: { coerceTypes: false, removeAdditional: false } },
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
    const message = status >= 500 && !(error instanceof AppError) ? 'Something went wrong' : error.message;
    return reply.code(status).send({ error: message });
  });

  app.register(fastifyCookie);
  const accounts = new Accounts(db);
  app.register(api, { prefix: '/api', accounts, boards: new Boards(db, accounts) });

  if (webRoot) app.register(fastifyStatic, { root: webRoot });
  app.setNotFoundHandler((request, reply) => {
    // Every other address is a screen of the web app.
    if (webRoot && request.method === 'GET') return reply.sendFile('index.html');
    return reply.code(404).send({ error: 'Not found' });
  });

  return app;
}
