import { beforeAll, describe, expect, test } from 'vitest'
import { type App, type Client, client, signedUp, startApp } from './helpers.ts'

let app: App
beforeAll(async () => {
  app = await startApp()
})

async function setUp() {
  const ada = await signedUp(app)
  const bob = await signedUp(app, 'Bob')
  const board = (await ada.post('/api/boards', { name: 'Launch' })).body
  await ada.post(`/api/boards/${board.id}/members`, { email: bob.user.email })
  return { ada, bob, board, url: `/api/boards/${board.id}` }
}

const addList = async (who: Client, boardId: number, name: string) =>
  (await who.post(`/api/boards/${boardId}/lists`, { name })).body

const addCard = async (who: Client, listId: number, title: string) =>
  (await who.post(`/api/lists/${listId}/cards`, { title })).body

/** The board as names: what is where, and the positions say the same. */
async function layout(who: Client, url: string) {
  const { lists } = (await who.get(url)).body
  lists.forEach((list: any, i: number) => {
    expect(list.position).toBe(i)
    list.cards.forEach((card: any, j: number) => expect(card).toMatchObject({ position: j, listId: list.id }))
  })
  return lists.map((list: any) => [list.name, list.cards.map((card: any) => card.title).join(' ')])
}

describe('lists', () => {
  test('any member adds, renames and reorders lists', async () => {
    const { bob, board, url } = await setUp()
    const todo = await bob.post(`${url}/lists`, { name: 'To do' })
    expect(todo).toMatchObject({ status: 201, body: { name: 'To do', position: 0 } })
    const doing = await addList(bob, board.id, 'Doing')
    const done = await addList(bob, board.id, 'Done')

    expect(await bob.patch(`/api/lists/${done.id}`, { position: 0 })).toMatchObject({
      status: 200,
      body: { id: done.id, name: 'Done', position: 0 },
    })
    expect(await layout(bob, url)).toEqual([['Done', ''], ['To do', ''], ['Doing', '']])

    expect((await bob.patch(`/api/lists/${done.id}`, { name: 'Shipped', position: 99 })).body).toEqual({
      id: done.id,
      name: 'Shipped',
      position: 2,
    })
    expect((await bob.patch(`/api/lists/${doing.id}`, { name: 'Now' })).body.position).toBe(1)
    expect(await layout(bob, url)).toEqual([['To do', ''], ['Now', ''], ['Shipped', '']])
  })

  test('deleting a list deletes its cards and closes the gap', async () => {
    const { ada, board, url } = await setUp()
    const first = await addList(ada, board.id, 'A')
    await addList(ada, board.id, 'B')
    const card = await addCard(ada, first.id, 'x')
    expect((await ada.delete(`/api/lists/${first.id}`)).status).toBe(204)
    expect(await layout(ada, url)).toEqual([['B', '']])
    expect((await ada.delete(`/api/cards/${card.id}`)).status).toBe(404)
    expect((await ada.delete(`/api/lists/${first.id}`)).status).toBe(404)
  })

  test.each([-1, 1.5, '1', null])('the position %s is refused', async (position) => {
    const { ada, board } = await setUp()
    const list = await addList(ada, board.id, 'A')
    expect((await ada.patch(`/api/lists/${list.id}`, { position })).status).toBe(400)
  })
})

describe('cards', () => {
  test('a new card is placed last, with empty fields unless given', async () => {
    const { ada, bob, board, url } = await setUp()
    const list = await addList(ada, board.id, 'To do')
    const plain = await ada.post(`/api/lists/${list.id}/cards`, { title: 'First' })
    expect(plain).toMatchObject({
      status: 201,
      body: { listId: list.id, title: 'First', description: '', dueDate: null, assigneeId: null, position: 0 },
    })
    const fields = { title: 'Second', description: 'Line 1\nLine 2', dueDate: '2027-03-01', assigneeId: bob.user.id }
    const full = await ada.post(`/api/lists/${list.id}/cards`, fields)
    expect(full.body).toEqual({ id: expect.any(Number), listId: list.id, position: 1, ...fields })
    expect((await ada.get(url)).body.lists[0].cards).toEqual([plain.body, full.body])
  })

  test('saving changes only the fields that were sent', async () => {
    const { ada, bob, board } = await setUp()
    const list = await addList(ada, board.id, 'To do')
    const card = await addCard(ada, list.id, 'Draft')
    await ada.patch(`/api/cards/${card.id}`, { description: 'From Ada', dueDate: '2028-02-29' })
    const saved = await bob.patch(`/api/cards/${card.id}`, { title: 'Final' })
    expect(saved.body).toEqual({ ...card, title: 'Final', description: 'From Ada', dueDate: '2028-02-29' })
    const cleared = await bob.patch(`/api/cards/${card.id}`, { dueDate: null, description: '' })
    expect(cleared.body).toMatchObject({ dueDate: null, description: '' })
  })

  test.each([
    [{ title: ' ' }, 'Title is required'],
    [{ title: 'a'.repeat(201) }, 'Title can have up to 200 characters'],
    [{ description: 'a'.repeat(10_001) }, 'Description can have up to 10,000 characters'],
    [{ description: null }, 'Description is required'],
    [{ dueDate: '2027-02-29' }, 'The due date must be a date such as 2027-03-01'],
    [{ dueDate: '1/3/2027' }, 'The due date must be a date such as 2027-03-01'],
    [{ assigneeId: 999999 }, 'Only a member of the board can be assigned'],
    [{ assigneeId: 'bob' }, 'Only a member of the board can be assigned'],
  ])('the change %j is refused', async (change, error) => {
    const { ada, board } = await setUp()
    const list = await addList(ada, board.id, 'To do')
    const card = await addCard(ada, list.id, 'Draft')
    expect(await ada.patch(`/api/cards/${card.id}`, change)).toMatchObject({ status: 400, body: { error } })
    expect(await ada.post(`/api/lists/${list.id}/cards`, { title: 'New', ...change })).toMatchObject({ status: 400 })
  })

  test('the limits count characters, so 200 emoji make a title', async () => {
    const { ada, board } = await setUp()
    const list = await addList(ada, board.id, 'To do')
    expect((await ada.post(`/api/lists/${list.id}/cards`, { title: '🚀'.repeat(200) })).status).toBe(201)
  })

  test('a member who leaves is no longer assigned, on that board only', async () => {
    const { ada, bob, board, url } = await setUp()
    const list = await addList(ada, board.id, 'To do')
    const card = await addCard(ada, list.id, 'Draft')
    await ada.patch(`/api/cards/${card.id}`, { assigneeId: bob.user.id })

    const other = (await bob.post('/api/boards', { name: 'Own' })).body
    const otherList = await addList(bob, other.id, 'Mine')
    await bob.post(`/api/lists/${otherList.id}/cards`, { title: 'Keep', assigneeId: bob.user.id })

    await bob.delete(`${url}/members/${bob.user.id}`)
    expect((await ada.get(url)).body.lists[0].cards[0]).toMatchObject({ id: card.id, assigneeId: null })
    expect((await bob.get(`/api/boards/${other.id}`)).body.lists[0].cards[0].assigneeId).toBe(bob.user.id)
  })
})

describe('moving cards', () => {
  async function twoLists() {
    const all = await setUp()
    const left = await addList(all.ada, all.board.id, 'L')
    const right = await addList(all.ada, all.board.id, 'R')
    const cards: Record<string, any> = {}
    for (const title of ['a', 'b', 'c']) cards[title] = await addCard(all.ada, left.id, title)
    const move = (title: string, list: any, position: number) =>
      all.bob.post(`/api/cards/${cards[title].id}/move`, { listId: list.id, position })
    return { ...all, left, right, cards, move }
  }

  test('within its list, and to another list', async () => {
    const { ada, url, left, right, move } = await twoLists()
    expect(await move('a', left, 2)).toMatchObject({ status: 200, body: { title: 'a', position: 2 } })
    expect(await layout(ada, url)).toEqual([['L', 'b c a'], ['R', '']])
    await move('a', left, 0)
    expect(await layout(ada, url)).toEqual([['L', 'a b c'], ['R', '']])
    expect((await move('b', right, 0)).body).toMatchObject({ listId: right.id, position: 0 })
    await move('c', right, 0)
    expect(await layout(ada, url)).toEqual([['L', 'a'], ['R', 'c b']])
  })

  test('a position past the end means last', async () => {
    const { ada, url, right, left, move } = await twoLists()
    expect((await move('a', left, 50)).body.position).toBe(2)
    expect((await move('b', right, 50)).body.position).toBe(0)
    expect(await layout(ada, url)).toEqual([['L', 'c a'], ['R', 'b']])
  })

  test('deleting a card closes the gap', async () => {
    const { ada, url, cards } = await twoLists()
    expect((await ada.delete(`/api/cards/${cards.a.id}`)).status).toBe(204)
    expect(await layout(ada, url)).toEqual([['L', 'b c'], ['R', '']])
  })

  test('moves made at the same moment leave whole positions', async () => {
    const { ada, url, left, right, move } = await twoLists()
    const answers = await Promise.all([
      move('a', right, 0),
      move('b', right, 0),
      move('c', right, 1),
      move('a', left, 0),
      move('b', left, 0),
      ada.post(`/api/lists/${left.id}/cards`, { title: 'd' }),
      ada.post(`/api/lists/${left.id}/cards`, { title: 'e' }),
    ])
    expect(answers.map((a) => a.status)).toEqual([200, 200, 200, 200, 200, 201, 201])
    const lists = await layout(ada, url)
    expect(lists.flatMap((l: string[]) => l[1].split(' ')).filter(Boolean).sort()).toEqual(['a', 'b', 'c', 'd', 'e'])
  })

  test('a card cannot move to another board', async () => {
    const { ada, board, move, cards } = await twoLists()
    const other = (await ada.post('/api/boards', { name: 'Other' })).body
    const elsewhere = await addList(ada, other.id, 'X')
    const answer = await ada.post(`/api/cards/${cards.a.id}/move`, { listId: elsewhere.id, position: 0 })
    expect(answer).toMatchObject({ status: 400, body: { error: 'A card cannot move to another board' } })
    // Bob is not on the other board, so for them that list does not exist.
    expect((await move('a', elsewhere, 0)).status).toBe(404)
  })
})

describe('someone outside the board', () => {
  test('gets 404 for its lists and cards, and 401 without a login', async () => {
    const { ada, board } = await setUp()
    const list = await addList(ada, board.id, 'To do')
    const card = await addCard(ada, list.id, 'Secret')
    const eve = await signedUp(app, 'Eve')
    const requests = (who: Client) => [
      who.post(`/api/boards/${board.id}/lists`, { name: 'x' }),
      who.patch(`/api/lists/${list.id}`, { name: 'x' }),
      who.delete(`/api/lists/${list.id}`),
      who.post(`/api/lists/${list.id}/cards`, { title: 'x' }),
      who.patch(`/api/cards/${card.id}`, { title: 'x' }),
      who.post(`/api/cards/${card.id}/move`, { listId: list.id, position: 0 }),
      who.delete(`/api/cards/${card.id}`),
    ]
    for (const answer of await Promise.all(requests(eve))) expect(answer.status).toBe(404)
    for (const answer of await Promise.all(requests(client(app)))) expect(answer.status).toBe(401)
    expect((await ada.get(`/api/boards/${board.id}`)).body.lists[0].cards).toEqual([card])
  })
})
