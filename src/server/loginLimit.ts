import type pg from 'pg';
import { transaction } from './db.js';
import { HttpError } from './errors.js';

const limit = 10;
const windowMs = 15 * 60 * 1000;

/**
 * Runs a login attempt for one email from one client address, unless the limit
 * of failed logins is reached. `attempt` gives `undefined` when the login fails.
 */
export async function withLoginLimit<T>(
  pool: pg.Pool,
  email: string,
  address: string,
  now: Date,
  attempt: () => Promise<T | undefined>,
) {
  const oldest = new Date(now.getTime() - windowMs);
  await pool.query('DELETE FROM login_failures WHERE failed_at < $1', [oldest]);
  // The attempt counts as a failure before the password check starts. Thus
  // attempts at the same time cannot all pass the limit.
  const id = await transaction(pool, async (db) => {
    await db.query('SELECT pg_advisory_xact_lock(hashtext(lower($1)), hashtext($2))', [email, address]);
    const { rows } = await db.query<{ count: number }>(
      `SELECT count(*)::integer AS count FROM login_failures
       WHERE email = lower($1) AND address = $2 AND failed_at >= $3`,
      [email, address, oldest],
    );
    if (rows[0]!.count >= limit) throw new HttpError(429, 'too many failed logins, try again later');
    const inserted = await db.query<{ id: number }>(
      'INSERT INTO login_failures (email, address, failed_at) VALUES (lower($1), $2, $3) RETURNING id',
      [email, address, now],
    );
    return inserted.rows[0]!.id;
  });

  const result = await attempt();
  if (result !== undefined) await pool.query('DELETE FROM login_failures WHERE id = $1', [id]);
  return result;
}
