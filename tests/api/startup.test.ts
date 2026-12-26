import pg from 'pg'
import { describe, expect, it } from 'vitest'
import { createClient } from '../support/client.js'
import { createTestDatabase } from '../support/database.js'
import { freePort, startServerProcess } from '../support/process.js'
import { startTestServer } from '../support/server.js'

const ada = { name: 'Ada', email: 'ada@example.com', password: 'correct horse' }

describe('starting the server', () => {
  it('prepares an empty database, and starts again on it keeping the data and logins', async () => {
    const database = await createTestDatabase()
    const port = await freePort()
    const env = { DATABASE_URL: database.url, PORT: String(port) }
    const client = createClient(`http://127.0.0.1:${port}`)
    try {
      const first = await startServerProcess(env)
      expect((await client.post('/api/signup', ada)).status).toBe(201)
      expect(await first.stop()).toBe(0)

      const second = await startServerProcess(env)
      expect((await client.get('/api/me')).body).toMatchObject({ email: ada.email })
      expect(await second.stop()).toBe(0)
    } finally {
      await database.drop()
    }
  })

  it('brings Cards from before there were Assignees up to date, keeping them', async () => {
    const database = await createTestDatabase()
    const { startServer } = await import('../../src/server/server.js')
    const options = { databaseUrl: database.url, port: 0 }
    try {
      const first = await startServer(options)
      const before = createClient(first.url)
      await before.post('/api/signup', ada)
      const board = (await before.post('/api/boards', { name: 'Launch' })).body
      const list = (await before.post(`/api/boards/${board.id}/lists`, { name: 'To do' })).body
      const card = (await before.post(`/api/lists/${list.id}/cards`, { title: 'A' })).body
      await first.close()
      // The table as it was: there is no way to ask the API for this.
      const old = new pg.Client({ connectionString: database.url })
      await old.connect()
      await old.query('ALTER TABLE cards DROP COLUMN assignee_id')
      await old.end()

      const second = await startServer(options)
      const after = createClient(second.url)
      await after.post('/api/login', ada)
      expect((await after.get(`/api/boards/${board.id}`)).body.lists[0].cards).toEqual([card])
      const given = await after.patch(`/api/cards/${card.id}`, { assigneeId: board.ownerId })
      expect([given.status, given.body.assigneeId]).toEqual([200, board.ownerId])
      await second.close()
    } finally {
      await database.drop()
    }
  })

  it('copes with two servers preparing the same empty database at once', async () => {
    const database = await createTestDatabase()
    const { startServer } = await import('../../src/server/server.js')
    try {
      const servers = await Promise.all([1, 2, 3].map(() => startServer({ databaseUrl: database.url, port: 0 })))
      await Promise.all(servers.map((server) => server.close()))
    } finally {
      await database.drop()
    }
  })

  it('stops with a message when DATABASE_URL is not set', async () => {
    await expect(startServerProcess({ DATABASE_URL: '' })).rejects.toThrow('exit code 1')
  })

  it('answers unknown API addresses with JSON, never with the user interface', async () => {
    const server = await startTestServer()
    try {
      const response = await server.client().get('/api/nothing-here')
      expect(response.body).toEqual({ error: expect.any(String) })
    } finally {
      await server.stop()
    }
  })
})
