import { createHash, randomBytes } from 'node:crypto'
import type { FastifyReply, FastifyRequest } from 'fastify'
import type pg from 'pg'
import type { User } from '../shared/api.js'

export const THIRTY_DAYS_IN_SECONDS = 30 * 24 * 60 * 60

const cookieName = 'session'

// Only a hash of the token is stored, so a copy of the table logs nobody in.
const hashToken = (token: string) => createHash('sha256').update(token).digest('hex')

export function createSessions(pool: pg.Pool, lifetimeSeconds: number) {
  const cookieOptions = (request: FastifyRequest) => ({
    path: '/',
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: request.protocol === 'https',
  })

  return {
    async start(request: FastifyRequest, reply: FastifyReply, userId: number) {
      const token = randomBytes(32).toString('base64url')
      await pool.query('DELETE FROM sessions WHERE expires_at <= now()')
      await pool.query(
        `INSERT INTO sessions (token_hash, user_id, expires_at)
         VALUES ($1, $2, now() + make_interval(secs => $3))`,
        [hashToken(token), userId, lifetimeSeconds],
      )
      reply.setCookie(cookieName, token, { ...cookieOptions(request), maxAge: lifetimeSeconds })
    },

    async findUser(request: FastifyRequest): Promise<User | undefined> {
      const token = request.cookies[cookieName]
      if (!token) return undefined
      const { rows } = await pool.query<User>(
        `SELECT users.id, users.name, users.email
         FROM sessions JOIN users ON users.id = sessions.user_id
         WHERE sessions.token_hash = $1 AND sessions.expires_at > now()`,
        [hashToken(token)],
      )
      return rows[0]
    },

    async end(request: FastifyRequest, reply: FastifyReply) {
      const token = request.cookies[cookieName]
      if (token) await pool.query('DELETE FROM sessions WHERE token_hash = $1', [hashToken(token)])
      reply.clearCookie(cookieName, cookieOptions(request))
    },
  }
}

export type Sessions = ReturnType<typeof createSessions>
