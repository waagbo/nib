import { beforeAll, describe, expect, test } from 'vitest'
import { type App, client, signedUp, startApp } from './helpers.ts'

let app: App
beforeAll(async () => {
  app = await startApp()
})

describe('accounts', () => {
  test('signing up gives the user and logs in', async () => {
    const browser = client(app)
    const signup = await browser.post('/api/signup', {
      name: 'Grace',
      email: 'grace@example.com',
      password: 'correct horse',
    })
    expect(signup.status).toBe(201)
    expect(signup.body).toEqual({ id: expect.any(Number), name: 'Grace', email: 'grace@example.com' })

    const me = await browser.get('/api/me')
    expect(me.status).toBe(200)
    expect(me.body).toEqual(signup.body)
  })

  test('logging in works with the email in any capitals', async () => {
    await signedUp(app, 'Linus')
    const linus = await signedUp(app, 'Alan')
    const browser = client(app)
    const login = await browser.post('/api/login', { email: linus.user.email.toUpperCase(), password: 'correct horse' })
    expect(login.status).toBe(200)
    expect(login.body).toEqual(linus.user)
    expect((await browser.get('/api/me')).body).toEqual(linus.user)
  })

  test('a wrong password and an unknown email get the same answer', async () => {
    const ada = await signedUp(app)
    const wrong = await client(app).post('/api/login', { email: ada.user.email, password: 'wrong horse' })
    const unknown = await client(app).post('/api/login', { email: 'nobody@example.com', password: 'correct horse' })
    expect(wrong.status).toBe(401)
    expect(unknown).toMatchObject({ status: 401, body: wrong.body })
    expect(wrong.body).toEqual({ error: 'Wrong email or password' })
  })

  test('logging out ends the session, also for a copy of the cookie', async () => {
    const ada = await signedUp(app)
    const stolen = ada.cookie
    expect((await ada.post('/api/logout')).status).toBe(204)

    const browser = client(app)
    browser.cookie = stolen
    expect(await browser.get('/api/me')).toMatchObject({ status: 401, body: { error: 'Log in first' } })
  })
})
