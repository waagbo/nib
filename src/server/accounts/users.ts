import type { Kysely } from 'kysely';
import type { User } from '../../shared/api.js';
import type { Schema } from '../db/database.js';

/**
 * Whoever signed up with this email, ignoring case and surrounding spaces. Both sides are folded
 * by the database, as the unique index on emails is: JavaScript lower-cases some letters differently.
 */
const byEmail = (db: Kysely<Schema>, email: string) =>
  db.selectFrom('users').where((eb) => eb(eb.fn('lower', ['email']), '=', eb.fn<string>('lower', [eb.val(email.trim())])));

export const findUser = (db: Kysely<Schema>, email: string): Promise<User | undefined> =>
  byEmail(db, email).select(['id', 'name', 'email']).executeTakeFirst();

/** The user and their password hash, which only Accounts may see. */
export const findCredentials = (db: Kysely<Schema>, email: string) =>
  byEmail(db, email).select(['id', 'name', 'email', 'password_hash']).executeTakeFirst();
