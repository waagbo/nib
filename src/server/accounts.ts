import { createHash, randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { User } from '../shared/types.js';
import { clientKey } from './client-key.js';
import type { Sql } from './db.js';
import { HttpError } from './errors.js';
import { rateLimiter, type RateLimits } from './rate-limit.js';
import { bodyOf, requiredText } from './schemas.js';

declare module 'fastify' {
  interface FastifyRequest {
    /** The signed-in user, on routes guarded by `requireUser`. */
    userId: number;
  }
}

const SESSION_COOKIE = 'session';
const SESSION_SECONDS = 30 * 24 * 60 * 60;
const SCRYPT = { N: 2 ** 15, r: 8, p: 3 };

function derive(password: string, salt: Buffer, length: number, cost: typeof SCRYPT): Promise<Buffer> {
  const options: ScryptOptions = { ...cost, maxmem: 64 * 1024 * 1024 };
  return new Promise((resolve, reject) => {
    scrypt(password, salt, length, options, (error, key) => (error ? reject(error) : resolve(key)));
  });
}

/** `scrypt$N$r$p$salt$hash`, keeping the cost settings so that they can be raised later. */
async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await derive(password, salt, 64, SCRYPT);
  return ['scrypt', SCRYPT.N, SCRYPT.r, SCRYPT.p, salt.toString('base64'), hash.toString('base64')].join('$');
}

async function passwordMatches(password: string, stored: string): Promise<boolean> {
  const [, N, r, p, salt, hash] = stored.split('$');
  const expected = Buffer.from(hash!, 'base64');
  const cost = { N: Number(N), r: Number(r), p: Number(p) };
  return timingSafeEqual(await derive(password, Buffer.from(salt!, 'base64'), expected.length, cost), expected);
}

const hashSessionId = (sessionId: string) => createHash('sha256').update(sessionId).digest();

export interface AccountOptions {
  secureCookies: boolean;
  /** The clock that sessions and rate limits go by. */
  now: () => Date;
  rateLimits: RateLimits;
}

export interface Accounts {
  /** An `onRequest` hook: sets `request.userId` and renews the session, or answers 401. */
  requireUser(request: FastifyRequest, reply: FastifyReply): Promise<void>;
}

export async function accounts(app: FastifyInstance, sql: Sql, { secureCookies, now, rateLimits }: AccountOptions): Promise<Accounts> {
  app.decorateRequest('userId', 0);

  const failedLogins = rateLimiter(rateLimits.login, rateLimits.maxKeys, now);
  const signups = rateLimiter(rateLimits.signup, rateLimits.maxKeys, now);
  const tooMany = () => new HttpError(429, 'too many attempts, try again later');

  // Checked against when there is no such user, so that the answer takes as long.
  const nobodysHash = await hashPassword(randomBytes(32).toString('base64'));

  const cookie = { path: '/', httpOnly: true, sameSite: 'lax', secure: secureCookies } as const;

  const sendSessionCookie = (reply: FastifyReply, sessionId: string) =>
    reply.setCookie(SESSION_COOKIE, sessionId, { ...cookie, maxAge: SESSION_SECONDS });

  async function startSession(reply: FastifyReply, userId: number) {
    const sessionId = randomBytes(32).toString('base64url');
    await sql`
      insert into sessions (id_hash, user_id, last_used_at)
      values (${hashSessionId(sessionId)}, ${userId}, ${now()})`;
    sendSessionCookie(reply, sessionId);
  }

  app.post<{ Body: { name: string; email: string; password: string } }>(
    '/api/signup',
    {
      schema: bodyOf({
        name: requiredText,
        // 254 is the longest address mail can carry, and keeps within what the index holds.
        email: { type: 'string', maxLength: 254, pattern: '^\\s*[^\\s@\\u0000]+@[^\\s@\\u0000]+\\s*$' },
        password: { type: 'string', minLength: 8 },
      }),
    },
    async (request, reply) => {
      const { name, email, password } = request.body;
      if (!signups.take([clientKey(request.ip)])) throw tooMany();
      const passwordHash = await hashPassword(password);
      const [user] = await sql<User[]>`
        insert into users (name, email, password_hash)
        values (${name.trim()}, ${email.trim()}, ${passwordHash})
        on conflict ((lower(email))) do nothing
        returning id, name, email`;
      if (!user) throw new HttpError(409, 'that email is already taken');

      await startSession(reply, user.id);
      return reply.code(201).send(user);
    },
  );

  app.post<{ Body: { email: string; password: string } }>(
    '/api/login',
    {
      schema: bodyOf({
        email: { type: 'string', maxLength: 254, pattern: '^[^\\u0000]*$' },
        password: { type: 'string' },
      }),
    },
    async (request, reply) => {
      const { password } = request.body;
      const email = request.body.email.trim();
      // The database says which emails are the same, so it also says what to count by.
      const [found] = await sql<
        { key: string; id: number | null; name: string | null; email: string | null; passwordHash: string | null }[]
      >`
        select lower(given.email) as key, u.id, u.name, u.email, u.password_hash as "passwordHash"
        from (select ${email}::text as email) given left join users u on lower(u.email) = lower(given.email)`;

      // Counted as a failure until the password turns out to be right.
      const attempt = [clientKey(request.ip), found!.key];
      if (!failedLogins.take(attempt)) throw tooMany();

      const matches = await passwordMatches(password, found!.passwordHash ?? nobodysHash);
      if (found!.id === null || !matches) throw new HttpError(401, 'wrong email or password');
      failedLogins.clear(attempt);

      await startSession(reply, found!.id);
      // A row with an id is a user's, who has a name and an email.
      return { id: found!.id, name: found!.name!, email: found!.email! };
    },
  );

  async function requireUser(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const sessionId = request.cookies[SESSION_COOKIE];
    const time = now();
    const unusedSince = new Date(time.getTime() - SESSION_SECONDS * 1000);
    const [session] = sessionId
      ? await sql<{ userId: number }[]>`
          update sessions set last_used_at = ${time}
          where id_hash = ${hashSessionId(sessionId)} and last_used_at > ${unusedSince}
          returning user_id as "userId"`
      : [];
    if (!session) throw new HttpError(401, 'not signed in');
    request.userId = session.userId;
    sendSessionCookie(reply, sessionId!);
  }

  app.get('/api/me', { onRequest: requireUser }, async (request): Promise<User> => {
    const [user] = await sql<User[]>`select id, name, email from users where id = ${request.userId}`;
    return user!;
  });

  // Not guarded: logging out of a session that has already ended is no failure.
  app.post('/api/logout', async (request, reply) => {
    const sessionId = request.cookies[SESSION_COOKIE];
    if (sessionId) await sql`delete from sessions where id_hash = ${hashSessionId(sessionId)}`;
    reply.clearCookie(SESSION_COOKIE, cookie);
    return reply.code(204).send();
  });

  return { requireUser };
}
