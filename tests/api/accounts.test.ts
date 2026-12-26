import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startTestServer } from '../support/server.js'

let server: Awaited<ReturnType<typeof startTestServer>>
beforeAll(async () => {
  server = await startTestServer()
})
afterAll(async () => {
  await server?.stop()
})

const ada = { name: 'Ada Lovelace', email: 'ada@example.com', password: 'correct horse' }

describe('signing up', () => {
  it('answers 201 with the User and logs them in', async () => {
    const client = server.client()

    const signup = await client.post('/api/signup', ada)

    expect(signup.status).toBe(201)
    expect(signup.body).toEqual({ id: expect.any(Number), name: 'Ada Lovelace', email: 'ada@example.com' })
    const me = await client.get('/api/me')
    expect(me.status).toBe(200)
    expect(me.body).toEqual(signup.body)
  })

  it.each(['taken@example.com', 'TAKEN@Example.COM', '  taken@example.com '])(
    'answers 409 when the email is taken, written as "%s"',
    async (email) => {
      await server.client().post('/api/signup', { ...ada, email: 'taken@example.com' })

      const again = await server.client().post('/api/signup', { ...ada, email })

      expect(again.status).toBe(409)
      expect(again.body).toEqual({ error: 'that email is already taken' })
    },
  )

  it('makes only one User when the same email signs up twice at once', async () => {
    const results = await Promise.all(
      ['race@example.com', 'Race@example.com'].map((email) => server.client().post('/api/signup', { ...ada, email })),
    )

    expect(results.map((r) => r.status).sort()).toEqual([201, 409])
  })

  it('needs a password of at least 8 characters', async () => {
    const seven = await server.client().post('/api/signup', { ...ada, email: 'seven@example.com', password: '1234567' })
    expect(seven.status).toBe(400)
    expect(seven.body).toEqual({ error: 'password must be at least 8 characters' })

    const eight = await server.client().post('/api/signup', { ...ada, email: 'eight@example.com', password: '12345678' })
    expect(eight.status).toBe(201)
  })

  it('trims the name and email', async () => {
    const signup = await server
      .client()
      .post('/api/signup', { ...ada, name: '  Grace  ', email: ' grace@example.com ' })

    expect(signup.body).toMatchObject({ name: 'Grace', email: 'grace@example.com' })
  })

  it.each([
    ['no body', undefined],
    ['a body that is not an object', '[1]'],
    ['a body that is not JSON', '{nope'],
    ['a missing name', { email: 'x@example.com', password: ada.password }],
    ['a blank name', { ...ada, email: 'x@example.com', name: '   ' }],
    ['a very long name', { ...ada, email: 'x@example.com', name: 'a'.repeat(101) }],
    ['a name that is not text', { ...ada, email: 'x@example.com', name: 7 }],
    ['a name with a NUL character', { ...ada, email: 'x@example.com', name: 'a\u0000b' }],
    ['an email without @', { ...ada, email: 'example.com' }],
    ['a very long email', { ...ada, email: `${'a'.repeat(250)}@example.com` }],
    ['a very long password', { ...ada, email: 'x@example.com', password: 'a'.repeat(1001) }],
  ])('answers 400 with an error for %s', async (_, body) => {
    const response = await server.client().post('/api/signup', body)

    expect(response.status).toBe(400)
    expect(response.body).toEqual({ error: expect.any(String) })
  })

  it('accepts only JSON, so another site cannot post a form here', async () => {
    const response = await server
      .client()
      .post('/api/signup', JSON.stringify({ ...ada, email: 'form@example.com' }), { 'content-type': 'text/plain' })

    expect(response.status).toBe(415)
    expect(response.body).toEqual({ error: expect.any(String) })
  })
})
