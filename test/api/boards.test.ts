import { describe, expect, test } from 'vitest';
import { useApp } from './helpers.ts';

const { client, signedUp } = useApp();

describe('Boards', () => {
  test('a User creates a Board, sees it in the list of their Boards, and opens it', async () => {
    const ada = await signedUp('Ada');
    const created = await ada.request('POST', '/api/boards', { name: 'Launch' });
    expect(created.status).toBe(201);
    expect(created.body).toEqual({ id: expect.any(Number), name: 'Launch', ownerId: ada.user.id });

    expect((await ada.request('GET', '/api/boards')).body).toEqual([created.body]);
    expect((await ada.request('GET', `/api/boards/${created.body.id}`)).body).toEqual({
      ...created.body, members: [ada.user], lists: [],
    });
  });

  test('a User sees only the Boards of which they are a Member', async () => {
    const ada = await signedUp();
    await ada.request('POST', '/api/boards', { name: 'Private' });
    expect((await (await signedUp()).request('GET', '/api/boards')).body).toEqual([]);
  });

  test('a Member adds Lists and Cards, and each new item goes last', async () => {
    const ada = await signedUp();
    const board = (await ada.request('POST', '/api/boards', { name: 'Launch' })).body;
    const todo = await ada.request('POST', `/api/boards/${board.id}/lists`, { name: 'To do' });
    expect(todo.status).toBe(201);
    expect(todo.body).toEqual({ id: expect.any(Number), name: 'To do', position: 0 });
    const done = (await ada.request('POST', `/api/boards/${board.id}/lists`, { name: 'Done' })).body;
    expect(done.position).toBe(1);

    const first = await ada.request('POST', `/api/lists/${todo.body.id}/cards`, { title: 'Write' });
    expect(first.status).toBe(201);
    expect(first.body).toEqual({ id: expect.any(Number), listId: todo.body.id, title: 'Write', position: 0 });
    const second = (await ada.request('POST', `/api/lists/${todo.body.id}/cards`, { title: 'Send' })).body;
    expect(second.position).toBe(1);

    expect((await ada.request('GET', `/api/boards/${board.id}`)).body.lists).toEqual([
      { ...todo.body, cards: [first.body, second] },
      { ...done, cards: [] },
    ]);
  });

  test('refuses names and titles that are blank or too long', async () => {
    const ada = await signedUp();
    const board = (await ada.request('POST', '/api/boards', { name: 'x'.repeat(100) })).body;
    const list = (await ada.request('POST', `/api/boards/${board.id}/lists`, { name: 'To do' })).body;
    const status = async (url: string, body: object) => (await ada.request('POST', url, body)).status;

    expect(await status('/api/boards', { name: ' ' })).toBe(400);
    expect(await status('/api/boards', { name: 'x'.repeat(101) })).toBe(400);
    expect(await status(`/api/boards/${board.id}/lists`, { name: 'x'.repeat(101) })).toBe(400);
    expect(await status(`/api/lists/${list.id}/cards`, { title: 'x'.repeat(200) })).toBe(201);
    expect(await status(`/api/lists/${list.id}/cards`, { title: 'x'.repeat(201) })).toBe(400);
    expect(await status(`/api/lists/${list.id}/cards`, {})).toBe(400);
  });
});

/** An Ada with a Board that has two Lists, with the Cards A, B, C and D. */
async function boardWithCards() {
  const ada = await signedUp();
  const board = (await ada.request('POST', '/api/boards', { name: 'Moves' })).body;
  const addList = async (name: string) => (await ada.request('POST', `/api/boards/${board.id}/lists`, { name })).body;
  const todo = await addList('To do');
  const done = await addList('Done');
  const cards: Record<string, { id: number }> = {};
  for (const title of ['A', 'B', 'C', 'D']) {
    cards[title] = (await ada.request('POST', `/api/lists/${todo.id}/cards`, { title })).body;
  }
  const move = (card: string, list: { id: number }, position: number) =>
    ada.request('POST', `/api/cards/${cards[card].id}/move`, { listId: list.id, position });
  /** The titles in each List. It also makes sure that the positions have no gaps. */
  const titles = async () => {
    const { lists } = (await ada.request('GET', `/api/boards/${board.id}`)).body;
    return lists.map((list: { cards: { title: string; position: number }[] }) => {
      expect(list.cards.map((c) => c.position)).toEqual(list.cards.map((_, i) => i));
      return list.cards.map((c) => c.title).join('');
    });
  };
  return { ada, board, todo, done, cards, move, titles };
}

describe('the move of a Card', () => {
  test('within its List, down and up', async () => {
    const { todo, move, titles } = await boardWithCards();
    const moved = await move('A', todo, 2);
    expect(moved.status).toBe(200);
    expect(moved.body).toMatchObject({ title: 'A', listId: todo.id, position: 2 });
    expect(await titles()).toEqual(['BCAD', '']);
    await move('D', todo, 0);
    expect(await titles()).toEqual(['DBCA', '']);
  });

  test('to a different List', async () => {
    const { done, move, titles } = await boardWithCards();
    await move('B', done, 0);
    await move('D', done, 0);
    await move('A', done, 1);
    expect(await titles()).toEqual(['C', 'DAB']);
  });

  test('to a position after the end puts the Card last', async () => {
    const { todo, done, move, titles } = await boardWithCards();
    expect((await move('A', todo, 99)).body.position).toBe(3);
    expect((await move('B', done, 99)).body.position).toBe(0);
    expect(await titles()).toEqual(['CDA', 'B']);
  });

  test('refuses a position that is negative or not a whole number', async () => {
    const { todo, move } = await boardWithCards();
    expect((await move('A', todo, -1)).status).toBe(400);
    expect((await move('A', todo, 1.5)).status).toBe(400);
  });

  test('refuses a List on a different Board', async () => {
    const { ada, move, titles } = await boardWithCards();
    const other = (await ada.request('POST', '/api/boards', { name: 'Other' })).body;
    const list = (await ada.request('POST', `/api/boards/${other.id}/lists`, { name: 'Elsewhere' })).body;
    expect((await move('A', list, 0)).status).toBe(400);
    expect(await titles()).toEqual(['ABCD', '']);
  });

  test('two moves at the same time leave each position unique, with no gaps', async () => {
    const { todo, done, move, titles } = await boardWithCards();
    for (let round = 0; round < 10; round++) {
      const results = await Promise.all([
        move('A', done, 0), move('B', done, 0), move('C', todo, round % 3), move('D', done, 1),
        move('A', todo, 0), move('B', todo, 2),
      ]);
      expect(results.map((r) => r.status)).toEqual([200, 200, 200, 200, 200, 200]);
      // titles() fails on a gap or a double position.
      expect((await titles()).join('').split('').sort().join('')).toBe('ABCD');
    }
  });

  test('Cards that are added at the same time get different positions', async () => {
    const { ada, done, titles } = await boardWithCards();
    await Promise.all(['E', 'F', 'G', 'H', 'I'].map((title) =>
      ada.request('POST', `/api/lists/${done.id}/cards`, { title })));
    expect((await titles())[1]).toHaveLength(5);
  });
});

describe('access', () => {
  test('a User who is not a Member gets 404 for the Board, its Lists and its Cards', async () => {
    const { board, todo, cards, titles } = await boardWithCards();
    const eve = await signedUp('Eve');
    const own = (await eve.request('POST', '/api/boards', { name: 'Own' })).body;
    const ownList = (await eve.request('POST', `/api/boards/${own.id}/lists`, { name: 'Mine' })).body;
    const ownCard = (await eve.request('POST', `/api/lists/${ownList.id}/cards`, { title: 'E' })).body;

    const attempts = [
      await eve.request('GET', `/api/boards/${board.id}`),
      await eve.request('POST', `/api/boards/${board.id}/lists`, { name: 'x' }),
      await eve.request('POST', `/api/lists/${todo.id}/cards`, { title: 'x' }),
      await eve.request('POST', `/api/cards/${cards.A.id}/move`, { listId: todo.id, position: 3 }),
      await eve.request('POST', `/api/cards/${cards.A.id}/move`, { listId: ownList.id, position: 0 }),
      await eve.request('POST', `/api/cards/${ownCard.id}/move`, { listId: todo.id, position: 0 }),
    ];
    for (const attempt of attempts) expect(attempt).toMatchObject({ status: 404, body: { error: 'not found' } });
    expect(await titles()).toEqual(['ABCD', '']);
  });

  test('an identifier that does not exist, or is not a number, gets 404', async () => {
    const ada = await signedUp();
    for (const id of ['999999', 'abc', '1.5', '99999999999']) {
      expect((await ada.request('GET', `/api/boards/${id}`)).status).toBe(404);
    }
  });

  test('a request without a session gets 401', async () => {
    const nobody = client();
    for (const [method, url, body] of [
      ['GET', '/api/me'], ['GET', '/api/boards'], ['POST', '/api/boards', { name: 'x' }],
      ['GET', '/api/boards/1'], ['POST', '/api/boards/1/lists', { name: 'x' }],
      ['POST', '/api/lists/1/cards', { title: 'x' }], ['POST', '/api/cards/1/move', { listId: 1, position: 0 }],
    ] as const) {
      expect((await nobody.request(method, url, body)).status, url).toBe(401);
    }
  });
});

describe('limits of the Board requests', () => {
  test('a bad body without a session gets 401', async () => {
    for (const url of ['/api/boards', '/api/boards/1/lists', '/api/lists/1/cards', '/api/cards/1/move']) {
      expect((await client().request('POST', url, {})).status, url).toBe(401);
    }
  });

  test('refuses blank List names and Card titles, and removes spaces around them', async () => {
    const { ada, board, todo } = await boardWithCards();
    expect((await ada.request('POST', `/api/boards/${board.id}/lists`, { name: ' ' })).status).toBe(400);
    expect((await ada.request('POST', `/api/lists/${todo.id}/cards`, { title: ' ' })).status).toBe(400);
    expect((await ada.request('POST', `/api/boards/${board.id}/lists`, { name: 'x'.repeat(100) })).status).toBe(201);
    expect((await ada.request('POST', `/api/lists/${todo.id}/cards`, { title: ' E ' })).body.title).toBe('E');
  });

  test('accepts listId from 1 to the largest identifier, as a whole number only', async () => {
    const { ada, cards } = await boardWithCards();
    const status = async (listId: unknown, position: unknown = 0) =>
      (await ada.request('POST', `/api/cards/${cards.A.id}/move`, { listId, position })).status;
    expect(await status(0)).toBe(400);
    expect(await status(2147483648)).toBe(400);
    expect(await status(2147483647)).toBe(404);
    expect(await status('1')).toBe(400);
    expect(await status(1, '0')).toBe(400);
  });

  test('a URL accepts identifiers up to the largest one', async () => {
    const ada = await signedUp();
    for (const id of ['0', '2147483647', '2147483648']) {
      expect((await ada.request('GET', `/api/boards/${id}`)).status, id).toBe(404);
    }
  });

  test('an unknown API address gets 404', async () => {
    expect(await client().request('GET', '/api/nothing')).toMatchObject({ status: 404, body: { error: 'not found' } });
  });
});
