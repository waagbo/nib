import { createHash, randomBytes } from 'node:crypto';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { User } from '../shared/types.js';
import type { Db } from './db.js';
import { HttpError } from './errors.js';

const COOKIE = 'session';
const LIFETIME_SECONDS = 30 * 24 * 60 * 60;

// Only the hash is stored, so reading the database does not give anyone a login.
const hash = (token: string) => createHash('sha256').update(token).digest('hex');

function cookieOptions(request: FastifyRequest) {
  // A client that fakes the header only changes the flag on its own cookie.
  const forwarded = String(request.headers['x-forwarded-proto'] ?? '').split(',');
  const https = request.protocol === 'https' || forwarded.at(-1)!.trim() === 'https';
  return { path: '/', httpOnly: true, sameSite: 'lax', secure: https } as const;
}

export async function startSession(db: Db, request: FastifyRequest, reply: FastifyReply, userId: number) {
  const token = randomBytes(32).toString('base64url');
  await endSession(db, request);
  await db.query('DELETE FROM sessions WHERE expires_at <= now()');
  await db.query(
    `INSERT INTO sessions (token_hash, user_id, expires_at)
     VALUES ($1, $2, now() + make_interval(secs => $3))`,
    [hash(token), userId, LIFETIME_SECONDS],
  );
  reply.setCookie(COOKIE, token, { ...cookieOptions(request), maxAge: LIFETIME_SECONDS });
}

export async function endSession(db: Db, request: FastifyRequest) {
  const token = request.cookies[COOKIE];
  if (token) await db.query('DELETE FROM sessions WHERE token_hash = $1', [hash(token)]);
}

export function clearSessionCookie(request: FastifyRequest, reply: FastifyReply) {
  reply.clearCookie(COOKIE, cookieOptions(request));
}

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
