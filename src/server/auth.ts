import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { Router, type Request, type RequestHandler, type Response } from 'express';
import type { User } from '../shared/types.js';
import { LIMITS } from '../shared/types.js';
import type { Db } from './db.js';
import { HttpError } from './errors.js';
import * as check from './validate.js';

const COOKIE = 'session';
const SESSION_MS = 30 * 24 * 60 * 60 * 1000;

function derive(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, 64, (error, key) => (error ? reject(error) : resolve(key)));
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await derive(password, salt);
  return `${salt.toString('hex')}:${key.toString('hex')}`;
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

function cookieOptions(req: Request) {
  // Secure whenever the browser reached us over HTTPS, directly or through a proxy.
  const secure = req.secure || req.headers['x-forwarded-proto'] === 'https';
  return { httpOnly: true, sameSite: 'lax' as const, secure, path: '/' };
}

async function startSession(db: Db, req: Request, res: Response, userId: number): Promise<void> {
  await endSession(db, req);
  const token = randomBytes(32).toString('base64url');
  await db.query('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, $3)', [
    tokenHash(token),
    userId,
    new Date(Date.now() + SESSION_MS),
  ]);
  res.cookie(COOKIE, token, { ...cookieOptions(req), maxAge: SESSION_MS });
}

async function endSession(db: Db, req: Request): Promise<void> {
  const token = sessionToken(req);
  if (token) await db.query('DELETE FROM sessions WHERE token_hash = $1', [tokenHash(token)]);
}

/** Answers 401 unless the cookie belongs to a live session, else sets `res.locals.user`. */
export function requireUser(db: Db): RequestHandler {
  return async (req, res, next) => {
    const token = sessionToken(req);
    const { rows } = token
      ? await db.query<User>(
          `SELECT u.id, u.name, u.email FROM sessions s JOIN users u ON u.id = s.user_id
           WHERE s.token_hash = $1 AND s.expires_at > now()`,
          [tokenHash(token)],
        )
      : { rows: [] };
    if (!rows[0]) throw new HttpError(401, 'Not logged in');
    res.locals.user = rows[0];
    next();
  };
}

export const currentUser = (res: Response) => res.locals.user as User;

export function authRoutes(db: Db): Router {
  const router = Router();
  // Checked when the email is unknown, so that answer takes as long as a wrong password.
  const decoy = hashPassword(randomBytes(16).toString('hex'));

  router.post('/signup', async (req, res) => {
    const body = check.asBody(req.body);
    const name = check.requiredText(body.name, 'name', LIMITS.name);
    const email = check.email(body.email);
    const password = check.newPassword(body.password);
    const { rows } = await db.query<User>(
      `INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3)
       ON CONFLICT (email) DO NOTHING RETURNING id, name, email`,
      [name, email, await hashPassword(password)],
    );
    if (!rows[0]) throw new HttpError(409, 'That email is already signed up');
    await startSession(db, req, res, rows[0].id);
    res.status(201).json(rows[0]);
  });

  router.post('/login', async (req, res) => {
    const body = check.asBody(req.body);
    const email = check.email(body.email);
    const password = typeof body.password === 'string' ? body.password.slice(0, LIMITS.passwordMax) : '';
    const { rows } = await db.query<User & { password_hash: string }>(
      'SELECT id, name, email, password_hash FROM users WHERE email = $1',
      [email],
    );
    const found = rows[0];
    const matches = await verifyPassword(password, found?.password_hash ?? (await decoy));
    if (!found || !matches) throw new HttpError(401, 'Wrong email or password');
    await startSession(db, req, res, found.id);
    res.json({ id: found.id, name: found.name, email: found.email });
  });

  router.post('/logout', async (req, res) => {
    await endSession(db, req);
    res.clearCookie(COOKIE, cookieOptions(req)).status(204).end();
  });

  router.get('/me', requireUser(db), (_req, res) => {
    res.json(currentUser(res));
  });

  return router;
}
