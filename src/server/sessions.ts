import { createHash, randomBytes } from 'node:crypto';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type pg from 'pg';
import type { User } from '../shared/api.js';
import { HttpError } from './errors.js';

const cookieName = 'session';

declare module 'fastify' {
  interface FastifyRequest {
    /** Set on routes that need a session. */
    user: User;
  }
}

const hashToken = (token: string) => createHash('sha256').update(token).digest();

export async function startSession(db: pg.Pool, userId: number, request: FastifyRequest, reply: FastifyReply) {
  const token = randomBytes(32).toString('base64url');
  await db.query('INSERT INTO sessions (token_hash, user_id) VALUES ($1, $2)', [hashToken(token), userId]);
  reply.setCookie(cookieName, token, {
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    secure: request.protocol === 'https',
  });
}

/** A hook that gives 401 unless the request has a valid session. */
export function requireSession(db: pg.Pool) {
  return async (request: FastifyRequest) => {
    const token = request.cookies[cookieName];
    if (token) {
      const { rows } = await db.query<User>(
        `SELECT users.id, users.name, users.email
         FROM sessions JOIN users ON users.id = sessions.user_id
         WHERE sessions.token_hash = $1`,
        [hashToken(token)],
      );
      if (rows[0]) {
        request.user = rows[0];
        return;
      }
    }
    throw new HttpError(401, 'you are not logged in');
  };
}
