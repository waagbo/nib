import { createHash, randomBytes } from 'node:crypto';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { User } from '../../shared/api.js';
import type { Database } from '../db/database.js';
import { HttpError } from '../errors.js';

declare module 'fastify' {
  interface FastifyRequest {
    /** Set on every route behind `requireUser`. */
    user: User;
  }
}

const cookieName = 'session';
const lifetimeSeconds = 30 * 24 * 60 * 60;

const hash = (sessionId: string) => createHash('sha256').update(sessionId).digest('hex');

/**
 * A proxy that terminates TLS says so in `x-forwarded-proto`. Believing it here is safe without
 * trusting the proxy: a client that lies only changes the flag on its own cookie.
 */
function isHttps(request: FastifyRequest): boolean {
  const forwarded = String(request.headers['x-forwarded-proto'] ?? '').split(',')[0]!.trim();
  return request.protocol === 'https' || forwarded === 'https';
}

export function createSessions(db: Database, now: () => number) {
  const expiry = () => new Date(now() + lifetimeSeconds * 1000);
  const cookieOptions = (request: FastifyRequest) =>
    ({ path: '/', httpOnly: true, sameSite: 'lax', secure: isHttps(request) }) as const;

  function setCookie(request: FastifyRequest, reply: FastifyReply, sessionId: string) {
    reply.setCookie(cookieName, sessionId, { ...cookieOptions(request), maxAge: lifetimeSeconds });
  }

  return {
    async start(request: FastifyRequest, reply: FastifyReply, userId: string) {
      const sessionId = randomBytes(32).toString('base64url');
      await db.deleteFrom('sessions').where('expires_at', '<=', new Date(now())).execute();
      await db.insertInto('sessions').values({ id_hash: hash(sessionId), user_id: userId, expires_at: expiry() }).execute();
      setCookie(request, reply, sessionId);
    },

    async end(request: FastifyRequest, reply: FastifyReply) {
      const sessionId = request.cookies[cookieName];
      if (sessionId) await db.deleteFrom('sessions').where('id_hash', '=', hash(sessionId)).execute();
      reply.clearCookie(cookieName, cookieOptions(request));
    },

    /** An `onRequest` hook: 401 without a live session, otherwise sets `request.user` and renews it. */
    async requireUser(request: FastifyRequest, reply: FastifyReply) {
      const sessionId = request.cookies[cookieName];
      const user = sessionId
        ? await db
            .updateTable('sessions')
            .from('users')
            .set({ expires_at: expiry() })
            .whereRef('users.id', '=', 'sessions.user_id')
            .where('sessions.id_hash', '=', hash(sessionId))
            .where('sessions.expires_at', '>', new Date(now()))
            .returning(['users.id', 'users.name', 'users.email'])
            .executeTakeFirst()
        : undefined;
      if (!user) throw new HttpError(401, 'not logged in');
      request.user = user;
      setCookie(request, reply, sessionId!);
    },
  };
}

export type Sessions = ReturnType<typeof createSessions>;
