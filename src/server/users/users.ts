import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import pg from 'pg';
import type { Database, Queryable } from '../db.js';
import { AppError } from '../errors.js';
import { createLimit } from './limits.js';

const MINUTE = 60_000;

export interface User {
  id: number;
  name: string;
  email: string;
}

export const SESSION_SECONDS = 30 * 24 * 60 * 60;

const derive = promisify(scrypt) as (password: string, salt: Buffer, length: number) => Promise<Buffer>;

async function hashPassword(password: string, salt = randomBytes(16)) {
  return `${salt.toString('base64')}:${(await derive(password, salt, 64)).toString('base64')}`;
}

async function passwordMatches(password: string, stored: string) {
  const salt = Buffer.from(stored.split(':')[0]!, 'base64');
  return timingSafeEqual(Buffer.from(await hashPassword(password, salt)), Buffer.from(stored));
}

const tokenHash = (token: string) => createHash('sha256').update(token).digest();

async function startSession(db: Queryable, userId: number) {
  const token = randomBytes(32).toString('base64url');
  await db.query(
    `INSERT INTO sessions (token_hash, user_id, expires_at)
     VALUES ($1, $2, now() + make_interval(secs => $3))`,
    [tokenHash(token), userId, SESSION_SECONDS],
  );
  return token;
}

/**
 * How an email is compared, as SQL: ignoring case, as PostgreSQL lowers it. JavaScript lowers
 * some letters differently, so a limit keyed by that could be passed by another spelling.
 */
const compared = (email: string) => `lower(${email})`;

/**
 * The user who signed up with an email: the one rule for logging in and for inviting. The hash is kept apart, so that the user can be sent as it is.
 */
export async function findByEmail(db: Queryable, email: string) {
  const { rows } = await db.query<User & { password_hash: string }>(
    `SELECT id, name, email, password_hash FROM users WHERE ${compared('email')} = ${compared('$1')}`,
    [email],
  );
  if (!rows[0]) return undefined;
  const { password_hash: passwordHash, ...user } = rows[0];
  return { user, passwordHash };
}

/** The email as `findByEmail` compares it, to count its failed logins by. */
async function emailKey(db: Queryable, email: string) {
  const { rows } = await db.query<{ key: string }>(`SELECT ${compared('$1')} AS key`, [email]);
  return rows[0]!.key;
}

export function createUsers(db: Database) {
  const failedLogins = createLimit(10, 15 * MINUTE, 'Too many failed logins');
  const signUps = createLimit(10, 60 * MINUTE, 'Too many sign-ups from your address');

  // Checked when there is no such email, so that both failures take as long.
  const nobody = hashPassword('nobody');

  return {
    async signUp(name: string, email: string, password: string, address: string) {
      // An email that is in use counts too: the answer says so, and finding out costs a hash.
      const notASignUp = signUps.take(address);
      try {
        const passwordHash = await hashPassword(password);
        return await db.transaction(async (tx) => {
          const { rows } = await tx.query<User>(
            'INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3) RETURNING id, name, email',
            [name, email, passwordHash],
          );
          const user = rows[0]!;
          return { user, token: await startSession(tx, user.id) };
        });
      } catch (error) {
        if (error instanceof pg.DatabaseError && error.constraint === 'users_email') {
          throw new AppError(409, 'That email is already in use');
        }
        // A failure of the server leaves the address as many sign-ups as before.
        notASignUp();
        throw error;
      }
    },

    async logIn(email: string, password: string, address: string) {
      // Counted as a failure until it turns out not to be one.
      const notAFailure = failedLogins.take(address, await emailKey(db, email));
      try {
        const found = await findByEmail(db, email);
        const matches = await passwordMatches(password, found?.passwordHash ?? (await nobody));
        if (!found || !matches) throw new AppError(401, 'Wrong email or password');
        const token = await startSession(db, found.user.id);
        notAFailure();
        return { user: found.user, token };
      } catch (error) {
        // A failure of the server is not a failed login.
        if (!(error instanceof AppError)) notAFailure();
        throw error;
      }
    },

    async logOut(token: string) {
      await db.query('DELETE FROM sessions WHERE token_hash = $1', [tokenHash(token)]);
    },

    async userForSession(token: string): Promise<User | undefined> {
      const { rows } = await db.query<User>(
        `SELECT u.id, u.name, u.email FROM sessions s JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = $1 AND s.expires_at > now()`,
        [tokenHash(token)],
      );
      return rows[0];
    },
  };
}

export type Users = ReturnType<typeof createUsers>;
