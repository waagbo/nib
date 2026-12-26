import { createHash, randomBytes } from 'node:crypto';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { User } from '../shared/types.js';
import type { Db } from './db.js';
import { HttpError } from './errors.js';

const COOKIE = 'session';
const LIFETIME_SECONDS = 30 * 24 * 60 * 60;

const hash = (token: string) => createHash('sha256').update(token).digest();

const cookieOptions = (request: FastifyRequest) => ({
  path: '/',
  httpOnly: true,
  sameSite: 'lax' as const,
  secure: request.protocol === 'https',
});

async function deleteSession(db: Db, request: FastifyRequest) {
  const token = request.cookies[COOKIE];
  if (token) await db.query('DELETE FROM sessions WHERE token_hash = $1', [hash(token)]);
}

export async function startSession(db: Db, request: FastifyRequest, reply: FastifyReply, userId: number) {
  await deleteSession(db, request);
  await db.query('DELETE FROM sessions WHERE user_id = $1 AND expires_at <= now()', [userId]);
  const token = randomBytes(32).toString('base64url');
  await db.query(
    `INSERT INTO sessions (token_hash, user_id, expires_at)
     VALUES ($1, $2, now() + make_interval(secs => $3))`,
    [hash(token), userId, LIFETIME_SECONDS],
  );
  reply.setCookie(COOKIE, token, { ...cookieOptions(request), maxAge: LIFETIME_SECONDS });
}

export async function endSession(db: Db, request: FastifyRequest, reply: FastifyReply) {
  await deleteSession(db, request);
  reply.clearCookie(COOKIE, cookieOptions(request));
}

/** The person making the request. Throws 401 without a live session. */
export async function requireUser(db: Db, request: FastifyRequest): Promise<User> {
  const token = request.cookies[COOKIE];
  if (token) {
    const { rows } = await db.query<User>(
      `SELECT u.id, u.name, u.email FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = $1 AND s.expires_at > now()`,
      [hash(token)],
    );
    if (rows[0]) return rows[0];
  }
  throw new HttpError(401, 'Log in first');
}
