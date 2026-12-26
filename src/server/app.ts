import cookie from '@fastify/cookie';
import fastifyStatic from '@fastify/static';
import Fastify, { type FastifyError } from 'fastify';
import { accountRoutes } from './accounts.js';
import { boardRoutes } from './boards.js';
import { connect, migrate } from './db.js';

export interface AppOptions {
  databaseUrl: string;
  logger?: boolean;
  /** The directory with the built web app. */
  webRoot?: string;
  /**
   * The addresses of the HTTPS proxy, such as `loopback` or `10.0.0.0/8`, with
   * commas between them. Only these can tell the client address and the protocol.
   */
  trustProxy?: string;
  /** The clock for sessions and login limits. */
  now?: () => Date;
}

export async function buildApp({ databaseUrl, logger = false, webRoot, trustProxy, now = () => new Date() }: AppOptions) {
  const create = () => Fastify({
    logger,
    trustProxy: trustProxy ?? false,
    // A wrong type is an error. Do not change it into the correct type.
    ajv: { customOptions: { coerceTypes: false } },
  });
  let app: ReturnType<typeof create>;
  try {
    app = create();
  } catch (error) {
    // With no other setting from outside, only TRUST_PROXY can cause this.
    throw new Error(`TRUST_PROXY must be a list of IP addresses or ranges: ${(error as Error).message}`);
  }
  // The API accepts only JSON bodies, so a form on another site cannot send one.
  app.removeContentTypeParser('text/plain');

  app.setErrorHandler<FastifyError>((error, request, reply) => {
    const status = error.statusCode ?? 500;
    if (status >= 500) request.log.error(error);
    return reply.code(status).send({ error: status >= 500 ? 'something went wrong' : error.message });
  });
  app.setNotFoundHandler((request, reply) => {
    // The web app has its own pages, such as /boards/1. Each one starts from index.html.
    const isPage = request.method === 'GET' && !request.url.startsWith('/api/') && request.headers.accept?.includes('text/html');
    if (webRoot && isPage) return reply.sendFile('index.html');
    return reply.code(404).send({ error: 'not found' });
  });

  const db = connect(databaseUrl);
  app.addHook('onClose', () => db.end());
  try {
    await migrate(db);
  } catch (error) {
    await db.end();
    throw error;
  }

  await app.register(cookie);
  if (webRoot) await app.register(fastifyStatic, { root: webRoot });
  accountRoutes(app, db, now);
  // A scope of its own, so that the session hook applies only to these routes.
  await app.register(async (scope) => boardRoutes(scope, db, now));
  return app;
}
