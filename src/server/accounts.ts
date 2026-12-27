import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import pg from 'pg';
import type { User } from '../shared/api.js';
import type { Database, Transaction } from './db.js';
import { HttpError } from './errors.js';
import { field, requiredText } from './input.js';
import { countAttempt, forgetAttempt, markFailed } from './loginLimit.js';

const COOKIE = 'session';
/** The longest address that mail can be sent to. */
const MAX_EMAIL = 254;
const SESSION_SECONDS = 30 * 24 * 60 * 60;
const SCRYPT = { N: 2 ** 14, r: 8, p: 1 };

const deriveKey = (password: string, salt: Buffer, params: typeof SCRYPT) =>
  new Promise<Buffer>((resolve, reject) =>
    scrypt(password, salt, 64, params, (error, key) => (error ? reject(error) : resolve(key))),
  );

async function hashPassword(password: string) {
  const salt = randomBytes(16);
  const hash = await deriveKey(password, salt, SCRYPT);
  return ['scrypt', SCRYPT.N, SCRYPT.r, SCRYPT.p, salt.toString('base64'), hash.toString('base64')].join('$');
}

async function passwordMatches(password: string, stored: string) {
  const [, N, r, p, salt, hash] = stored.split('$');
  const key = await deriveKey(password, Buffer.from(salt!, 'base64'), { N: Number(N), r: Number(r), p: Number(p) });
  return timingSafeEqual(key, Buffer.from(hash!, 'base64'));
}

/** Checked when no user has the email, so that the answer takes as long as for a wrong password. */
const nobodysHash = hashPassword(randomBytes(16).toString('base64'));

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

const cookieOptions = (request: FastifyRequest) =>
  ({ path: '/', httpOnly: true, sameSite: 'lax', secure: request.protocol === 'https' }) as const;

function setSessionCookie(request: FastifyRequest, reply: FastifyReply, token: string) {
  reply.setCookie(COOKIE, token, { ...cookieOptions(request), maxAge: SESSION_SECONDS });
}

/** Whether the request is for this user: it need not say whom it is for. */
function isFor(request: FastifyRequest, userId: string) {
  const expectedUserId = request.headers['x-user-id'];
  return expectedUserId === undefined || expectedUserId === userId;
}

/**
 * Who is asking. Answers 401 without a live session, and also when the request says it is for
 * another user: tabs share the cookie, so another may have logged someone else in.
 */
export async function requireUser(tx: Transaction, request: FastifyRequest): Promise<User> {
  const token = request.cookies[COOKIE];
  if (token) {
    const { rows } = await tx.query<User>(
      `SELECT users.id, users.name, users.email FROM sessions JOIN users ON users.id = sessions.user_id
        WHERE sessions.token_hash = $1 AND sessions.expires_at > now()`,
      [hashToken(token)],
    );
    if (rows[0] && isFor(request, rows[0].id)) return rows[0];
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

const tooLong = () => new HttpError(400, 'That email is too long.');

/** The email in a request body, trimmed. No user can have a longer one than allowed here. */
export function readEmail(body: unknown, missing: string, onTooLong: () => HttpError = tooLong) {
  const email = requiredText(body, 'email', missing);
  if ([...email].length > MAX_EMAIL) throw onTooLong();
  return email;
}

export async function findUserByEmail(tx: Transaction, email: string): Promise<User | undefined> {
  const { rows } = await tx.query<User>('SELECT id, name, email FROM users WHERE lower(email) = lower($1)', [email]);
  return rows[0];
}

export function accountRoutes(app: FastifyInstance, db: Database, loginFailureLimit: number) {
  app.post('/api/signup', async (request, reply) => {
    const name = requiredText(request.body, 'name', 'Enter your name.');
    const email = readEmail(request.body, 'Enter a valid email address.');
    if (!/^[^\s@]+@[^\s@]+$/.test(email)) throw new HttpError(400, 'Enter a valid email address.');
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

  app.post('/api/login', async (request, reply) => {
    const password = field(request.body, 'password');
    const missing = 'Enter your email and password.';
    if (typeof password !== 'string' || !password) throw new HttpError(400, missing);
    const wrong = () => new HttpError(401, 'Wrong email or password.');
    // No user has an email that is too long.
    const email = readEmail(request.body, missing, wrong);

    const transaction = db.forRequest();
    const { attempt, found } = await transaction(async (tx) => {
      const attempt = await countAttempt(tx, email, request.ip, loginFailureLimit);
      const { rows } = await tx.query<User & { passwordHash: string }>(
        'SELECT id, name, email, password_hash AS "passwordHash" FROM users WHERE lower(email) = lower($1)',
        [email],
      );
      return { attempt, found: rows[0] };
    });
    // Hashing takes a while, so it happens while no database connection is held.
    const matches = await passwordMatches(password, found?.passwordHash ?? (await nobodysHash));
    if (!found || !matches) {
      await transaction((tx) => markFailed(tx, attempt));
      throw wrong();
    }

    const token = await transaction(async (tx) => {
      await forgetAttempt(tx, attempt);
      return startSession(tx, found.id);
    }).catch(async (error) => {
      // The password was right, so this was no failed login. If this cannot be saved either, the
      // attempt stops counting by itself.
      await transaction((tx) => forgetAttempt(tx, attempt)).catch(() => {});
      throw error;
    });
    setSessionCookie(request, reply, token);
    const user: User = { id: found.id, name: found.name, email: found.email };
    return user;
  });

  app.post('/api/logout', async (request, reply) => {
    const token = request.cookies[COOKIE];
    const ofAnother =
      token !== undefined &&
      (await db.transaction(async (tx) => {
        const { rows } = await tx.query<{ userId: string }>(
          'SELECT user_id AS "userId" FROM sessions WHERE token_hash = $1',
          [hashToken(token)],
        );
        // Another tab has logged someone else in since: this logout is not theirs.
        if (rows[0] && !isFor(request, rows[0].userId)) return true;
        await tx.query('DELETE FROM sessions WHERE token_hash = $1', [hashToken(token)]);
        return false;
      }));
    if (!ofAnother) reply.clearCookie(COOKIE, cookieOptions(request));
    return reply.code(204).send();
  });

  app.get('/api/me', (request) => db.transaction((tx) => requireUser(tx, request)));
}
