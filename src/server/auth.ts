import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import type { Request, RequestHandler, Response } from 'express';
import type pg from 'pg';
import type { User } from '../shared/types.js';
import { HttpError } from './errors.js';

const COOKIE = 'session';
const SESSION_MS = 30 * 24 * 60 * 60 * 1000;

const derive = (password: string, salt: Buffer): Promise<Buffer> =>
  new Promise((resolve, reject) => {
    scrypt(password, salt, 64, (err, key) => (err ? reject(err) : resolve(key)));
  });

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  return `${salt.toString('hex')}:${(await derive(password, salt)).toString('hex')}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [salt = '', key = ''] = stored.split(':');
  const expected = Buffer.from(key, 'hex');
  const actual = await derive(password, Buffer.from(salt, 'hex'));
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

const tokenHash = (token: string) => createHash('sha256').update(token).digest('hex');

function sessionToken(req: Request): string | undefined {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const [name, value] = part.trim().split('=');
    if (name === COOKIE && value) return value;
  }
  return undefined;
}

const cookieOptions = (req: Request) => ({
  httpOnly: true,
  sameSite: 'lax' as const,
  // Set when served over HTTPS, directly or through a proxy that says so.
  secure: req.secure || req.headers['x-forwarded-proto'] === 'https',
  path: '/',
});

export async function startSession(pool: pg.Pool, req: Request, res: Response, userId: number) {
  await endSession(pool, req);
  const token = randomBytes(32).toString('hex');
  await pool.query('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, $3)', [
    tokenHash(token),
    userId,
    new Date(Date.now() + SESSION_MS),
  ]);
  res.cookie(COOKIE, token, { ...cookieOptions(req), maxAge: SESSION_MS });
}

export async function endSession(pool: pg.Pool, req: Request) {
  const token = sessionToken(req);
  if (token) await pool.query('DELETE FROM sessions WHERE token_hash = $1', [tokenHash(token)]);
}

export function clearCookie(req: Request, res: Response) {
  res.clearCookie(COOKIE, cookieOptions(req));
}

export function requireUser(pool: pg.Pool): RequestHandler {
  return async (req, res, next) => {
    const token = sessionToken(req);
    const { rows } = token
      ? await pool.query<User>(
          `SELECT u.id, u.name, u.email FROM sessions s JOIN users u ON u.id = s.user_id
           WHERE s.token_hash = $1 AND s.expires_at > now()`,
          [tokenHash(token)],
        )
      : { rows: [] };
    if (!rows[0]) throw new HttpError(401, 'You are not logged in');
    res.locals.user = rows[0];
    next();
  };
}
