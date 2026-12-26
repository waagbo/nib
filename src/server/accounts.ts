import { createHash, randomBytes, scrypt, type ScryptOptions } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { User } from '../shared/types.js';
import type { Sql } from './db.js';
import { HttpError } from './errors.js';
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

/** `scrypt$N$r$p$salt$hash`, keeping the cost settings so that they can be raised later. */
async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const options: ScryptOptions = { ...SCRYPT, maxmem: 64 * 1024 * 1024 };
  const hash = await new Promise<Buffer>((resolve, reject) => {
    scrypt(password, salt, 64, options, (error, key) => (error ? reject(error) : resolve(key)));
  });
  return ['scrypt', SCRYPT.N, SCRYPT.r, SCRYPT.p, salt.toString('base64'), hash.toString('base64')].join('$');
}

const hashSessionId = (sessionId: string) => createHash('sha256').update(sessionId).digest();

export interface Accounts {
  /** An `onRequest` hook: sets `request.userId`, or answers 401. */
  requireUser(request: FastifyRequest): Promise<void>;
}

export function accounts(app: FastifyInstance, sql: Sql, secureCookies: boolean): Accounts {
  app.decorateRequest('userId', 0);

  async function startSession(reply: FastifyReply, userId: number) {
    const sessionId = randomBytes(32).toString('base64url');
    await sql`insert into sessions (id_hash, user_id) values (${hashSessionId(sessionId)}, ${userId})`;
    reply.setCookie(SESSION_COOKIE, sessionId, {
      path: '/',
      httpOnly: true,
      sameSite: 'lax',
      secure: secureCookies,
      maxAge: SESSION_SECONDS,
    });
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

  return {
    async requireUser(request) {
      const sessionId = request.cookies[SESSION_COOKIE];
      const [session] = sessionId
        ? await sql<{ userId: number }[]>`
            select user_id as "userId" from sessions where id_hash = ${hashSessionId(sessionId)}`
        : [];
      if (!session) throw new HttpError(401, 'not signed in');
      request.userId = session.userId;
    },
  };
}
