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

/** Ada's Board with a "To do" and a "Done" List, holding Cards with these titles in this order. */
async function boardWithCards(todoTitles: string[], doneTitles: string[] = []) {
  const { ada, stranger, board } = await adasBoard()
  const addList = async (name: string) => (await ada.post(`/api/boards/${board.id}/lists`, { name })).body
  const todo = await addList('To do')
  const done = await addList('Done')
  /** Card ids by title. */
  const id: Record<string, number> = {}
  for (const [list, titles] of [[todo, todoTitles], [done, doneTitles]] as const) {
    for (const title of titles) id[title] = (await ada.post(`/api/lists/${list.id}/cards`, { title })).body.id
  }
  const move = (title: string, list: { id: number }, position: unknown) =>
    ada.post(`/api/cards/${id[title]}/move`, { listId: list.id, position })
  /** Each List's Cards as the Board now shows them, as "position title". */
  const orders = async () =>
    (await ada.get(`/api/boards/${board.id}`)).body.lists.map((list: { cards: { title: string; position: number }[] }) =>
      list.cards.map((card) => `${card.position} ${card.title}`),
    )
  return { ada, stranger, board, todo, done, id, move, orders }
}

describe('moving a Card', () => {
  it.each([
    ['A', 2, ['0 B', '1 C', '2 A', '3 D']],
    ['D', 1, ['0 A', '1 D', '2 B', '3 C']],
    ['B', 1, ['0 A', '1 B', '2 C', '3 D']],
  ])('within its List: %s to position %i', async (title, position, expected) => {
    const { todo, id, move, orders } = await boardWithCards(['A', 'B', 'C', 'D'])

    const moved = await move(title, todo, position)

    expect([moved.status, moved.body]).toEqual([
      200,
      { id: id[title], listId: todo.id, title, description: '', dueDate: null, assigneeId: null, position },
    ])
    expect(await orders()).toEqual([expected, []])
  })

  it('to another List, closing the gap it leaves and making room where it goes', async () => {
    const { done, move, orders } = await boardWithCards(['A', 'B', 'C'], ['X', 'Y'])

    const moved = await move('B', done, 1)

    expect([moved.status, moved.body.listId, moved.body.position]).toEqual([200, done.id, 1])
    expect(await orders()).toEqual([
      ['0 A', '1 C'],
      ['0 X', '1 B', '2 Y'],
    ])
  })

  it('to an empty List', async () => {
    const { done, move, orders } = await boardWithCards(['A', 'B'])

    await move('A', done, 0)

    expect(await orders()).toEqual([['0 B'], ['0 A']])
  })
})

describe('the position of a move', () => {
  it.each([3, 99, 2 ** 31, 1e300])('%d is past the end, so goes to the end', async (position) => {
    const { todo, done, move, orders } = await boardWithCards(['A', 'B', 'C'], ['X'])

    expect((await move('A', todo, position)).body.position).toBe(2)
    expect((await move('B', done, position)).body.position).toBe(1)

    expect(await orders()).toEqual([
      ['0 C', '1 A'],
      ['0 X', '1 B'],
    ])
  })

  it.each([-1, 1.5, '1', null, undefined])('%j answers 400, and moves nothing', async (position) => {
    const { done, move, orders } = await boardWithCards(['A', 'B'])

    const response = await move('B', done, position)

    expect([response.status, response.body]).toEqual([400, { error: 'position must be a whole number, 0 or more' }])
    expect(await orders()).toEqual([['0 A', '1 B'], []])
  })
})

describe('the List of a move', () => {
  const error = 'that list is not on this board, or has been deleted'

  it('answers 400 to a List on another Board, even one of the User’s own, and moves nothing', async () => {
    const { ada, move, orders } = await boardWithCards(['A', 'B'])
    const other = (await ada.post('/api/boards', { name: 'Other' })).body
    const list = (await ada.post(`/api/boards/${other.id}/lists`, { name: 'Elsewhere' })).body

    const response = await move('A', list, 0)

    expect([response.status, response.body]).toEqual([400, { error }])
    expect(await orders()).toEqual([['0 A', '1 B'], []])
    expect((await ada.get(`/api/boards/${other.id}`)).body.lists[0].cards).toEqual([])
  })

  it.each([999_999_999, 2 ** 31, -1, 1.5, '1', null, undefined])('answers 400 to %j', async (listId) => {
    const { ada, id, orders } = await boardWithCards(['A'])

    const response = await ada.post(`/api/cards/${id.A}/move`, { listId, position: 0 })

    expect([response.status, response.body]).toEqual([400, { error }])
    expect(await orders()).toEqual([['0 A'], []])
  })
})

describe('who can move a Card', () => {
  it('lets any Member', async () => {
    const { ada, stranger: grace, board, done, id, orders } = await boardWithCards(['A'])
    await ada.post(`/api/boards/${board.id}/members`, { email: grace.user.email })

    const response = await grace.post(`/api/cards/${id.A}/move`, { listId: done.id, position: 0 })

    expect(response.status).toBe(200)
    expect(await orders()).toEqual([[], ['0 A']])
  })

  it('answers 404 to a User who is not a Member, whatever they send, and moves nothing', async () => {
    const { stranger, done, id, orders } = await boardWithCards(['A'])

    for (const card of [id.A, 999_999_999, 'abc']) {
      for (const body of [{ listId: done.id, position: 0 }, {}]) {
        const response = await stranger.post(`/api/cards/${card}/move`, body)
        expect([response.status, response.body]).toEqual([404, { error: 'card not found' }])
      }
    }
    expect(await orders()).toEqual([['0 A'], []])
  })

  it('answers 401 without a login', async () => {
    const { done, id } = await boardWithCards(['A'])

    const response = await server.client().post(`/api/cards/${id.A}/move`, { listId: done.id, position: 0 })

    expect(response.status).toBe(401)
  })

  it('answers 404 for a Card already deleted', async () => {
    const { ada, done, id, move } = await boardWithCards(['A'])
    await ada.delete(`/api/cards/${id.A}`)

    const response = await move('A', done, 0)

    expect([response.status, response.body]).toEqual([404, { error: 'card not found' }])
  })
})

describe('moves arriving at once', () => {
  const titles = ['A', 'B', 'C', 'D', 'E', 'F']
  /** Each List's positions count from 0, and every Card is in just one of them. */
  function expectContiguous(orders: string[][], expected: string[]) {
    for (const list of orders) {
      expect(list.map((card) => Number(card.split(' ')[0]))).toEqual(list.map((_, position) => position))
    }
    expect(orders.flat().map((card) => card.split(' ')[1]).sort()).toEqual(expected)
  }

  it('keep positions contiguous in both Lists, among adds and deletes', async () => {
    const { ada, todo, done, id, move, orders } = await boardWithCards(titles, ['X', 'Y'])
    const add = (list: { id: number }, title: string) => ada.post(`/api/lists/${list.id}/cards`, { title })

    const answers = await Promise.all([
      move('A', done, 0),
      move('B', done, 1),
      add(todo, 'G'),
      move('X', todo, 2),
      move('C', todo, 0),
      add(done, 'H'),
      move('D', done, 99),
      ada.delete(`/api/cards/${id.E}`),
      move('Y', done, 0),
    ])

    expect(answers.map((response) => response.status)).toEqual([200, 200, 201, 200, 200, 201, 200, 204, 200])
    expectContiguous(await orders(), ['A', 'B', 'C', 'D', 'F', 'G', 'H', 'X', 'Y'])
  })

  it('of one Card leave it in one place', async () => {
    const { todo, done, move, orders } = await boardWithCards(titles)

    await Promise.all([move('C', done, 0), move('C', todo, 0), move('C', done, 0), move('C', todo, 4)])

    expectContiguous(await orders(), titles)
  })

  it('to a List being deleted answer 200 or 400, and lose no other Card', async () => {
    const { ada, done, move, orders } = await boardWithCards(['A', 'B'])

    const [deleted, moved] = await Promise.all([ada.delete(`/api/lists/${done.id}`), move('A', done, 0)])

    expect(deleted.status).toBe(204)
    expect([200, 400]).toContain(moved.status)
    expect(await orders()).toEqual([moved.status === 200 ? ['0 B'] : ['0 A', '1 B']])
  })
})
