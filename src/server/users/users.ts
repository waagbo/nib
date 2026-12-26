import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import pg from 'pg';
import type { Database, Queryable } from '../db.js';
import { AppError } from '../errors.js';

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
 * The user who signed up with an email, matched ignoring case: the one rule for logging in
 * and for inviting. The hash is kept apart, so that the user can be sent as it is.
 */
export async function findByEmail(db: Queryable, email: string) {
  const { rows } = await db.query<User & { password_hash: string }>(
    'SELECT id, name, email, password_hash FROM users WHERE lower(email) = lower($1)',
    [email],
  );
  if (!rows[0]) return undefined;
  const { password_hash: passwordHash, ...user } = rows[0];
  return { user, passwordHash };
}

export function createUsers(db: Database) {
  // Checked when there is no such email, so that both failures take as long.
  const nobody = hashPassword('nobody');

  return {
    async signUp(name: string, email: string, password: string) {
      const passwordHash = await hashPassword(password);
      try {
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
        throw error;
      }
    },

    async logIn(email: string, password: string) {
      const found = await findByEmail(db, email);
      const matches = await passwordMatches(password, found?.passwordHash ?? (await nobody));
      if (!found || !matches) throw new AppError(401, 'Wrong email or password');
      return { user: found.user, token: await startSession(db, found.user.id) };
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
