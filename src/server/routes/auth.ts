import type { FastifyInstance } from 'fastify';
import type { User } from '../../shared/types.js';
import type { Db } from '../db.js';
import { HttpError } from '../errors.js';
import * as input from '../input.js';
import { Limiter } from '../limiter.js';
import { hashPassword, verifyPassword } from '../passwords.js';
import { endSession, requireUser, startSession } from '../sessions.js';

const MINUTE = 60_000;

export async function authRoutes(app: FastifyInstance, { db }: { db: Db }) {
  const failedLogins = new Limiter(10, 15 * MINUTE);
  const signups = new Limiter(10, 60 * MINUTE);
  // Checked when no account has the email, so both answers take as long.
  const nobody = await hashPassword('no account has this password');

  app.post('/api/signup', async (request, reply) => {
    const body = input.object(request.body);
    const name = input.name(body.name);
    const email = input.email(body.email);
    const password = input.newPassword(body.password);
    if (!signups.take(request.ip)) {
      throw new HttpError(429, 'Too many sign-ups from your address. Try again later.');
    }

    const { rows } = await db.query<User>(
      `INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3)
       ON CONFLICT (email) DO NOTHING RETURNING id, name, email`,
      [name, email, await hashPassword(password)],
    );
    if (!rows[0]) throw new HttpError(409, 'An account with that email already exists');
    await startSession(db, request, reply, rows[0].id);
    return reply.code(201).send(rows[0]);
  });

  app.post('/api/login', async (request, reply) => {
    const body = input.object(request.body);
    const email = input.email(body.email);
    const password = input.password(body.password);
    const giveBack = failedLogins.take(`${request.ip} ${email}`);
    if (!giveBack) {
      throw new HttpError(429, 'Too many failed logins. Try again in 15 minutes.');
    }

    const { rows } = await db.query<User & { password_hash: string }>(
      'SELECT id, name, email, password_hash FROM users WHERE email = $1',
      [email],
    );
    const user = rows[0];
    const correct = await verifyPassword(password, user?.password_hash ?? nobody);
    if (!user || !correct) throw new HttpError(401, 'Wrong email or password');

    giveBack();
    await startSession(db, request, reply, user.id);
    return { id: user.id, name: user.name, email: user.email };
  });

  app.post('/api/logout', async (request, reply) => {
    await endSession(db, request, reply);
    return reply.code(204).send();
  });

  app.get('/api/me', (request) => requireUser(db, request));
}
