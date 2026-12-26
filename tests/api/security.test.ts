import pg from 'pg'
import { beforeAll, describe, expect, test, vi } from 'vitest'
import { type App, client, freshDatabase, signedUp, startApp } from './helpers.ts'

let app: App
let databaseUrl: string
beforeAll(async () => {
  databaseUrl = await freshDatabase()
  app = await startApp({ databaseUrl })
})

const account = { name: 'Ada', email: 'ada@example.org', password: 'correct horse' }

describe('the session cookie', () => {
  test('is HttpOnly and SameSite=Lax, lasts 30 days, and is Secure only over HTTPS', async () => {
    const plain = await client(app).post('/api/signup', account)
    expect(plain.setCookie).toMatchObject({ httpOnly: true, sameSite: 'Lax', maxAge: 2_592_000, path: '/' })
    expect(plain.setCookie?.secure).toBeUndefined()

    const https = await app.inject({
      method: 'POST',
      url: '/api/login',
      headers: { 'x-forwarded-proto': 'https' },
      payload: { email: account.email, password: account.password },
    })
    expect(https.cookies[0]).toMatchObject({ secure: true })
  })

  test('stops working after 30 days', async () => {
    const ada = await signedUp(app)
    // Nothing in the API can age a session, so the test moves its expiry back in the database.
    const db = new pg.Client({ connectionString: databaseUrl })
    await db.connect()
    const left = await db.query(
      `UPDATE sessions SET expires_at = expires_at - interval '30 days 1 minute' WHERE user_id = $1
       RETURNING expires_at > now() AS alive`,
      [ada.user.id],
    )
    await db.end()
    expect(left.rows).toEqual([{ alive: false }])
    expect((await ada.get('/api/me')).status).toBe(401)
  })
})

describe('input', () => {
  test('an email belongs to one account, capitals or not', async () => {
    const ada = await signedUp(app)
    const again = await client(app).post('/api/signup', { ...account, email: ada.user.email.toUpperCase() })
    expect(again).toMatchObject({ status: 409, body: { error: 'That email already has an account' } })
  })

  test.each([
    ['a short password', { password: '1234567' }, 'A password needs at least 8 characters'],
    ['no name', { name: '   ' }, 'Name is required'],
    ['a long name', { name: 'a'.repeat(101) }, 'Name can have up to 100 characters'],
    ['no email', { email: undefined }, 'Email is required'],
    ['something that is not an email', { email: 'ada' }, 'That is not an email address'],
    ['a number as name', { name: 7 }, 'Name must be text'],
    ['a NUL character', { name: 'a\u0000b' }, 'Name has a character that cannot be saved'],
  ])('signing up with %s is refused', async (_what, change, error) => {
    const response = await client(app).post('/api/signup', { ...account, email: 'new@example.org', ...change })
    expect(response).toMatchObject({ status: 400, body: { error } })
  })

  test.each([
    ['a form', 'application/x-www-form-urlencoded', 'email=a%40b.c&password=x', 415],
    ['plain text', 'text/plain', '{"email":"a@b.c","password":"x"}', 415],
    ['broken JSON', 'application/json', '{', 400],
    ['JSON that is not an object', 'application/json', 'null', 400],
  ])('a body that is %s is refused', async (_what, type, payload, status) => {
    const response = await app.inject({ method: 'POST', url: '/api/login', headers: { 'content-type': type }, payload })
    expect(response.statusCode).toBe(status)
    expect(response.json()).toEqual({ error: expect.any(String) })
  })

  test('an unknown API address is 404 with an error', async () => {
    expect(await client(app).get('/api/nothing')).toMatchObject({ status: 404, body: { error: 'Not found' } })
  })
})

describe('limits', () => {
  const wrong = (email: string) => ({ email, password: 'wrong horse' })

  test('after 10 failed logins for one email from one address, the next are refused', async () => {
    const ada = await signedUp(app)
    const attacker = client(app, '198.51.100.1')
    for (let i = 0; i < 10; i++) {
      expect((await attacker.post('/api/login', wrong(ada.user.email))).status).toBe(401)
    }
    const right = { email: ada.user.email.toUpperCase(), password: 'correct horse' }
    expect(await attacker.post('/api/login', right)).toMatchObject({
      status: 429,
      body: { error: 'Too many attempts. Try again later.' },
    })
    expect((await client(app, '198.51.100.2').post('/api/login', right)).status).toBe(200)
    const other = await signedUp(app, 'Bob')
    expect((await attacker.post('/api/login', wrong(other.user.email))).status).toBe(401)
  })

  test('spelling the email another way that the database reads as the same does not start a new count', async () => {
    await client(app).post('/api/signup', { ...account, email: 'iris@example.org' })
    const attacker = client(app, '198.51.100.7')
    for (let i = 0; i < 10; i++) await attacker.post('/api/login', wrong('iris@example.org'))
    // A capital I with a dot is "i" to PostgreSQL, so this is the same account.
    expect((await attacker.post('/api/login', wrong('İris@example.org'))).status).toBe(429)
  })

  test('attempts made at the same moment are all counted', async () => {
    const ada = await signedUp(app)
    const attacker = client(app, '198.51.100.3')
    const answers = await Promise.all(
      Array.from({ length: 15 }, () => attacker.post('/api/login', wrong(ada.user.email))),
    )
    expect(answers.filter((a) => a.status === 429)).toHaveLength(5)
  })

  test('the count is forgotten after 15 minutes', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      const attacker = client(app, '198.51.100.4')
      for (let i = 0; i < 10; i++) await attacker.post('/api/login', wrong('x@example.org'))
      vi.advanceTimersByTime(14 * 60_000)
      expect((await attacker.post('/api/login', wrong('x@example.org'))).status).toBe(429)
      vi.advanceTimersByTime(61_000)
      expect((await attacker.post('/api/login', wrong('x@example.org'))).status).toBe(401)
    } finally {
      vi.useRealTimers()
    }
  })

  test('one address can sign up 20 times in an hour', async () => {
    const script = client(app, '198.51.100.5')
    for (let i = 0; i < 20; i++) {
      expect((await script.post('/api/signup', { ...account, email: `bot${i}@example.org` })).status).toBe(201)
    }
    expect((await script.post('/api/signup', { ...account, email: 'bot20@example.org' })).status).toBe(429)
  })

  test('an address claimed by a client on the internet is not believed', async () => {
    const attempt = (claimed: string) =>
      app.inject({
        method: 'POST',
        url: '/api/login',
        remoteAddress: '198.51.100.6',
        headers: { 'x-forwarded-for': claimed },
        payload: wrong('y@example.org'),
      })
    for (let i = 0; i < 10; i++) await attempt(`192.0.2.${i}`)
    expect((await attempt('192.0.2.99')).statusCode).toBe(429)
  })
})
