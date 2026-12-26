import { createHash, randomBytes } from 'node:crypto';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type pg from 'pg';
import type { User } from '../shared/api.js';
import { HttpError } from './errors.js';

const cookieName = 'session';
/** A session stops after this time without use. */
const idleSeconds = 30 * 24 * 60 * 60;

declare module 'fastify' {
  interface FastifyRequest {
    /** Set on routes that need a session. */
    user: User;
  }
}

const hashToken = (token: string) => createHash('sha256').update(token).digest();

/** Stores a new session, and returns its token. Only the hash goes into the database. */
export async function createSession(db: pg.Pool | pg.PoolClient, userId: number, now: Date) {
  const token = randomBytes(32).toString('base64url');
  await db.query('INSERT INTO sessions (token_hash, user_id, last_used_at) VALUES ($1, $2, $3)', [
    hashToken(token),
    userId,
    now,
  ]);
  return token;
}

/** Ends the session of this request. Sessions on other devices continue. */
export async function endSession(db: pg.Pool, request: FastifyRequest, reply: FastifyReply) {
  await db.query('DELETE FROM sessions WHERE token_hash = $1', [hashToken(request.cookies[cookieName]!)]);
  reply.clearCookie(cookieName, cookieOptions(request));
}

const cookieOptions = (request: FastifyRequest) =>
  ({ path: '/', httpOnly: true, sameSite: 'lax', secure: request.protocol === 'https' }) as const;

/** Call this only after the database has the session. */
export function setSessionCookie(token: string, request: FastifyRequest, reply: FastifyReply) {
  // Without Max-Age, the browser removes the cookie when it closes.
  reply.setCookie(cookieName, token, { ...cookieOptions(request), maxAge: idleSeconds });
}

/**
 * A hook that gives 401 unless the request has a valid session. Each use starts
 * the 30 days of the session and of its cookie again.
 */
export function requireSession(db: pg.Pool, now: () => Date) {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    const token = request.cookies[cookieName];
    if (token) {
      const time = now();
      const { rows } = await db.query<User>(
        `UPDATE sessions SET last_used_at = $2 FROM users
         WHERE sessions.token_hash = $1 AND sessions.last_used_at >= $3 AND users.id = sessions.user_id
         RETURNING users.id, users.name, users.email`,
        [hashToken(token), time, new Date(time.getTime() - idleSeconds * 1000)],
      );
      if (rows[0]) {
        request.user = rows[0];
        setSessionCookie(token, request, reply);
        return;
      }
    }
    throw new HttpError(401, 'you are not logged in');
  };
}
