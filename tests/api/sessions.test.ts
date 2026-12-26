import { setTimeout as sleep } from 'node:timers/promises'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startTestServer } from '../support/server.js'

let server: Awaited<ReturnType<typeof startTestServer>>
let user: unknown
const credentials = { email: 'ada@example.com', password: 'correct horse' }

beforeAll(async () => {
  server = await startTestServer()
  user = (await server.client().post('/api/signup', { name: 'Ada', ...credentials })).body
})
afterAll(async () => {
  await server?.stop()
})

async function loggedIn() {
  const client = server.client()
  await client.post('/api/login', credentials)
  return client
}

describe('logging in', () => {
  it('answers 200 with the User and logs them in', async () => {
    const client = server.client()

    const login = await client.post('/api/login', credentials)

    expect(login.status).toBe(200)
    expect(login.body).toEqual(user)
    expect((await client.get('/api/me')).body).toEqual(user)
  })

  it('finds the User however the email is capitalised', async () => {
    const login = await server.client().post('/api/login', { ...credentials, email: ' ADA@Example.com ' })

    expect(login.status).toBe(200)
  })

  it.each([
    ['the password is wrong', { ...credentials, password: 'wrong horse' }],
    ['there is no such email', { ...credentials, email: 'nobody@example.com' }],
  ])('answers 401 without saying which was wrong when %s', async (_, body) => {
    const client = server.client()

    const login = await client.post('/api/login', body)

    expect(login.status).toBe(401)
    expect(login.body).toEqual({ error: 'wrong email or password' })
    expect(login.setCookies).toEqual([])
  })

  it('answers 400 when a field is missing', async () => {
    const login = await server.client().post('/api/login', { email: credentials.email })

    expect(login.status).toBe(400)
    expect(login.body).toEqual({ error: 'password is required' })
  })
})

describe('the login cookie', () => {
  it('lasts 30 days, is hidden from scripts and is not sent on cross-site changes', async () => {
    const login = await server.client().post('/api/login', credentials)

    const [cookie = ''] = login.setCookies
    expect(cookie).toContain('Max-Age=2592000')
    expect(cookie).toContain('HttpOnly')
    expect(cookie).toContain('SameSite=Lax')
    expect(cookie).toContain('Path=/')
    expect(cookie).not.toContain('Secure')
  })

  it('is marked secure when served over HTTPS', async () => {
    const login = await server.client().post('/api/login', credentials, { 'x-forwarded-proto': 'https' })

    expect(login.setCookies[0]).toContain('Secure')
  })

  it('stops working when the session runs out', async () => {
    const shortLived = await startTestServer({ sessionSeconds: 1 })
    try {
      const client = shortLived.client()
      await client.post('/api/signup', { name: 'Ada', ...credentials })
      expect((await client.get('/api/me')).status).toBe(200)

      await sleep(1500)

      expect((await client.get('/api/me')).status).toBe(401)
    } finally {
      await shortLived.stop()
    }
  })
})

describe('logging out', () => {
  it('answers 204 and ends that login, even for someone who kept the cookie', async () => {
    const client = await loggedIn()
    const elsewhere = await loggedIn()
    const kept = [...client.cookies].map(([name, value]) => `${name}=${value}`).join('; ')

    const logout = await client.post('/api/logout')

    expect(logout.status).toBe(204)
    expect(client.cookies.size).toBe(0)
    const replay = await server.client().post('/api/logout', undefined, { cookie: kept })
    expect(replay.status).toBe(401)
    expect((await elsewhere.get('/api/me')).status).toBe(200)
  })
})

describe('without a login', () => {
  it.each([
    ['GET', '/api/me'],
    ['POST', '/api/logout'],
    ['GET', '/api/boards'],
    ['GET', '/api/signup'],
  ])('%s %s answers 401', async (method, path) => {
    const client = server.client()

    const response = method === 'GET' ? await client.get(path) : await client.post(path)

    expect(response.status).toBe(401)
    expect(response.body).toEqual({ error: expect.any(String) })
  })

  it('treats a made-up cookie the same', async () => {
    const response = await server.client().post('/api/logout', undefined, { cookie: 'session=made-up' })

    expect(response.status).toBe(401)
  })
})

it('answers 404 to a logged-in User asking for something that does not exist', async () => {
  const response = await (await loggedIn()).get('/api/nothing-here')

  expect(response.status).toBe(404)
  expect(response.body).toEqual({ error: 'not found' })
})

it.each(['/api/%', '/api/boards/%E0%A4%A'])('answers a badly encoded address, %s, in the same error shape', async (path) => {
  const response = await server.client().get(path)

  expect(response.status).toBe(400)
  expect(response.body).toEqual({ error: expect.any(String) })
})
