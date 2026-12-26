import express, { Router } from 'express';
import type { User } from '../shared/types.js';
import type { Context } from './app.js';
import { countAttempt } from './attempts.js';
import { transaction } from './db.js';
import { HttpError } from './errors.js';
import { hashPassword, passwordMatches } from './passwords.js';
import { endSession, startSession } from './sessions.js';
import { email, label, normalEmail, object, text } from './validate.js';

/** What anyone may ask for without a login. */
export function publicRoutes(context: Context, json: express.RequestHandler): Router {
  const router = Router();
  // An unknown email costs as much time as a wrong password.
  const nobody = hashPassword('nobody');

  router.post('/signup', json, async (request, response) => {
    const body = object(request.body);
    const name = label(body.name, 'Name', 100);
    const address = email(body.email);
    const password = text(body.password, 'Password', 8, 200);
    const hash = await hashPassword(password);
    // The account and its login are saved together: a signup that fails can be tried again.
    const user = await transaction(context.pool, async (client) => {
      const { rows } = await client.query<User>(
        `INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3)
         ON CONFLICT (email) DO NOTHING RETURNING id, name, email`,
        [name, address, hash],
      );
      if (!rows[0]) throw new HttpError(409, 'There is already an account with this email');
      await startSession({ ...context, pool: client }, request, response, rows[0].id);
      return rows[0];
    });
    response.status(201).json(user);
  });

  router.post('/login', json, async (request, response) => {
    const body = object(request.body);
    const wrong = new HttpError(401, 'Wrong email or password');
    const address = typeof body.email === 'string' ? normalEmail(body.email) : '';
    const password = typeof body.password === 'string' ? body.password : '';
    // No account can have these, so they need no counting.
    if (!address || [...address].length > 254 || address.includes('\0') || password.length > 400) throw wrong;

    const succeeded = await countAttempt(context, address);
    const { rows } = await context.pool.query<User & { password_hash: string }>('SELECT * FROM users WHERE email = $1', [address]);
    const user = rows[0];
    const matches = await passwordMatches(password, user?.password_hash ?? (await nobody));
    if (!user || !matches) throw wrong;
    await succeeded();
    await startSession(context, request, response, user.id);
    response.json({ id: user.id, name: user.name, email: user.email } satisfies User);
  });

  return router;
}

export function sessionRoutes(context: Context): Router {
  const router = Router();

  router.get('/me', (_request, response) => {
    response.json(response.locals.user);
  });

  router.post('/logout', async (request, response) => {
    await endSession(context, request, response);
    response.status(204).end();
  });

  return router;
}
