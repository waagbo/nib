import fastifyCookie from '@fastify/cookie';
import fastifyStatic from '@fastify/static';
import Fastify, { type FastifyError, type FastifyInstance } from 'fastify';
import { accountsRoutes } from './accounts/routes.js';
import { createSessions } from './accounts/sessions.js';
import { boardsRoutes } from './boards/routes.js';
import { openDatabase } from './db/database.js';
import { migrate } from './db/migrate.js';
import { HttpError } from './errors.js';
import { refuseNul } from './nul.js';
import { trimNames } from './schema.js';
import { inWords } from './validation.js';

export interface AppOptions {
  databaseUrl: string;
  /** Folder of the built web app. Left out, only the API is served. */
  webRoot?: string;
  logger?: boolean;
  /** The clock, in milliseconds. Tests move it forward. */
  now?: () => number;
}

export async function buildApp(options: AppOptions): Promise<FastifyInstance> {
  const { databaseUrl, webRoot, logger = false, now = Date.now } = options;

  const app = Fastify({
    logger,
    // Reject wrong types and unknown fields instead of silently converting or dropping them.
    ajv: { customOptions: { coerceTypes: false, removeAdditional: false } },
  });

  // Only JSON bodies are accepted, which with SameSite cookies covers cross-site request forgery.
  app.removeContentTypeParser('text/plain');

  app.addHook('preValidation', refuseNul);
  app.addHook('preValidation', trimNames);

  app.setErrorHandler((error: FastifyError, request, reply) => {
    const status = error instanceof HttpError ? error.statusCode : (error.statusCode ?? 500);
    if (status >= 500) {
      request.log.error(error);
      return reply.code(status).send({ error: 'something went wrong' });
    }
    return reply.code(status).send({ error: inWords(error) ?? error.message });
  });

  const db = openDatabase(databaseUrl, (error) => app.log.error(error));
  app.addHook('onClose', () => db.destroy());
  try {
    await migrate(db);
    await app.register(fastifyCookie);
    const sessions = createSessions(db, now);
    await app.register(accountsRoutes, { db, sessions, now });
    await app.register(boardsRoutes, { db, sessions });
    if (webRoot) await app.register(fastifyStatic, { root: webRoot });

    app.setNotFoundHandler((request, reply) => {
      // Any page address is the web app's to route.
      if (webRoot && request.method === 'GET' && !request.url.startsWith('/api/')) {
        return reply.sendFile('index.html');
      }
      return reply.code(404).send({ error: 'not found' });
    });
  } catch (error) {
    await app.close();
    throw error;
  }
  return app;
}
