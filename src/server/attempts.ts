import type { Context } from './app.js';
import { transaction } from './db.js';
import { HttpError } from './errors.js';

const WINDOW_MS = 15 * 60 * 1000;

/**
 * Counts a login try as failed before the password is checked, so that tries sent at once
 * cannot pass the limit. Returns how to take the count back when the password was right.
 */
export async function countAttempt({ pool, now, loginAttemptLimit }: Context, email: string) {
  const at = now();
  const since = new Date(at.getTime() - WINDOW_MS);
  await pool.query('DELETE FROM login_failures WHERE at <= $1', [since]);
  const id = await transaction(pool, async (client) => {
    await client.query('SELECT pg_advisory_xact_lock(4208, hashtext($1))', [email]);
    const { rows } = await client.query<{ count: number }>(
      'SELECT count(*)::integer AS count FROM login_failures WHERE email = $1 AND at > $2',
      [email, since],
    );
    if (rows[0]!.count >= loginAttemptLimit) {
      throw new HttpError(429, 'Too many failed logins for this email. Try again in 15 minutes.');
    }
    const added = await client.query<{ id: number }>('INSERT INTO login_failures (email, at) VALUES ($1, $2) RETURNING id', [email, at]);
    return added.rows[0]!.id;
  });
  return () => pool.query('DELETE FROM login_failures WHERE id = $1', [id]);
}
