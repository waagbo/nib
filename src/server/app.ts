import cookie from '@fastify/cookie';
import fastifyStatic from '@fastify/static';
import Fastify, { type FastifyError } from 'fastify';
import { accounts } from './accounts.js';
import { boards } from './boards.js';
import { openDatabase } from './db.js';

export async function buildApp(options: {
  databaseUrl: string;
  /** The folder of the built web app. */
  webRoot?: string;
  now?: () => Date;
}) {
  const db = await openDatabase(options.databaseUrl);
  // The API takes exact types: a number is not a name.
  const app = Fastify({ ajv: { customOptions: { coerceTypes: false } } });
  app.addHook('onClose', () => db.destroy());
  app.removeContentTypeParser('text/plain');
  await app.register(cookie);

  app.setErrorHandler((error: FastifyError, _request, reply) => {
    const status = error.statusCode ?? 500;
    if (status >= 500) console.error(error);
    reply.code(status).send({ error: status >= 500 ? 'something went wrong' : error.message });
  });
  const { webRoot } = options;
  if (webRoot) await app.register(fastifyStatic, { root: webRoot });
  app.setNotFoundHandler((request, reply) => {
    // The web app has its own addresses, such as /boards/1. Each one gets the same page.
    const page = webRoot && request.method === 'GET' && !request.url.startsWith('/api/')
      && request.headers.accept?.includes('text/html');
    return page ? reply.sendFile('index.html') : reply.code(404).send({ error: 'not found' });
  });

  const { requireUser } = accounts(app, db, options.now ?? (() => new Date()));
  boards(app, db, requireUser);

  return app;
}
