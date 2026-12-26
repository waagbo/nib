import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { User } from '../../shared/api.js';
import type { Database } from '../db/database.js';
import { HttpError } from '../errors.js';
import { createLoginLimiter } from './loginLimiter.js';
import { hashPassword, verifyPassword } from './passwords.js';
import type { Sessions } from './sessions.js';

const text = (maxLength: number) => ({ type: 'string', maxLength, pattern: '\\S' });

const signupBody = {
  type: 'object',
  required: ['name', 'email', 'password'],
  additionalProperties: false,
  properties: {
    name: text(100),
    email: { type: 'string', maxLength: 254, pattern: '^\\s*[^\\s@]+@[^\\s@]+\\s*$' },
    password: { type: 'string', minLength: 8, maxLength: 1024 },
  },
};

const loginBody = {
  type: 'object',
  required: ['email', 'password'],
  additionalProperties: false,
  properties: {
    email: { type: 'string', maxLength: 254 },
    password: { type: 'string', maxLength: 1024 },
  },
};

interface LoginBody {
  email: string;
  password: string;
}

interface SignupBody {
  name: string;
  email: string;
  password: string;
}

export async function accountsRoutes(
  app: FastifyInstance,
  { db, sessions, now }: { db: Database; sessions: Sessions; now: () => number },
) {
  app.post<{ Body: SignupBody }>('/api/signup', { schema: { body: signupBody } }, async (request, reply) => {
    const { name, email, password } = request.body;
    const user: User | undefined = await db
      .insertInto('users')
      .values({ name: name.trim(), email: email.trim(), password_hash: await hashPassword(password) })
      .onConflict((conflict) => conflict.doNothing())
      .returning(['id', 'name', 'email'])
      .executeTakeFirst();
    if (!user) throw new HttpError(409, 'that email is already signed up');
    await sessions.start(request, reply, user.id);
    return reply.code(201).send(user);
  });

  const limiter = createLoginLimiter(now);
  // Checked when the email is unknown, so that both failures take the same time.
  const noUsersHash = hashPassword(randomUUID());

  app.post<{ Body: LoginBody }>('/api/login', { schema: { body: loginBody } }, async (request, reply) => {
    const { email, password } = request.body;
    const attempt = limiter.attempt(email, request.ip);
    if (!attempt) throw new HttpError(429, 'too many failed logins, try again later');
    const found = await db
      .selectFrom('users')
      .select(['id', 'name', 'email', 'password_hash'])
      .where((eb) => eb(eb.fn('lower', ['email']), '=', eb.fn('lower', [eb.val(email.trim())])))
      .executeTakeFirst();
    const matches = await verifyPassword(password, found?.password_hash ?? (await noUsersHash));
    if (!found || !matches) throw new HttpError(401, 'wrong email or password');
    attempt.succeeded();
    await sessions.start(request, reply, found.id);
    const user: User = { id: found.id, name: found.name, email: found.email };
    return user;
  });

  app.post('/api/logout', async (request, reply) => {
    await sessions.end(request, reply);
    return reply.code(204).send();
  });

  app.get('/api/me', { onRequest: sessions.requireUser }, async (request) => request.user);
}
