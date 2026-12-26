import type { FastifyInstance } from 'fastify'
import type pg from 'pg'
import { LIMITS, type User } from '../shared/api.js'
import { HttpError } from './errors.js'
import { hashPassword, verifyPassword } from './passwords.js'
import type { Sessions } from './sessions.js'
import { readBody, readName, readString } from './validation.js'

function readNewUser(body: unknown) {
  const fields = readBody(body)
  const name = readName(fields, 'name', LIMITS.name)
  const email = readName(fields, 'email', LIMITS.email)
  if (!/^[^\s@]+@[^\s@]+$/.test(email)) throw new HttpError(400, 'that is not an email address')

  const password = readString(fields, 'password')
  if ([...password].length < LIMITS.passwordMin) {
    throw new HttpError(400, `password must be at least ${LIMITS.passwordMin} characters`)
  }
  if ([...password].length > LIMITS.passwordMax) {
    throw new HttpError(400, `password must be at most ${LIMITS.passwordMax} characters`)
  }
  return { name, email, password }
}

const isUniqueViolation = (error: unknown) => (error as { code?: string }).code === '23505'

export function accountRoutes(api: FastifyInstance, pool: pg.Pool, sessions: Sessions) {
  // Checked when there is no such User, so that the answer takes as long either way.
  const nobodysHash = hashPassword('nobody has this password')

  api.post('/signup', { config: { public: true } }, async (request, reply) => {
    const { name, email, password } = readNewUser(request.body)
    const passwordHash = await hashPassword(password)
    const { rows } = await pool
      .query<User>('INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3) RETURNING id, name, email', [
        name,
        email,
        passwordHash,
      ])
      .catch((error: unknown) => {
        if (isUniqueViolation(error)) throw new HttpError(409, 'that email is already taken')
        throw error
      })
    const user = rows[0]!
    await sessions.start(request, reply, user.id)
    return reply.code(201).send(user)
  })

  api.post('/login', { config: { public: true } }, async (request, reply) => {
    const fields = readBody(request.body)
    const email = readString(fields, 'email').trim()
    const password = readString(fields, 'password')

    const { rows } = await pool.query<User & { password_hash: string }>(
      'SELECT id, name, email, password_hash FROM users WHERE lower(email) = lower($1)',
      [email],
    )
    const found = rows[0]
    const matches = await verifyPassword(password, found?.password_hash ?? (await nobodysHash))
    if (!found || !matches) throw new HttpError(401, 'wrong email or password')

    await sessions.start(request, reply, found.id)
    return { id: found.id, name: found.name, email: found.email } satisfies User
  })

  api.post('/logout', async (request, reply) => {
    await sessions.end(request, reply)
    return reply.code(204).send()
  })

  api.get('/me', async (request) => request.user)
}
