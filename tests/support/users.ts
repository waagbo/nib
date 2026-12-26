import { randomUUID } from 'node:crypto'
import type { Board, User } from '../../src/shared/api.js'
import type { startTestServer } from './server.js'

/** Takes a getter, because a test file's server starts after its helpers are made. */
export function boardSetup(server: () => Awaited<ReturnType<typeof startTestServer>>) {
  /** A new User, logged in. */
  async function signedUp(name = 'Ada') {
    const client = server().client()
    const { body } = await client.post('/api/signup', {
      name,
      email: `${randomUUID()}@example.com`,
      password: 'correct horse',
    })
    return Object.assign(client, { user: body as User })
  }

  /** Ada's new Board, and a User who is not a Member of it. */
  async function adasBoard() {
    const ada = await signedUp()
    const stranger = await signedUp('Mallory')
    const board = (await ada.post('/api/boards', { name: 'Launch' })).body as Board
    return { ada, stranger, board }
  }

  return { signedUp, adasBoard }
}
