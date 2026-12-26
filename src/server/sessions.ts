import { createHash, randomBytes } from 'node:crypto';
import type { Request, RequestHandler, Response } from 'express';
import type { User } from '../shared/types.js';
import type { Context } from './app.js';
import type { Queryable } from './db.js';
import { HttpError } from './errors.js';

const COOKIE = 'session';
const LIFETIME_MS = 30 * 24 * 60 * 60 * 1000;

const hash = (token: string) => createHash('sha256').update(token).digest();

function tokenOf(request: Request): string | undefined {
  return request.headers.cookie?.match(/(?:^|;\s*)session=([\w-]+)/)?.[1];
}

export async function startSession({ pool, now }: { pool: Queryable; now: Context['now'] }, request: Request, response: Response, userId: number) {
  const token = randomBytes(32).toString('base64url');
  const expires = new Date(now().getTime() + LIFETIME_MS);
  await pool.query('DELETE FROM sessions WHERE expires_at <= $1', [now()]);
  await pool.query('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, $3)', [hash(token), userId, expires]);
  response.cookie(COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: isHttps(request), maxAge: LIFETIME_MS, path: '/' });
}

export async function endSession({ pool }: Context, request: Request, response: Response) {
  const token = tokenOf(request);
  if (token) await pool.query('DELETE FROM sessions WHERE token_hash = $1', [hash(token)]);
  response.clearCookie(COOKIE, { path: '/' });
}

async function sessionUser({ pool, now }: Context, request: Request): Promise<User | undefined> {
  const token = tokenOf(request);
  if (!token) return;
  const { rows } = await pool.query<User>(
    `SELECT u.id, u.name, u.email FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = $1 AND s.expires_at > $2`,
    [hash(token), now()],
  );
  return rows[0];
}

/** Lets only a logged-in visitor through, and puts them in response.locals.user. */
export const requireUser = (context: Context): RequestHandler => async (request, response, next) => {
  const user = await sessionUser(context, request);
  if (!user) throw new HttpError(401, 'Log in first');
  response.locals.user = user;
  next();
};

/** The id of the logged-in user, behind requireUser. */
export const userId = (response: Response) => (response.locals.user as User).id;

export const isHttps = (request: Request) => request.secure || request.get('x-forwarded-proto') === 'https';
