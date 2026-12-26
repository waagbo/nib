import path from 'node:path';
import express, { Router, type ErrorRequestHandler } from 'express';
import { authRoutes, requireUser } from './auth.js';
import { boardRoutes } from './boards.js';
import { cardRoutes } from './cards.js';
import type { Db } from './db.js';
import { HttpError } from './errors.js';
import { listRoutes } from './lists.js';

const handleError: ErrorRequestHandler = (error, _req, res, next) => {
  if (res.headersSent) return next(error);
  if (error instanceof HttpError) {
    res.status(error.status).json({ error: error.message });
  } else if (typeof error.status === 'number' && error.status < 500) {
    // From the body parser: broken JSON, or a body that is too large.
    res.status(error.status).json({ error: 'The request could not be read' });
  } else {
    console.error(error);
    res.status(500).json({ error: 'Something went wrong on the server' });
  }
};

export function createApp(db: Db, clientDir: string): express.Express {
  const app = express();
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.set({
      'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'",
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'same-origin',
    });
    next();
  });

  const api = Router();
  api.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  api.use(express.json({ limit: '100kb' }));
  api.use(authRoutes(db));
  // Everything below needs a logged-in user.
  api.use(requireUser(db), boardRoutes(db), listRoutes(db), cardRoutes(db));
  api.use(() => {
    throw new HttpError(404, 'No such address in the API');
  });
  app.use('/api', api);

  app.use(express.static(clientDir));
  // Any other address is a screen of the user interface.
  app.get('/{*path}', (_req, res) => {
    res.sendFile(path.join(clientDir, 'index.html'));
  });
  app.use(handleError);
  return app;
}
