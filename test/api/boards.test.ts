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
    expect(first.body).toEqual({
      id: expect.any(Number), listId: todo.body.id, title: 'Write', description: '', dueDate: null, assigneeId: null, position: 0,
    });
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

describe('the details of a Card', () => {
  test('a Card is created with a description and a due date, and the Board has them', async () => {
    const { ada, board, done } = await boardWithCards();
    const details = { title: 'E', description: '  Two\nlines  ', dueDate: '2027-03-01' };
    const created = await ada.request('POST', `/api/lists/${done.id}/cards`, details);
    expect(created).toMatchObject({ status: 201, body: details });
    expect((await ada.request('GET', `/api/boards/${board.id}`)).body.lists[1].cards).toEqual([created.body]);
  });

  test('a description has a maximum of 10,000 characters', async () => {
    const { ada, done } = await boardWithCards();
    const create = async (description: unknown) =>
      (await ada.request('POST', `/api/lists/${done.id}/cards`, { title: 'E', description })).status;
    expect(await create('x'.repeat(10_000))).toBe(201);
    expect(await create('😀'.repeat(10_000))).toBe(201);
    expect(await create('')).toBe(201);
    expect(await create('x'.repeat(10_001))).toBe(400);
    expect(await create('a\u0000b')).toBe(400);
    expect(await create(null)).toBe(400);
  });

  test('a due date is a real date as YYYY-MM-DD, or null', async () => {
    const { ada, done } = await boardWithCards();
    const create = async (dueDate: unknown) =>
      ada.request('POST', `/api/lists/${done.id}/cards`, { title: 'E', dueDate });
    for (const good of ['2028-02-29', '0001-01-01', '9999-12-31', null]) {
      expect(await create(good), String(good)).toMatchObject({ status: 201, body: { dueDate: good } });
    }
    for (const bad of ['2027-02-29', '2027-13-01', '2027-04-31', '0000-01-01', '2027-3-1', '01-03-2027',
      '2027-03-01T00:00:00Z', ' 2027-03-01', '2027-03-01\n', 'tomorrow', '', 20270301, '10000-01-01']) {
      expect((await create(bad)).status, String(bad)).toBe(400);
    }
  });
});

describe('a change of a Card', () => {
  test('a change or a deletion accepts identifiers up to the largest one', async () => {
    const ada = await signedUp();
    for (const id of ['0', 'abc', '2147483647', '2147483648']) {
      expect((await ada.request('PATCH', `/api/cards/${id}`, { title: 'x' })).status, id).toBe(404);
      expect((await ada.request('DELETE', `/api/cards/${id}`)).status, id).toBe(404);
    }
  });

  test('changes only the fields that the request contains', async () => {
    const { ada, board, todo, cards } = await boardWithCards();
    const url = `/api/cards/${cards.B.id}`;
    const card = { id: cards.B.id, listId: todo.id, title: 'B', description: '', dueDate: null, assigneeId: null, position: 1 };

    expect(await ada.request('PATCH', url, { description: ' Text ' }))
      .toMatchObject({ status: 200, body: { ...card, description: ' Text ' } });
    expect((await ada.request('PATCH', url, { dueDate: '2027-03-01' })).body)
      .toEqual({ ...card, description: ' Text ', dueDate: '2027-03-01' });
    expect((await ada.request('PATCH', url, { title: ' New ' })).body)
      .toEqual({ ...card, title: 'New', description: ' Text ', dueDate: '2027-03-01' });
    expect((await ada.request('PATCH', url, { dueDate: null, description: '' })).body)
      .toEqual({ ...card, title: 'New' });
    expect((await ada.request('PATCH', url, {})).body).toEqual({ ...card, title: 'New' });
    expect((await ada.request('GET', `/api/boards/${board.id}`)).body.lists[0].cards[1])
      .toEqual({ ...card, title: 'New' });
  });

  test('obeys the limits of title, description and due date, and then changes nothing', async () => {
    const { ada, cards } = await boardWithCards();
    const url = `/api/cards/${cards.A.id}`;
    const status = async (body: object) => (await ada.request('PATCH', url, body)).status;

    expect(await status({ title: 'x'.repeat(200), description: 'x'.repeat(10_000) })).toBe(200);
    const before = (await ada.request('PATCH', url, {})).body;
    for (const bad of [
      { title: ' ' }, { title: '' }, { title: 'x'.repeat(201) }, { title: null }, { title: 5 },
      { description: 'x'.repeat(10_001) }, { description: null }, { description: 'a\u0000' },
      { dueDate: '2027-02-29' }, { dueDate: '0000-01-01' }, { dueDate: '' },
      { description: 'fine', dueDate: 'tomorrow' },
    ]) {
      expect(await status(bad), JSON.stringify(bad).slice(0, 80)).toBe(400);
    }
    expect((await ada.request('PATCH', url, {})).body).toEqual(before);
  });
});

describe('the deletion of a Card', () => {
  test('removes the Card, and the other Cards in the List close the gap', async () => {
    const { ada, done, cards, move, titles } = await boardWithCards();
    await move('D', done, 0);
    expect((await ada.request('DELETE', `/api/cards/${cards.B.id}`)).status).toBe(204);
    expect(await titles()).toEqual(['AC', 'D']);
    expect((await ada.request('DELETE', `/api/cards/${cards.B.id}`)).status).toBe(404);
    expect((await ada.request('PATCH', `/api/cards/${cards.B.id}`, { title: 'x' })).status).toBe(404);
    expect((await move('B', done, 0)).status).toBe(404);
    expect(await titles()).toEqual(['AC', 'D']);
  });

  test('closes the gap also during moves at the same time', async () => {
    for (let round = 0; round < 10; round++) {
      const { ada, todo, done, cards, move, titles } = await boardWithCards();
      const remove = (card: string) => ada.request('DELETE', `/api/cards/${cards[card].id}`);
      const [gone, ...others] = await Promise.all([
        remove('B'), move('A', done, 0), move('C', todo, 0), move('D', done, round % 2),
        // These two are about a Card that the deletion possibly removed before.
        move('B', done, 0), ada.request('PATCH', `/api/cards/${cards.B.id}`, { title: 'x' }),
      ]);
      expect(gone.status).toBe(204);
      expect(others.slice(0, 3).map((r) => r.status)).toEqual([200, 200, 200]);
      for (const late of others.slice(3)) expect([200, 404]).toContain(late.status);
      // titles() fails on a gap or a double position.
      expect((await titles()).join('').split('').sort().join('')).toBe('ACD');
    }
  });
});

describe('access to the details of a Card', () => {
  test('a User who is not a Member gets 404 for a change or a deletion', async () => {
    const { ada, board, cards } = await boardWithCards();
    const eve = await signedUp('Eve');
    const url = `/api/cards/${cards.A.id}`;
    const before = (await ada.request('GET', `/api/boards/${board.id}`)).body;
    for (const attempt of [
      await eve.request('PATCH', url, { title: 'x' }),
      await eve.request('PATCH', url, {}),
      await eve.request('DELETE', url),
    ]) {
      expect(attempt).toMatchObject({ status: 404, body: { error: 'not found' } });
    }
    expect((await ada.request('GET', `/api/boards/${board.id}`)).body).toEqual(before);
  });

  test('a request without a session gets 401, also with an incorrect body', async () => {
    for (const [method, body] of [['PATCH', { title: 'x' }], ['PATCH', { title: 5 }], ['DELETE']] as const) {
      expect((await client().request(method, '/api/cards/1', body)).status, method).toBe(401);
    }
  });
});
