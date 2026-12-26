import type { FastifyInstance } from 'fastify';
import pg from 'pg';
import type { SignupBody, User } from '../shared/api.js';
import { transaction } from './db.js';
import { HttpError } from './errors.js';
import { cleanText, stringBody } from './input.js';
import { hashPassword } from './passwords.js';
import { createSession, requireSession, setSessionCookie } from './sessions.js';

const signupSchema = stringBody('name', 'email', 'password');
// Schema lengths count characters, not UTF-16 units.
Object.assign(signupSchema.properties.password!, { minLength: 8, maxLength: 128 });

export function accountRoutes(app: FastifyInstance, db: pg.Pool) {
  app.post<{ Body: SignupBody }>('/api/signup', { schema: { body: signupSchema } }, async (request, reply) => {
    const name = cleanText(request.body.name, 'name', 100);
    const email = cleanText(request.body.email, 'email', 254);
    if (!/^[^\s@]+@[^\s@]+$/.test(email)) throw new HttpError(400, 'email is not an email address');
    const passwordHash = await hashPassword(request.body.password);

    // Without a transaction, a failure can leave a user whose email is then taken.
    const { user, token } = await transaction(db, async (client) => {
      const user = await insertUser(client, name, email, passwordHash);
      return { user, token: await createSession(client, user.id) };
    });
    setSessionCookie(token, request, reply);
    return reply.code(201).send(user);
  });

  app.get('/api/me', { onRequest: requireSession(db) }, async (request) => request.user);
}

async function insertUser(db: pg.PoolClient, name: string, email: string, passwordHash: string) {
  try {
    const { rows } = await db.query<User>(
      'INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3) RETURNING id, name, email',
      [name, email, passwordHash],
    );
    return rows[0]!;
  } catch (error) {
    if (error instanceof pg.DatabaseError && error.constraint === 'users_email_key') {
      throw new HttpError(409, 'a user with that email already exists');
    }
    throw error;
  }
}
