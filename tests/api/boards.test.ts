import { randomUUID } from 'node:crypto'
import pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startTestServer } from '../support/server.js'

let server: Awaited<ReturnType<typeof startTestServer>>

beforeAll(async () => {
  server = await startTestServer()
})
afterAll(async () => {
  await server?.stop()
})

/** A new User, logged in. */
async function signedUp(name = 'Ada') {
  const client = server.client()
  const { body } = await client.post('/api/signup', {
    name,
    email: `${randomUUID()}@example.com`,
    password: 'correct horse',
  })
  return Object.assign(client, { user: body as { id: number; name: string; email: string } })
}

describe('creating a Board', () => {
  it('answers 201 with the Board, its creator the Owner', async () => {
    const ada = await signedUp()

    const created = await ada.post('/api/boards', { name: '  Launch  ' })

    expect(created.status).toBe(201)
    expect(created.body).toEqual({ id: expect.any(Number), name: 'Launch', ownerId: ada.user.id })
  })
})

describe('my Boards', () => {
  it('lists only the Boards the User is a Member of', async () => {
    const ada = await signedUp()
    const grace = await signedUp('Grace')
    const first = (await ada.post('/api/boards', { name: 'Launch' })).body
    await grace.post('/api/boards', { name: 'Compiler' })
    const second = (await ada.post('/api/boards', { name: 'Hiring' })).body

    const mine = await ada.get('/api/boards')

    expect(mine.status).toBe(200)
    expect(mine.body).toEqual([first, second])
  })

  it('is empty for a new User', async () => {
    expect((await (await signedUp()).get('/api/boards')).body).toEqual([])
  })
})

/** Ada's new Board, and a User who is not a Member of it. */
async function adasBoard() {
  const ada = await signedUp()
  const stranger = await signedUp('Mallory')
  const board = (await ada.post('/api/boards', { name: 'Launch' })).body as { id: number; name: string; ownerId: number }
  return { ada, stranger, board }
}

describe('opening a Board', () => {
  it('answers 200 with the Board, its Members, the Owner among them, and its Lists', async () => {
    const { ada, board } = await adasBoard()

    const opened = await ada.get(`/api/boards/${board.id}`)

    expect(opened.status).toBe(200)
    expect(opened.body).toEqual({ ...board, members: [ada.user], lists: [] })
  })

  it('answers a User who is not a Member just as for a Board that does not exist', async () => {
    const { stranger, board } = await adasBoard()

    const theirs = await stranger.get(`/api/boards/${board.id}`)

    expect(theirs.status).toBe(404)
    expect(theirs.body).toEqual({ error: 'board not found' })
    for (const id of ['999999999', '99999999999999999999', 'abc', '-1', '1.5', `0x${board.id}`]) {
      const missing = await stranger.get(`/api/boards/${id}`)
      expect([missing.status, missing.body]).toEqual([404, theirs.body])
    }
  })
})

describe('without a login', () => {
  it.each(['GET', 'POST', 'PATCH', 'DELETE'] as const)('%s on Boards answers 401', async (method) => {
    const { board } = await adasBoard()
    const nobody = server.client()
    const path = method === 'POST' ? '/api/boards' : `/api/boards/${board.id}`

    const response = await nobody[method.toLowerCase() as 'get' | 'post' | 'patch' | 'delete'](path)

    expect(response.status).toBe(401)
  })
})

describe('renaming a Board', () => {
  it('answers 200 with the renamed Board', async () => {
    const { ada, board } = await adasBoard()

    const renamed = await ada.patch(`/api/boards/${board.id}`, { name: ' Lift-off ' })

    expect(renamed.status).toBe(200)
    expect(renamed.body).toEqual({ ...board, name: 'Lift-off' })
    expect((await ada.get('/api/boards')).body).toEqual([renamed.body])
  })

  it('answers 404 to a User who is not a Member, whatever they send, and changes nothing', async () => {
    const { ada, stranger, board } = await adasBoard()

    for (const body of [{ name: 'Mine now' }, {}]) {
      expect((await stranger.patch(`/api/boards/${board.id}`, body)).status).toBe(404)
    }
    expect((await ada.get('/api/boards')).body).toEqual([board])
  })
})

describe('a Board name', () => {
  it.each([
    ['missing', {}, 'name is required'],
    ['not text', { name: 7 }, 'name is required'],
    ['blank', { name: '   ' }, 'name must not be empty'],
    ['too long', { name: 'a'.repeat(101) }, 'name must be at most 100 characters'],
  ])('answers 400 when %s', async (_, body, error) => {
    const { ada, board } = await adasBoard()

    for (const response of [await ada.post('/api/boards', body), await ada.patch(`/api/boards/${board.id}`, body)]) {
      expect([response.status, response.body]).toEqual([400, { error }])
    }
    expect((await ada.get('/api/boards')).body).toEqual([board])
  })
})

/** Puts a User on a Board directly. Use an Invite instead once the API has one. */
async function addMember(boardId: number, userId: number) {
  const client = new pg.Client({ connectionString: server.databaseUrl })
  await client.connect()
  await client.query('INSERT INTO board_members (board_id, user_id) VALUES ($1, $2)', [boardId, userId])
  await client.end()
}

describe('deleting a Board', () => {
  it('answers 204, after which it is gone', async () => {
    const { ada, board } = await adasBoard()

    const deleted = await ada.delete(`/api/boards/${board.id}`)

    expect(deleted.status).toBe(204)
    expect((await ada.get(`/api/boards/${board.id}`)).status).toBe(404)
    expect((await ada.get('/api/boards')).body).toEqual([])
  })

  it('answers 404 to a User who is not a Member, and keeps the Board', async () => {
    const { ada, stranger, board } = await adasBoard()

    expect((await stranger.delete(`/api/boards/${board.id}`)).status).toBe(404)
    expect((await ada.get('/api/boards')).body).toEqual([board])
  })

  it('answers 403 to a Member who is not the Owner, and keeps the Board', async () => {
    const { ada, stranger: grace, board } = await adasBoard()
    await addMember(board.id, grace.user.id)

    const deleted = await grace.delete(`/api/boards/${board.id}`)

    expect(deleted.status).toBe(403)
    expect(deleted.body).toEqual({ error: 'only the Owner can delete a board' })
    expect((await ada.get('/api/boards')).body).toEqual([board])
  })
})
