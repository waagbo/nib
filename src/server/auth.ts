import { createHash, randomBytes } from 'node:crypto'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import type pg from 'pg'
import { HttpError } from './errors.js'
import { limiter } from './limiter.js'
import { hashPassword, verifyPassword } from './password.js'
import * as valid from './validate.js'

export type User = { id: number; name: string; email: string }

declare module 'fastify' {
  interface FastifyRequest {
    user: User
  }
}

const COOKIE = 'session'
const SESSION_SECONDS = 30 * 24 * 60 * 60

// Checked when the email is unknown, so that answer takes as long as for a wrong password.
const nobody = hashPassword(randomBytes(16).toString('hex'))

const hashToken = (token: string) => createHash('sha256').update(token).digest()

export function authRoutes(app: FastifyInstance, pool: pg.Pool) {
  const failedLogins = limiter(10, 15 * 60_000)
  const signups = limiter(20, 60 * 60_000)

  async function logIn(request: FastifyRequest, reply: FastifyReply, userId: number) {
    const token = randomBytes(32).toString('base64url')
    await pool.query(
      'INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, now() + make_interval(secs => $3))',
      [hashToken(token), userId, SESSION_SECONDS],
    )
    reply.setCookie(COOKIE, token, {
      path: '/',
      httpOnly: true,
      sameSite: 'lax',
      secure: request.protocol === 'https',
      maxAge: SESSION_SECONDS,
    })
  }

  app.post('/api/signup', async (request, reply) => {
    const body = valid.bodyOf(request.body)
    const name = valid.line(body.name, 'Name')
    const email = valid.email(body.email)
    const password = valid.newPassword(body.password)
    signups.attempt(request.ip)
    const inserted = await pool.query(
      `INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3)
       ON CONFLICT (lower(email)) DO NOTHING RETURNING id, name, email`,
      [name, email, await hashPassword(password)],
    )
    const user: User | undefined = inserted.rows[0]
    if (!user) throw new HttpError(409, 'That email already has an account')
    await logIn(request, reply, user.id)
    reply.status(201)
    return user
  })

  app.post('/api/login', async (request, reply) => {
    const body = valid.bodyOf(request.body)
    const email = valid.email(body.email)
    const password = valid.givenPassword(body.password)
    // The database says which spellings are one account, and it does not agree with toLowerCase().
    const folded = await pool.query('SELECT lower($1) AS email', [email])
    // Only failures count: a right password takes its attempt back.
    const succeeded = failedLogins.attempt(`${request.ip} ${folded.rows[0].email}`)
    const found = await pool.query('SELECT id, name, email, password_hash FROM users WHERE lower(email) = lower($1)', [
      email,
    ])
    const row = found.rows[0]
    const right = await verifyPassword(password, row?.password_hash ?? (await nobody))
    if (!row || !right) throw new HttpError(401, 'Wrong email or password')
    succeeded()
    await pool.query('DELETE FROM sessions WHERE expires_at <= now()')
    await logIn(request, reply, row.id)
    return { id: row.id, name: row.name, email: row.email }
  })

  app.post('/api/logout', async (request, reply) => {
    const token = request.cookies[COOKIE]
    if (token) await pool.query('DELETE FROM sessions WHERE token_hash = $1', [hashToken(token)])
    reply.clearCookie(COOKIE, { path: '/' })
    reply.status(204)
  })

  app.get('/api/me', { onRequest: requireLogin(pool) }, async (request) => request.user)
}

export function requireLogin(pool: pg.Pool) {
  return async (request: FastifyRequest) => {
    const token = request.cookies[COOKIE]
    if (token) {
      const found = await pool.query(
        `SELECT u.id, u.name, u.email FROM sessions s JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = $1 AND s.expires_at > now()`,
        [hashToken(token)],
      )
      if (found.rows[0]) {
        request.user = found.rows[0]
        return
      }
    }
    throw new HttpError(401, 'Log in first')
  }
}
