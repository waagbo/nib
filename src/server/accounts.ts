/** Accounts alone reads and writes users, passwords and sessions. */
import { createHash, randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from 'node:crypto';
import pg from 'pg';
import type { User } from '../shared/types.js';
import type { Database, Sql, TimeBudget } from './db.js';
import { AppError } from './errors.js';

export const SESSION_DAYS = 30;

export interface SignedIn {
  user: User;
  token: string;
}

export class Accounts {
  constructor(private readonly db: Database) {}

  async signUp(budget: TimeBudget, name: string, email: string, password: string): Promise<SignedIn> {
    const passwordHash = await hashPassword(password);
    try {
      return await this.db.transaction(budget, async (sql) => {
        const [user] = await sql<User>(
          'INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3) RETURNING id, name, email',
          [name, email, passwordHash],
        );
        return { user: user!, token: await startSession(sql, user!.id) };
      });
    } catch (error) {
      if (error instanceof pg.DatabaseError && error.constraint === 'users_email_key') {
        throw new AppError(409, 'That email is already signed up');
      }
      throw error;
    }
  }

  /**
   * One name for all spellings of an email that are the same account. The database says which those are:
   * its `lower` and JavaScript's do not agree on every letter.
   */
  async emailKey(budget: TimeBudget, email: string): Promise<string> {
    const [row] = await this.db.transaction(budget, (sql) => sql<{ key: string }>('SELECT lower($1) AS key', [email]));
    return row!.key;
  }

  async logIn(budget: TimeBudget, email: string, password: string): Promise<SignedIn> {
    const [found] = await this.db.transaction(budget, (sql) =>
      sql<User & { password_hash: string }>(
        'SELECT id, name, email, password_hash FROM users WHERE lower(email) = lower($1)',
        [email],
      ),
    );
    // An unknown email costs as much time as a wrong password.
    const matches = await verifyPassword(password, found?.password_hash ?? (await unknownUserHash));
    if (!found || !matches) throw new AppError(401, 'Wrong email or password');
    const token = await this.db.transaction(budget, (sql) => startSession(sql, found.id));
    return { user: { id: found.id, name: found.name, email: found.email }, token };
  }

  /** The user of a live session, or undefined. */
  async userFor(budget: TimeBudget, token: string): Promise<User | undefined> {
    const [user] = await this.db.transaction(budget, (sql) =>
      sql<User>(
        `SELECT u.id, u.name, u.email FROM sessions s JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = $1 AND s.expires_at > now()`,
        [hashToken(token)],
      ),
    );
    return user;
  }

  async logOut(budget: TimeBudget, token: string): Promise<void> {
    await this.db.transaction(budget, (sql) => sql('DELETE FROM sessions WHERE token_hash = $1', [hashToken(token)]));
  }

  /** For other modules, inside their own transaction. Emails ignore letter case. */
  async userByEmail(sql: Sql, email: string): Promise<User | undefined> {
    const [user] = await sql<User>('SELECT id, name, email FROM users WHERE lower(email) = lower($1)', [email]);
    return user;
  }

  /** For other modules, inside their own transaction. */
  usersByIds(sql: Sql, ids: number[]): Promise<User[]> {
    return sql<User>('SELECT id, name, email FROM users WHERE id = ANY($1) ORDER BY lower(name), id', [ids]);
  }
}

async function startSession(sql: Sql, userId: number): Promise<string> {
  const token = randomBytes(32).toString('base64url');
  await sql('DELETE FROM sessions WHERE user_id = $1 AND expires_at <= now()', [userId]);
  await sql(`INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, now() + make_interval(days => $3))`, [
    hashToken(token),
    userId,
    SESSION_DAYS,
  ]);
  return token;
}

const hashToken = (token: string) => createHash('sha256').update(token).digest();

const SCRYPT: ScryptOptions = { N: 16384, r: 8, p: 1 };

function derive(password: string, salt: Buffer, options: ScryptOptions): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    scrypt(password, salt, 64, options, (error, key) => (error ? reject(error) : resolve(key))),
  );
}

/** Stored as `scrypt$N$r$p$salt$hash`, so that the cost can be raised later. */
async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await derive(password, salt, SCRYPT);
  return ['scrypt', SCRYPT.N, SCRYPT.r, SCRYPT.p, salt.toString('base64'), key.toString('base64')].join('$');
}

async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [, N, r, p, salt, hash] = stored.split('$');
  const key = await derive(password, Buffer.from(salt!, 'base64'), { N: Number(N), r: Number(r), p: Number(p) });
  return timingSafeEqual(key, Buffer.from(hash!, 'base64'));
}

const unknownUserHash = hashPassword(randomBytes(16).toString('hex'));
