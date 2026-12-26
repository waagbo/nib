import { createHash, randomBytes, scrypt } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import pg from 'pg';
import type { User } from '../shared/api.js';
import type { Database, Transaction } from './db.js';
import { HttpError } from './errors.js';
import { field, requiredText } from './input.js';

const COOKIE = 'session';
/** The longest address that mail can be sent to. */
const MAX_EMAIL = 254;
const SESSION_SECONDS = 30 * 24 * 60 * 60;
const SCRYPT = { N: 2 ** 14, r: 8, p: 1 };

async function hashPassword(password: string) {
  const salt = randomBytes(16);
  const hash = await new Promise<Buffer>((resolve, reject) =>
    scrypt(password, salt, 64, SCRYPT, (error, key) => (error ? reject(error) : resolve(key))),
  );
  return ['scrypt', SCRYPT.N, SCRYPT.r, SCRYPT.p, salt.toString('base64'), hash.toString('base64')].join('$');
}

/** The database only ever sees the hash of a session token. */
const hashToken = (token: string) => createHash('sha256').update(token).digest();

async function startSession(tx: Transaction, userId: string) {
  const token = randomBytes(32).toString('base64url');
  await tx.query(
    `INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, now() + make_interval(secs => $3))`,
    [hashToken(token), userId, SESSION_SECONDS],
  );
  return token;
}

function setSessionCookie(request: FastifyRequest, reply: FastifyReply, token: string) {
  reply.setCookie(COOKIE, token, {
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    secure: request.protocol === 'https',
    maxAge: SESSION_SECONDS,
  });
}

/** Who is asking. Answers 401 without a live session. */
export async function requireUser(tx: Transaction, request: FastifyRequest): Promise<User> {
  const token = request.cookies[COOKIE];
  if (token) {
    const { rows } = await tx.query<User>(
      `SELECT users.id, users.name, users.email FROM sessions JOIN users ON users.id = sessions.user_id
        WHERE sessions.token_hash = $1 AND sessions.expires_at > now()`,
      [hashToken(token)],
    );
    if (rows[0]) return rows[0];
  }
  throw new HttpError(401, 'You are not logged in.');
}

export async function findUsers(tx: Transaction, ids: string[]): Promise<User[]> {
  const { rows } = await tx.query<User>(
    'SELECT id, name, email FROM users WHERE id = ANY($1::uuid[]) ORDER BY lower(name), id',
    [ids],
  );
  return rows;
}

export function accountRoutes(app: FastifyInstance, db: Database) {
  app.post('/api/signup', async (request, reply) => {
    const name = requiredText(request.body, 'name', 'Enter your name.');
    const email = requiredText(request.body, 'email', 'Enter a valid email address.');
    if (!/^[^\s@]+@[^\s@]+$/.test(email)) throw new HttpError(400, 'Enter a valid email address.');
    if ([...email].length > MAX_EMAIL) throw new HttpError(400, 'That email is too long.');
    const password = field(request.body, 'password');
    if (typeof password !== 'string' || [...password].length < 8) {
      throw new HttpError(400, 'The password needs at least 8 characters.');
    }
    const passwordHash = await hashPassword(password);

    const { user, token } = await db
      .transaction(async (tx) => {
        const { rows } = await tx.query<User>(
          'INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3) RETURNING id, name, email',
          [name, email, passwordHash],
        );
        const user = rows[0]!;
        return { user, token: await startSession(tx, user.id) };
      })
      .catch((error) => {
        // 23505 is a unique violation. Other errors can name the index too.
        if (error instanceof pg.DatabaseError && error.code === '23505' && error.constraint === 'users_email_key') {
          throw new HttpError(409, 'That email is already taken.');
        }
        throw error;
      });

    setSessionCookie(request, reply, token);
    return reply.code(201).send(user);
  });

  app.get('/api/me', (request) => db.transaction((tx) => requireUser(tx, request)));
}
