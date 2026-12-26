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

/** Ada's Board with a "To do" and a "Done" List, and these Cards in "To do", added in this order. */
async function boardWithCards(...titles: string[]) {
  const { ada, stranger, board } = await adasBoard()
  const todo = (await ada.post(`/api/boards/${board.id}/lists`, { name: 'To do' })).body
  const done = (await ada.post(`/api/boards/${board.id}/lists`, { name: 'Done' })).body
  const added = []
  for (const title of titles) added.push((await ada.post(`/api/lists/${todo.id}/cards`, { title })).body)
  /** The Cards of a List as the Board now shows them. */
  const cards = async (list = todo) =>
    (await ada.get(`/api/boards/${board.id}`)).body.lists.find((l: { id: number }) => l.id === list.id).cards
  const order = async (list = todo) =>
    (await cards(list)).map((card: { title: string; position: number }) => `${card.position} ${card.title}`)
  return { ada, stranger, board, todo, done, added, cards, order }
}

const empty = { description: '', dueDate: null, assigneeId: null }

describe('adding a Card', () => {
  it('answers 201 with the Card, placed last, and the Board includes each List’s Cards in order', async () => {
    const { ada, todo, done, cards } = await boardWithCards()

    const first = await ada.post(`/api/lists/${todo.id}/cards`, { title: '  Write brief  ' })
    const second = await ada.post(`/api/lists/${todo.id}/cards`, {
      title: 'Book venue',
      description: 'For 40 people',
      dueDate: '2027-03-01',
    })
    const other = await ada.post(`/api/lists/${done.id}/cards`, { title: 'Pick a date' })

    expect([first.status, first.body]).toEqual([
      201,
      { id: expect.any(Number), listId: todo.id, title: 'Write brief', ...empty, position: 0 },
    ])
    expect([second.status, second.body]).toEqual([
      201,
      {
        id: expect.any(Number),
        listId: todo.id,
        title: 'Book venue',
        description: 'For 40 people',
        dueDate: '2027-03-01',
        assigneeId: null,
        position: 1,
      },
    ])
    expect(other.body.position).toBe(0)
    expect(await cards(todo)).toEqual([first.body, second.body])
    expect(await cards(done)).toEqual([other.body])
  })
})

describe('editing a Card', () => {
  it('answers 200 with the Card, changing only the fields sent', async () => {
    const { ada, added, cards } = await boardWithCards('A')
    const path = `/api/cards/${added[0].id}`

    const titled = await ada.patch(path, { title: '  Alpha ' })
    const described = await ada.patch(path, { description: '  Two\nlines ' })
    const dated = await ada.patch(path, { dueDate: '2027-03-01' })
    const emptied = await ada.patch(path, { description: '' })

    expect([titled.status, titled.body]).toEqual([200, { ...added[0], title: 'Alpha' }])
    expect(described.body).toEqual({ ...titled.body, description: '  Two\nlines ' })
    expect(dated.body).toEqual({ ...described.body, dueDate: '2027-03-01' })
    expect(emptied.body).toEqual({ ...dated.body, description: '' })
    expect(await cards()).toEqual([emptied.body])
  })
})

describe('a due date', () => {
  it.each(['2027-03-01', '2028-02-29', '0001-01-01', '9999-12-31'])('%s comes back as sent', async (dueDate) => {
    const { ada, todo, cards } = await boardWithCards()

    const added = await ada.post(`/api/lists/${todo.id}/cards`, { title: 'A', dueDate })

    expect(added.body.dueDate).toBe(dueDate)
    expect((await cards())[0].dueDate).toBe(dueDate)
  })

  it('can be cleared', async () => {
    const { ada, todo, cards } = await boardWithCards()
    const { body } = await ada.post(`/api/lists/${todo.id}/cards`, { title: 'A', dueDate: '2027-03-01' })

    const cleared = await ada.patch(`/api/cards/${body.id}`, { dueDate: null })

    expect([cleared.status, cleared.body.dueDate]).toEqual([200, null])
    expect((await cards())[0].dueDate).toBeNull()
  })

  it.each([
    '2027-02-30',
    '2027-02-29',
    '2027-13-01',
    '2027-00-10',
    '0000-01-01',
    '2027-3-1',
    '2027-03-01T00:00:00Z',
    'tomorrow',
    '',
    20270301,
  ])('answers 400 to %j, and changes nothing', async (dueDate) => {
    const { ada, todo, added, cards } = await boardWithCards('A')
    const error = 'dueDate must be a date such as 2027-03-01, or null'

    for (const response of [
      await ada.post(`/api/lists/${todo.id}/cards`, { title: 'B', dueDate }),
      await ada.patch(`/api/cards/${added[0].id}`, { title: 'Z', dueDate }),
    ]) {
      expect([response.status, response.body]).toEqual([400, { error }])
    }
    expect(await cards()).toEqual(added)
  })
})

describe('invalid input for a Card', () => {
  it.each([
    [{}, 'title is required'],
    [{ title: '  ' }, 'title must not be empty'],
    [{ title: 'a'.repeat(201) }, 'title must be at most 200 characters'],
    [{ title: 'B', description: null }, 'description is required'],
    [{ title: 'B', description: 'a'.repeat(10_001) }, 'description must be at most 10000 characters'],
  ])('answers 400 to a new one like this (%#)', async (body, error) => {
    const { ada, todo, added, cards } = await boardWithCards('A')

    const response = await ada.post(`/api/lists/${todo.id}/cards`, body)

    expect([response.status, response.body]).toEqual([400, { error }])
    expect(await cards()).toEqual(added)
  })

  it.each([
    [{}, 'title, description, dueDate or assigneeId is required'],
    [{ title: '' }, 'title must not be empty'],
    [{ title: null }, 'title is required'],
    [{ title: 'Z', description: 7 }, 'description is required'],
  ])('answers 400 to the change %j, and changes nothing', async (body, error) => {
    const { ada, added, cards } = await boardWithCards('A')

    const response = await ada.patch(`/api/cards/${added[0].id}`, body)

    expect([response.status, response.body]).toEqual([400, { error }])
    expect(await cards()).toEqual(added)
  })
})

describe('deleting a Card', () => {
  it('answers 204, and the Cards after it move up', async () => {
    const { ada, added, order } = await boardWithCards('A', 'B', 'C')

    const deleted = await ada.delete(`/api/cards/${added[1].id}`)

    expect(deleted.status).toBe(204)
    expect(await order()).toEqual(['0 A', '1 C'])
  })

  it('answers 404 for a Card already deleted', async () => {
    const { ada, added } = await boardWithCards('A')
    const path = `/api/cards/${added[0].id}`
    await ada.delete(path)

    for (const response of [await ada.delete(path), await ada.patch(path, { title: 'B' })]) {
      expect([response.status, response.body]).toEqual([404, { error: 'card not found' }])
    }
  })

  it.each(['List', 'Board'])('happens to every Card when its %s is deleted', async (what) => {
    const { ada, board, todo, added } = await boardWithCards('A', 'B')

    const path = what === 'List' ? `/api/lists/${todo.id}` : `/api/boards/${board.id}`
    expect((await ada.delete(path)).status).toBe(204)

    for (const card of added) expect((await ada.delete(`/api/cards/${card.id}`)).status).toBe(404)
  })
})

describe('who can change Cards', () => {
  it('lets any Member add, change and delete them', async () => {
    const { ada, stranger: grace, board, todo, added, order } = await boardWithCards('A')
    await ada.post(`/api/boards/${board.id}/members`, { email: grace.user.email })

    expect((await grace.post(`/api/lists/${todo.id}/cards`, { title: 'B' })).status).toBe(201)
    expect((await grace.patch(`/api/cards/${added[0].id}`, { title: 'Z' })).status).toBe(200)
    expect(await order()).toEqual(['0 Z', '1 B'])
    expect((await grace.delete(`/api/cards/${added[0].id}`)).status).toBe(204)
  })

  it('answers 404 to a User who is not a Member, whatever they send, and changes nothing', async () => {
    const { stranger, todo, added, cards } = await boardWithCards('A')

    const add = await stranger.post(`/api/lists/${todo.id}/cards`, {})
    expect([add.status, add.body]).toEqual([404, { error: 'list not found' }])
    for (const id of [added[0].id, '999999999', '99999999999999999999', 'abc']) {
      for (const response of [
        await stranger.patch(`/api/cards/${id}`, { title: 'Z' }),
        await stranger.patch(`/api/cards/${id}`, {}),
        await stranger.delete(`/api/cards/${id}`),
      ]) {
        expect([response.status, response.body]).toEqual([404, { error: 'card not found' }])
      }
    }
    expect(await cards()).toEqual(added)
  })

  it('answers 401 without a login', async () => {
    const { todo, added } = await boardWithCards('A')
    const nobody = server.client()

    expect((await nobody.post(`/api/lists/${todo.id}/cards`, { title: 'B' })).status).toBe(401)
    expect((await nobody.patch(`/api/cards/${added[0].id}`, { title: 'B' })).status).toBe(401)
    expect((await nobody.delete(`/api/cards/${added[0].id}`)).status).toBe(401)
  })
})

describe('requests for Cards arriving at once', () => {
  const positions = async (cards: () => Promise<{ position: number }[]>) =>
    (await cards()).map((card) => card.position)

  it('gives every added Card its own place', async () => {
    const { ada, todo, cards } = await boardWithCards()

    const added = await Promise.all(
      Array.from({ length: 10 }, (_, i) => ada.post(`/api/lists/${todo.id}/cards`, { title: `${i}` })),
    )

    expect(added.map((response) => response.status)).toEqual(Array(10).fill(201))
    expect(await positions(cards)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9])
  })

  it('keeps positions contiguous through adds and deletes', async () => {
    const { ada, todo, added, cards } = await boardWithCards('A', 'B', 'C', 'D', 'E', 'F')
    const remove = (i: number) => ada.delete(`/api/cards/${added[i].id}`)
    const add = (title: string) => ada.post(`/api/lists/${todo.id}/cards`, { title })

    const answers = await Promise.all([remove(0), add('G'), remove(2), add('H'), remove(4), add('I')])

    expect(answers.map((response) => response.status)).toEqual([204, 201, 204, 201, 204, 201])
    expect(await positions(cards)).toEqual([0, 1, 2, 3, 4, 5])
  })

  it('answers each add to a List being deleted with 201 or 404', async () => {
    const { ada, todo } = await boardWithCards()
    const add = () => ada.post(`/api/lists/${todo.id}/cards`, { title: 'A' })

    const [deleted, ...added] = await Promise.all([ada.delete(`/api/lists/${todo.id}`), add(), add(), add()])

    expect(deleted.status).toBe(204)
    for (const response of added) expect([201, 404]).toContain(response.status)
  })
})
