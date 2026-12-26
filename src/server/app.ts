import cookie from '@fastify/cookie';
import staticFiles from '@fastify/static';
import Fastify, { type FastifyError, type FastifyInstance, type FastifyReply } from 'fastify';
import { accounts } from './accounts.js';
import { boards } from './boards.js';
import type { Sql } from './db.js';

export interface AppOptions {
  sql: Sql;
  /** Marks the session cookie `Secure`, for production behind HTTPS. */
  secureCookies?: boolean;
  /** The directory of the built web app, served for every path outside `/api`. */
  webRoot?: string;
}

export async function buildApp({ sql, secureCookies = false, webRoot }: AppOptions): Promise<FastifyInstance> {
  const app = Fastify({
    // Report a wrong type rather than converting it.
    ajv: { customOptions: { coerceTypes: false } },
    // Errors found before routing, such as a malformed URL.
    frameworkErrors: (error, _request, reply) => (reply as FastifyReply).code(error.statusCode ?? 400).send({ error: error.message }),
  });

  // Only JSON is accepted: another site can send plain text without asking first.
  app.removeContentTypeParser('text/plain');

  app.setErrorHandler((error: FastifyError, _request, reply) => {
    const status = error.statusCode ?? 500;
    if (status >= 500) console.error(error);
    return reply.code(status).send({ error: status >= 500 ? 'something went wrong' : error.message });
  });

  if (webRoot) await app.register(staticFiles, { root: webRoot });

  app.setNotFoundHandler((request, reply) => {
    const page = webRoot && request.method === 'GET' && !/^\/api(\/|\?|$)/.test(request.url);
    if (page) return reply.sendFile('index.html');
    return reply.code(404).send({ error: 'not found' });
  });

  await app.register(cookie);
  boards(app, sql, accounts(app, sql, secureCookies));

  return app;
}
