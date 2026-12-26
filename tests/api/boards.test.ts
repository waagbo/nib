import { beforeAll, describe, expect, test } from 'vitest'
import { type App, type Client, client, signedUp, startApp } from './helpers.ts'

let app: App
beforeAll(async () => {
  app = await startApp()
})

async function boardOf(owner: Client, name = 'Launch') {
  return (await owner.post('/api/boards', { name })).body as { id: number; name: string; ownerId: number }
}

describe('boards', () => {
  test('a new board is owned by its maker, has no lists, and is on their front page', async () => {
    const ada = await signedUp(app)
    const created = await ada.post('/api/boards', { name: '  Launch  ' })
    expect(created).toMatchObject({ status: 201, body: { name: 'Launch', ownerId: ada.user.id } })

    expect((await ada.get('/api/boards')).body).toEqual([created.body])
    expect((await ada.get(`/api/boards/${created.body.id}`)).body).toEqual({
      ...created.body,
      members: [ada.user],
      lists: [],
    })
  })

  test('a name is required', async () => {
    const ada = await signedUp(app)
    expect(await ada.post('/api/boards', { name: ' ' })).toMatchObject({ status: 400 })
  })

  test('the owner renames and deletes it', async () => {
    const ada = await signedUp(app)
    const board = await boardOf(ada)
    expect(await ada.patch(`/api/boards/${board.id}`, { name: 'Ship' })).toMatchObject({
      status: 200,
      body: { ...board, name: 'Ship' },
    })
    const list = (await ada.post(`/api/boards/${board.id}/lists`, { name: 'To do' })).body
    await ada.post(`/api/lists/${list.id}/cards`, { title: 'Mine', assigneeId: ada.user.id })
    expect((await ada.delete(`/api/boards/${board.id}`)).status).toBe(204)
    expect((await ada.get(`/api/boards/${board.id}`)).status).toBe(404)
    expect((await ada.get('/api/boards')).body).toEqual([])
  })

  test('without a login everything is 401', async () => {
    const nobody = client(app)
    expect((await nobody.get('/api/boards')).status).toBe(401)
    expect((await nobody.post('/api/boards', { name: 'x' })).status).toBe(401)
    expect((await nobody.get('/api/boards/1')).status).toBe(401)
    expect((await nobody.delete('/api/boards/1')).status).toBe(401)
  })

  test('to someone who is not a member, a board does not exist', async () => {
    const ada = await signedUp(app)
    const eve = await signedUp(app, 'Eve')
    const board = await boardOf(ada)
    const url = `/api/boards/${board.id}`
    const missing = { status: 404, body: { error: 'Not found' } }
    expect(await eve.get(url)).toMatchObject(missing)
    expect(await eve.patch(url, { name: 'Mine' })).toMatchObject(missing)
    expect(await eve.delete(url)).toMatchObject(missing)
    expect(await eve.post(`${url}/members`, { email: eve.user.email })).toMatchObject(missing)
    expect(await eve.delete(`${url}/members/${ada.user.id}`)).toMatchObject(missing)
    expect(await eve.get('/api/boards/999999')).toMatchObject(missing)
    expect(await eve.get('/api/boards/99999999999999999999')).toMatchObject(missing)
    expect(await eve.get('/api/boards/abc')).toMatchObject(missing)
    expect((await eve.get('/api/boards')).body).toEqual([])
  })
})

describe('members', () => {
  async function team() {
    const ada = await signedUp(app)
    const bob = await signedUp(app, 'Bob')
    const board = await boardOf(ada)
    const url = `/api/boards/${board.id}`
    const invited = await ada.post(`${url}/members`, { email: bob.user.email.toUpperCase() })
    return { ada, bob, board, url, invited }
  }

  test('an invitation by email takes effect at once, and members see each other', async () => {
    const { ada, bob, board, url, invited } = await team()
    expect(invited).toMatchObject({ status: 201, body: bob.user })
    expect((await bob.get('/api/boards')).body).toEqual([board])
    expect((await bob.get(url)).body.members).toEqual([ada.user, bob.user])
  })

  test('an email without an account, or already a member, gets a clear message', async () => {
    const { ada, bob, url } = await team()
    expect(await ada.post(`${url}/members`, { email: 'nobody@example.com' })).toMatchObject({
      status: 400,
      body: { error: 'No account has that email. Ask them to sign up first.' },
    })
    expect(await ada.post(`${url}/members`, { email: bob.user.email })).toMatchObject({
      status: 409,
      body: { error: 'Bob is already a member' },
    })
  })

  test('only the owner renames, deletes, invites and removes', async () => {
    const { ada, bob, url } = await team()
    const carl = await signedUp(app, 'Carl')
    await ada.post(`${url}/members`, { email: carl.user.email })
    expect((await bob.patch(url, { name: 'Mine' })).status).toBe(403)
    expect((await bob.delete(url)).status).toBe(403)
    expect((await bob.post(`${url}/members`, { email: carl.user.email })).status).toBe(403)
    expect((await bob.delete(`${url}/members/${carl.user.id}`)).status).toBe(403)
    expect((await bob.delete(`${url}/members/${ada.user.id}`)).status).toBe(403)
  })

  test('an invitation sent while the board is being deleted gets an ordinary answer', async () => {
    const ada = await signedUp(app)
    const bob = await signedUp(app, 'Bob')
    // Which one gets there first varies, so it is tried a number of times.
    for (let i = 0; i < 30; i++) {
      const url = `/api/boards/${(await boardOf(ada)).id}`
      const [deleted, invited] = await Promise.all([
        ada.delete(url),
        ada.post(`${url}/members`, { email: bob.user.email }),
      ])
      expect(deleted.status).toBe(204)
      expect([201, 404]).toContain(invited.status)
    }
  })

  test('the owner removes a member, who then has no access', async () => {
    const { ada, bob, url } = await team()
    expect((await ada.delete(`${url}/members/${bob.user.id}`)).status).toBe(204)
    expect((await bob.get(url)).status).toBe(404)
    expect((await ada.delete(`${url}/members/${bob.user.id}`)).status).toBe(404)
  })

  test('a member can leave, the owner cannot', async () => {
    const { ada, bob, url } = await team()
    expect((await bob.delete(`${url}/members/${bob.user.id}`)).status).toBe(204)
    expect((await bob.get(url)).status).toBe(404)
    expect(await ada.delete(`${url}/members/${ada.user.id}`)).toMatchObject({
      status: 400,
      body: { error: 'The owner cannot leave the board' },
    })
  })
})
