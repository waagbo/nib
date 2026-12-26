import type { FastifyInstance } from 'fastify';
import pg from 'pg';
import type { LoginBody, SignupBody, User } from '../shared/api.js';
import { transaction } from './db.js';
import { HttpError } from './errors.js';
import { cleanText, stringBody } from './input.js';
import { withLoginLimit } from './loginLimit.js';
import { hashPassword, verifyPassword } from './passwords.js';
import { withoutPort } from './proxy.js';
import { createSession, endSession, requireSession, setSessionCookie } from './sessions.js';

const loginSchema = stringBody('email', 'password');
const signupSchema = stringBody('name', 'email', 'password');
// Schema lengths count characters, not UTF-16 units.
Object.assign(signupSchema.properties.password!, { minLength: 8, maxLength: 128 });

export function accountRoutes(app: FastifyInstance, db: pg.Pool, now: () => Date) {
  app.post<{ Body: SignupBody }>('/api/signup', { schema: { body: signupSchema } }, async (request, reply) => {
    const name = cleanText(request.body.name, 'name', 100);
    const email = cleanText(request.body.email, 'email', 254);
    if (!/^[^\s@]+@[^\s@]+$/.test(email)) throw new HttpError(400, 'email is not an email address');
    const passwordHash = await hashPassword(request.body.password);

    // Without a transaction, a failure can leave a user whose email is then taken.
    const { user, token } = await transaction(db, async (client) => {
      const user = await insertUser(client, name, email, passwordHash);
      return { user, token: await createSession(client, user.id, now()) };
    });
    setSessionCookie(token, request, reply);
    return reply.code(201).send(user);
  });

  app.post<{ Body: LoginBody }>('/api/login', { schema: { body: loginSchema } }, async (request, reply) => {
    const email = cleanText(request.body.email, 'email', 254);
    const user = await withLoginLimit(db, email, withoutPort(request.ip), now(), () =>
      findByPassword(db, email, request.body.password),
    );
    if (!user) throw new HttpError(401, 'wrong email or password');

    setSessionCookie(await createSession(db, user.id, now()), request, reply);
    return user;
  });

  app.post('/api/logout', { onRequest: requireSession(db, now) }, async (request, reply) => {
    await endSession(db, request, reply);
    return reply.code(204).send();
  });

  app.get('/api/me', { onRequest: requireSession(db, now) }, async (request) => request.user);
}

/** The user with this email and password, or `undefined`. */
async function findByPassword(db: pg.Pool, email: string, password: string): Promise<User | undefined> {
  const { rows } = await db.query<User & { passwordHash: string }>(
    `SELECT id, name, email, password_hash AS "passwordHash" FROM users WHERE lower(email) = lower($1)`,
    [email],
  );
  const found = rows[0];
  if (!(await verifyPassword(password, found?.passwordHash)) || !found) return undefined;
  return { id: found.id, name: found.name, email: found.email };
}

async function insertUser(db: pg.PoolClient, name: string, email: string, passwordHash: string) {
  try {
    const { rows } = await db.query<User>(
      'INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3) RETURNING id, name, email',
      [name, email, passwordHash],
    );
    return rows[0]!;
  } catch (error) {
    if (error instanceof pg.DatabaseError && error.constraint === 'users_email_key') {
      throw new HttpError(409, 'a user with that email already exists');
    }
    throw error;
  }
}
