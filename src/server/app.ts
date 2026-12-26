import type { Server } from 'node:http';
import { fileURLToPath } from 'node:url';
import express from 'express';
import type pg from 'pg';
import { publicRoutes, sessionRoutes } from './accounts.js';
import { boardRoutes } from './boards.js';
import { cardRoutes } from './cards.js';
import { listRoutes } from './lists.js';
import { createPool, migrate } from './db.js';
import { errorHandler, notFound } from './errors.js';
import { sameOriginOnly, securityHeaders } from './security.js';
import { requireUser } from './sessions.js';

/** The built user interface. */
const web = fileURLToPath(new URL('../../dist/web/', import.meta.url));

export type AppOptions = {
  databaseUrl: string;
  port: number;
  loginAttemptLimit?: number;
  now?: () => Date;
};
export type Context = { pool: pg.Pool; now: () => Date; loginAttemptLimit: number };

export async function startApp(options: AppOptions): Promise<{ server: Server; stop: () => Promise<void> }> {
  const pool = createPool(options.databaseUrl);
  try {
    await migrate(pool);
  } catch (error) {
    await pool.end();
    throw error;
  }
  const context: Context = { pool, now: options.now ?? (() => new Date()), loginAttemptLimit: options.loginAttemptLimit ?? 10 };

  const app = express();
  app.disable('x-powered-by');
  app.use(securityHeaders);

  // A description of 10,000 characters can take 120 kB when every character is escaped.
  const json = express.json({ limit: '200kb' });
  const api = express.Router();
  api.use((_request, response, next) => {
    response.set('Cache-Control', 'no-store');
    next();
  });
  api.use(sameOriginOnly);
  api.use(publicRoutes(context, json));
  api.use(requireUser(context), json);
  api.use(sessionRoutes(context));
  api.use(boardRoutes(context));
  api.use(listRoutes(context));
  api.use(cardRoutes(context));
  api.use(() => {
    throw notFound();
  });
  app.use('/api', api);

  app.use(express.static(web));
  // Every other page address is the single-page app's to show.
  app.get('/{*path}', (request, response) => {
    if (request.path.includes('.')) throw notFound();
    response.sendFile('index.html', { root: web });
  });
  app.use(() => {
    throw notFound();
  });
  app.use(errorHandler);

  const server = app.listen(options.port);
  await new Promise<void>((resolve, reject) => server.once('listening', resolve).once('error', reject));
  return {
    server,
    async stop() {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
      await pool.end();
    },
  };
}
