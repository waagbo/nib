import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startTestServer } from '../support/server.js'
import { boardSetup } from '../support/users.js'

let server: Awaited<ReturnType<typeof startTestServer>>
const { adasBoard } = boardSetup(() => server)

beforeAll(async () => {
  server = await startTestServer()
})
afterAll(async () => {
  await server?.stop()
})

/** Ada's Board with these Lists on it, added in this order. */
async function boardWithLists(...names: string[]) {
  const { ada, stranger, board } = await adasBoard()
  const added = []
  for (const name of names) added.push((await ada.post(`/api/boards/${board.id}/lists`, { name })).body)
  /** The Board's Lists as it now shows them. */
  const lists = async () => (await ada.get(`/api/boards/${board.id}`)).body.lists
  const order = async () =>
    (await lists()).map((list: { name: string; position: number }) => `${list.position} ${list.name}`)
  return { ada, stranger, board, added, lists, order }
}

describe('adding a List', () => {
  it('answers 201 with the List, placed last, and the Board includes its Lists in order', async () => {
    const { ada, board, lists } = await boardWithLists()

    const first = await ada.post(`/api/boards/${board.id}/lists`, { name: '  To do  ' })
    const second = await ada.post(`/api/boards/${board.id}/lists`, { name: 'Doing' })

    expect([first.status, first.body]).toEqual([201, { id: expect.any(Number), name: 'To do', position: 0 }])
    expect([second.status, second.body]).toEqual([201, { id: expect.any(Number), name: 'Doing', position: 1 }])
    expect(await lists()).toEqual([
      { ...first.body, cards: [] },
      { ...second.body, cards: [] },
    ])
  })
})

describe('renaming and reordering a List', () => {
  it('answers 200 with the renamed List, in the same place', async () => {
    const { ada, added, order } = await boardWithLists('To do', 'Doing')

    const renamed = await ada.patch(`/api/lists/${added[1].id}`, { name: ' In progress ' })

    expect([renamed.status, renamed.body]).toEqual([200, { id: added[1].id, name: 'In progress', position: 1 }])
    expect(await order()).toEqual(['0 To do', '1 In progress'])
  })

  it.each([
    ['A', 2, ['0 B', '1 C', '2 A', '3 D']],
    ['D', 1, ['0 A', '1 D', '2 B', '3 C']],
    ['B', 1, ['0 A', '1 B', '2 C', '3 D']],
    ['B', 99, ['0 A', '1 C', '2 D', '3 B']],
    ['B', 1e20, ['0 A', '1 C', '2 D', '3 B']],
  ])('moves %s to position %d, the others making room', async (name, position, expected) => {
    const { ada, added, order } = await boardWithLists('A', 'B', 'C', 'D')
    const { id } = added.find((list) => list.name === name)

    const moved = await ada.patch(`/api/lists/${id}`, { position })

    const landed = expected.findIndex((entry) => entry.endsWith(name))
    expect([moved.status, moved.body]).toEqual([200, { id, name, position: landed }])
    expect(await order()).toEqual(expected)
  })

  it('takes a name and a position together', async () => {
    const { ada, added, order } = await boardWithLists('A', 'B')

    const changed = await ada.patch(`/api/lists/${added[1].id}`, { name: 'Z', position: 0 })

    expect(changed.body).toEqual({ id: added[1].id, name: 'Z', position: 0 })
    expect(await order()).toEqual(['0 Z', '1 A'])
  })
})

describe('deleting a List', () => {
  it('answers 204, and the Lists after it move up', async () => {
    const { ada, added, order } = await boardWithLists('A', 'B', 'C')

    const deleted = await ada.delete(`/api/lists/${added[1].id}`)

    expect(deleted.status).toBe(204)
    expect(await order()).toEqual(['0 A', '1 C'])
  })

  it('answers 404 for a List already deleted', async () => {
    const { ada, added } = await boardWithLists('A')
    const path = `/api/lists/${added[0].id}`
    await ada.delete(path)

    for (const response of [await ada.delete(path), await ada.patch(path, { name: 'B' })]) {
      expect([response.status, response.body]).toEqual([404, { error: 'list not found' }])
    }
  })

  it('goes with its Board', async () => {
    const { ada, board, added } = await boardWithLists('A')

    expect((await ada.delete(`/api/boards/${board.id}`)).status).toBe(204)
    expect((await ada.delete(`/api/lists/${added[0].id}`)).status).toBe(404)
  })
})

describe('who can change Lists', () => {
  it('lets any Member add, change and delete them', async () => {
    const { ada, stranger: grace, board, added, order } = await boardWithLists('A')
    await ada.post(`/api/boards/${board.id}/members`, { email: grace.user.email })

    expect((await grace.post(`/api/boards/${board.id}/lists`, { name: 'B' })).status).toBe(201)
    expect((await grace.patch(`/api/lists/${added[0].id}`, { position: 1 })).status).toBe(200)
    expect(await order()).toEqual(['0 B', '1 A'])
    expect((await grace.delete(`/api/lists/${added[0].id}`)).status).toBe(204)
  })

  it('answers 404 to a User who is not a Member, whatever they send, and changes nothing', async () => {
    const { stranger, board, added, order } = await boardWithLists('A', 'B')

    const add = await stranger.post(`/api/boards/${board.id}/lists`, {})
    expect([add.status, add.body]).toEqual([404, { error: 'board not found' }])
    for (const id of [added[1].id, '999999999', '99999999999999999999', 'abc']) {
      for (const response of [
        await stranger.patch(`/api/lists/${id}`, { position: 0 }),
        await stranger.patch(`/api/lists/${id}`, {}),
        await stranger.delete(`/api/lists/${id}`),
      ]) {
        expect([response.status, response.body]).toEqual([404, { error: 'list not found' }])
      }
    }
    expect(await order()).toEqual(['0 A', '1 B'])
  })

  it('answers 401 without a login', async () => {
    const { board, added } = await boardWithLists('A')
    const nobody = server.client()

    expect((await nobody.post(`/api/boards/${board.id}/lists`, { name: 'B' })).status).toBe(401)
    expect((await nobody.patch(`/api/lists/${added[0].id}`, { name: 'B' })).status).toBe(401)
    expect((await nobody.delete(`/api/lists/${added[0].id}`)).status).toBe(401)
  })
})

describe('invalid input for a List', () => {
  it.each([
    ['missing', {}, 'name is required'],
    ['blank', { name: '   ' }, 'name must not be empty'],
    ['too long', { name: 'a'.repeat(101) }, 'name must be at most 100 characters'],
  ])('answers 400 when the name of a new one is %s', async (_, body, error) => {
    const { ada, board, order } = await boardWithLists()

    const added = await ada.post(`/api/boards/${board.id}/lists`, body)

    expect([added.status, added.body]).toEqual([400, { error }])
    expect(await order()).toEqual([])
  })

  const badPosition = 'position must be a whole number, 0 or more'
  it.each([
    [{}, 'name or position is required'],
    [{ name: '' }, 'name must not be empty'],
    [{ name: null }, 'name is required'],
    [{ position: -1 }, badPosition],
    [{ position: 0.5 }, badPosition],
    [{ position: '0' }, badPosition],
    [{ position: null }, badPosition],
    [{ name: 'Z', position: -1 }, badPosition],
  ])('answers 400 to the change %j, and changes nothing', async (body, error) => {
    const { ada, added, order } = await boardWithLists('A', 'B')

    const changed = await ada.patch(`/api/lists/${added[1].id}`, body)

    expect([changed.status, changed.body]).toEqual([400, { error }])
    expect(await order()).toEqual(['0 A', '1 B'])
  })
})

describe('requests arriving at once', () => {
  const positions = async (lists: () => Promise<{ position: number }[]>) =>
    (await lists()).map((list) => list.position)

  it('gives every added List its own place', async () => {
    const { ada, board, lists } = await boardWithLists()

    const added = await Promise.all(
      Array.from({ length: 10 }, (_, i) => ada.post(`/api/boards/${board.id}/lists`, { name: `${i}` })),
    )

    expect(added.map((response) => response.status)).toEqual(Array(10).fill(201))
    expect(await positions(lists)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9])
  })

  it('keeps positions contiguous through adds, moves and deletes', async () => {
    const { ada, board, added, lists } = await boardWithLists('A', 'B', 'C', 'D', 'E', 'F')
    const path = (i: number) => `/api/lists/${added[i].id}`

    const answers = await Promise.all([
      ada.delete(path(0)),
      ada.patch(path(1), { position: 5 }),
      ada.post(`/api/boards/${board.id}/lists`, { name: 'G' }),
      ada.delete(path(2)),
      ada.patch(path(3), { position: 0 }),
      ada.post(`/api/boards/${board.id}/lists`, { name: 'H' }),
      ada.delete(path(4)),
      ada.patch(path(5), { position: 1 }),
    ])

    expect(answers.map((response) => response.status)).toEqual([204, 200, 201, 204, 200, 201, 204, 200])
    expect(await positions(lists)).toEqual([0, 1, 2, 3, 4])
  })
})
