import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Db } from './db.js';
import { body, email as emailSchema, HttpError, text } from './http.js';

const scryptAsync = promisify(scrypt) as (password: string, salt: Buffer, length: number) => Promise<Buffer>;

const SESSION_COOKIE = 'session';
const SESSION_MS = 30 * 24 * 60 * 60 * 1000;

export interface User { id: number; name: string; email: string }

/** The User with this email. Email addresses ignore letter case. */
export const userByEmail = (db: Db, email: string) => db.selectFrom('users')
  .select(['id', 'name', 'email']).where('email', '=', email.toLowerCase()).executeTakeFirst();

async function passwordMatches(password: string, stored: string) {
  const [salt, hash] = stored.split(':').map((part) => Buffer.from(part, 'hex'));
  return timingSafeEqual(await scryptAsync(password, salt, hash.length), hash);
}

async function hashPassword(password: string) {
  const salt = randomBytes(16);
  return `${salt.toString('hex')}:${(await scryptAsync(password, salt, 64)).toString('hex')}`;
}

const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_LIMIT = 10;

/** Counts the failed logins for each email and address, in memory. */
function loginLimiter(now: () => Date) {
  const failures = new Map<string, number[]>();
  const recent = (key: string) =>
    (failures.get(key) ?? []).filter((time) => time > now().getTime() - LOGIN_WINDOW_MS);
  let pruned = 0;

  return {
    /**
     * Counts a login as failed before the server examines the password, so that logins
     * at the same time cannot pass the limit. Returns a function that removes the count.
     */
    start(key: string) {
      const time = now().getTime();
      if (time - pruned > LOGIN_WINDOW_MS) {
        pruned = time;
        for (const old of failures.keys()) if (recent(old).length === 0) failures.delete(old);
      }
      const times = recent(key);
      if (times.length >= LOGIN_LIMIT) throw new HttpError(429, 'too many failed logins, try again later');
      failures.set(key, [...times, time]);
      return () => {
        const current = failures.get(key) ?? [];
        const index = current.indexOf(time);
        if (index >= 0) current.splice(index, 1);
      };
    },
  };
}

const hashSessionId = (id: string) => createHash('sha256').update(id).digest('hex');

export function accounts(app: FastifyInstance, db: Db, now: () => Date) {
  const limiter = loginLimiter(now);
  // An unknown email costs the same time as a wrong password.
  const noUserHash = hashPassword(randomBytes(16).toString('hex'));

  async function startSession(request: FastifyRequest, reply: FastifyReply, userId: number) {
    const id = randomBytes(32).toString('base64url');
    const expires_at = new Date(now().getTime() + SESSION_MS);
    await db.insertInto('sessions').values({ id_hash: hashSessionId(id), user_id: userId, expires_at }).execute();
    reply.setCookie(SESSION_COOKIE, id, {
      path: '/', httpOnly: true, sameSite: 'lax', maxAge: SESSION_MS / 1000,
      secure: request.protocol === 'https',
    });
  }

  /** The User of the session. Throws 401 if there is no live session. */
  async function requireUser(request: FastifyRequest): Promise<User> {
    const id = request.cookies[SESSION_COOKIE];
    const user = id && await db.selectFrom('sessions')
      .innerJoin('users', 'users.id', 'sessions.user_id')
      .select(['users.id', 'users.name', 'users.email'])
      .where('sessions.id_hash', '=', hashSessionId(id))
      .where('sessions.expires_at', '>', now())
      .executeTakeFirst();
    if (!user) throw new HttpError(401, 'log in first');
    return user;
  }

  // Without a session, the answer is 401 also when the body is incorrect.
  const loggedIn = { preValidation: async (request: FastifyRequest) => { await requireUser(request); } };

  app.post<{ Body: { name: string; email: string; password: string } }>(
    '/api/signup',
    { schema: body({ name: text(100), email: emailSchema, password: { type: 'string', minLength: 8 } }) },
    async (request, reply) => {
      // Small letters can make an email longer, so the schema limit is not sufficient.
      const email = request.body.email.toLowerCase();
      if (email.length > 254) throw new HttpError(400, 'the email is too long');
      const user = await db.insertInto('users')
        .values({
          name: request.body.name.trim(),
          email,
          password_hash: await hashPassword(request.body.password),
        })
        .onConflict((conflict) => conflict.column('email').doNothing())
        .returning(['id', 'name', 'email'])
        .executeTakeFirst();
      if (!user) throw new HttpError(409, 'a user with this email exists');
      await startSession(request, reply, user.id);
      return reply.code(201).send(user);
    },
  );

  app.post<{ Body: { email: string; password: string } }>(
    '/api/login',
    { schema: body({ email: emailSchema, password: { type: 'string' } }) },
    async (request, reply) => {
      const email = request.body.email.toLowerCase();
      const forgetFailure = limiter.start(`${email} ${request.ip}`);
      const found = await db.selectFrom('users').selectAll().where('email', '=', email).executeTakeFirst();
      const correct = await passwordMatches(request.body.password, found?.password_hash ?? await noUserHash);
      if (!found || !correct) throw new HttpError(401, 'wrong email or password');
      forgetFailure();
      await startSession(request, reply, found.id);
      return { id: found.id, name: found.name, email: found.email };
    },
  );

  app.post('/api/logout', async (request, reply) => {
    await requireUser(request);
    const id = request.cookies[SESSION_COOKIE]!;
    await db.deleteFrom('sessions').where('id_hash', '=', hashSessionId(id)).execute();
    return reply.clearCookie(SESSION_COOKIE, { path: '/' }).code(204).send();
  });

  app.get('/api/me', requireUser);

  return { requireUser, loggedIn };
}
