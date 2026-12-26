import type { FastifyInstance } from 'fastify';
import { LIMITS, type User } from '../../shared/types.js';
import type { Db } from '../db.js';
import { HttpError } from '../errors.js';
import * as input from '../input.js';
import { Limiter } from '../limiter.js';
import { hashPassword, verifyPassword } from '../password.js';
import { clearSessionCookie, endSession, requireUser, startSession } from '../sessions.js';

const MINUTE = 60_000;

export async function authRoutes(app: FastifyInstance, { db, now }: { db: Db; now: () => number }) {
  const failedLogins = new Limiter(10, 15 * MINUTE, now);
  const signups = new Limiter(20, 60 * MINUTE, now);
  // Checked when no account has the email, so both cases take as long.
  const noAccount = await hashPassword('no account');

  app.post('/api/signup', async (request, reply) => {
    const body = input.object(request.body);
    const name = input.line(body.name, 'Name', LIMITS.name);
    const email = input.email(body.email);
    const password = input.password(body.password);
    if ([...password].length < LIMITS.passwordMin) {
      throw new HttpError(400, `Password must have at least ${LIMITS.passwordMin} characters`);
    }
    if (!signups.take(request.ip)) throw new HttpError(429, 'Too many sign-ups. Try again later');

    const { rows } = await db.query<User>(
      `INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3)
       ON CONFLICT DO NOTHING RETURNING id, name, email`,
      [name, email, await hashPassword(password)],
    );
    if (!rows[0]) throw new HttpError(409, 'That email already has an account');
    await startSession(db, request, reply, rows[0].id);
    reply.code(201);
    return rows[0];
  });

  app.post('/api/login', async (request, reply) => {
    const body = input.object(request.body);
    const email = input.email(body.email);
    const password = input.password(body.password);
    // The database says which spellings are one email, so it also names the count.
    // JavaScript lowercases some letters differently.
    const { rows } = await db.query<User & { key: string; hash: string }>(
      `SELECT lower($1) AS key, u.id, u.name, u.email, u.password_hash AS hash
       FROM (VALUES (1)) AS one LEFT JOIN users u ON lower(u.email) = lower($1)`,
      [email],
    );
    const attempt = failedLogins.take(`${request.ip} ${rows[0].key}`);
    if (!attempt) throw new HttpError(429, 'Too many failed logins. Try again in a while');

    const user = rows[0].id === null ? undefined : rows[0];
    const matches = await verifyPassword(password, user?.hash ?? noAccount);
    if (!user || !matches) throw new HttpError(401, 'Wrong email or password');
    attempt();
    await startSession(db, request, reply, user.id);
    return { id: user.id, name: user.name, email: user.email };
  });

  app.post('/api/logout', async (request, reply) => {
    await endSession(db, request);
    clearSessionCookie(request, reply);
    return reply.code(204).send();
  });

  app.get('/api/me', (request) => requireUser(db, request));
}
