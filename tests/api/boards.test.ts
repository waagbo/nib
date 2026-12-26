import { afterAll, beforeAll, expect, test } from 'vitest';
import { client, signedUp, startTestApp, type Client, type TestApp } from '../support/app.js';

let testApp: TestApp;
beforeAll(async () => {
  testApp = await startTestApp();
});
afterAll(() => testApp.close());

let users = 0;
const newUser = () => signedUp(testApp, `user${++users}@example.com`);

async function create(by: Client, url: string, body: object) {
  const answer = await by.request('POST', url, body);
  expect(answer.status, JSON.stringify(answer.body)).toBe(201);
  return answer.body;
}

test('the user who creates a board is its owner, and only they see it on My boards', async () => {
  const ada = await newUser();
  const bo = await newUser();
  expect((await ada.request('GET', '/api/boards')).body).toEqual([]);

  const first = await create(ada, '/api/boards', { name: 'Launch' });
  const second = await create(ada, '/api/boards', { name: 'Garden' });

  expect(first).toEqual({ id: expect.any(String), name: 'Launch', ownerId: ada.user.id });
  const mine = await ada.request('GET', '/api/boards');
  expect(mine.status).toBe(200);
  expect(mine.body).toEqual([first, second]);
  expect((await bo.request('GET', '/api/boards')).body).toEqual([]);
});

test('a board comes with its members, and its lists and cards each placed last', async () => {
  const ada = await newUser();
  const board = await create(ada, '/api/boards', { name: 'Launch' });
  const todo = await create(ada, `/api/boards/${board.id}/lists`, { name: 'To do' });
  const doing = await create(ada, `/api/boards/${board.id}/lists`, { name: 'Doing' });
  const write = await create(ada, `/api/lists/${todo.id}/cards`, { title: 'Write' });
  const ship = await create(ada, `/api/lists/${todo.id}/cards`, { title: 'Ship' });

  expect(todo).toEqual({ id: expect.any(String), name: 'To do', position: 0 });
  expect(doing.position).toBe(1);
  expect(write).toEqual({
    id: expect.any(String),
    listId: todo.id,
    title: 'Write',
    description: '',
    dueDate: null,
    assigneeId: null,
    position: 0,
  });
  expect(ship.position).toBe(1);

  const answer = await ada.request('GET', `/api/boards/${board.id}`);
  expect(answer.status).toBe(200);
  expect(answer.body).toEqual({
    ...board,
    members: [ada.user],
    lists: [
      { ...todo, cards: [write, ship] },
      { ...doing, cards: [] },
    ],
  });
});

test('names and titles must not be blank', async () => {
  const ada = await newUser();
  const board = await create(ada, '/api/boards', { name: 'Launch' });
  const list = await create(ada, `/api/boards/${board.id}/lists`, { name: 'To do' });
  for (const [url, body] of [
    ['/api/boards', { name: ' ' }],
    ['/api/boards', {}],
    [`/api/boards/${board.id}/lists`, { name: '' }],
    [`/api/lists/${list.id}/cards`, { title: '  ' }],
  ] as const) {
    const answer = await ada.request('POST', url, body);
    expect(answer.status, url).toBe(400);
    expect(answer.body).toEqual({ error: expect.any(String) });
  }
});

test('lists and cards added at the same moment still get one position each', async () => {
  const ada = await newUser();
  const board = await create(ada, '/api/boards', { name: 'Busy' });
  const lists = await Promise.all(
    Array.from({ length: 8 }, (_, i) => create(ada, `/api/boards/${board.id}/lists`, { name: `L${i}` })),
  );
  const cards = await Promise.all(
    Array.from({ length: 8 }, (_, i) => create(ada, `/api/lists/${lists[0].id}/cards`, { title: `C${i}` })),
  );
  const positions = (items: { position: number }[]) => items.map((item) => item.position).sort();
  expect(positions(lists)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  expect(positions(cards)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
});

/** A board with the given lists and card titles, and a way to read back where the cards are. */
async function boardWith(owner: Client, contents: Record<string, string[]>) {
  const board = await create(owner, '/api/boards', { name: 'Moves' });
  const lists: Record<string, string> = {};
  const cards: Record<string, string> = {};
  for (const [name, titles] of Object.entries(contents)) {
    lists[name] = (await create(owner, `/api/boards/${board.id}/lists`, { name })).id;
    for (const title of titles) {
      cards[title] = (await create(owner, `/api/lists/${lists[name]}/cards`, { title })).id;
    }
  }
  return {
    id: board.id as string,
    lists,
    cards,
    move: (card: string, list: string, position: number) =>
      owner.request('POST', `/api/cards/${cards[card]}/move`, { listId: lists[list], position }),
    async layout() {
      const { body } = await owner.request('GET', `/api/boards/${board.id}`);
      return Object.fromEntries(
        body.lists.map((list: { name: string; cards: { title: string; position: number }[] }) => {
          expect(list.cards.map((c) => c.position)).toEqual(list.cards.map((_, i) => i));
          return [list.name, list.cards.map((c) => c.title).join('')];
        }),
      );
    },
  };
}

test('a card moves within its list, and the others make room', async () => {
  const board = await boardWith(await newUser(), { todo: ['a', 'b', 'c', 'd'] });

  const down = await board.move('a', 'todo', 2);
  expect(down.status).toBe(200);
  expect(down.body).toMatchObject({ title: 'a', listId: board.lists.todo, position: 2 });
  expect(await board.layout()).toEqual({ todo: 'bcad' });

  await board.move('d', 'todo', 0);
  expect(await board.layout()).toEqual({ todo: 'dbca' });
});

test('a card moves to another list, and a position past the end means last', async () => {
  const board = await boardWith(await newUser(), { todo: ['a', 'b', 'c'], done: ['x', 'y'], empty: [] });

  await board.move('b', 'done', 1);
  expect(await board.layout()).toEqual({ todo: 'ac', done: 'xby', empty: '' });

  const past = await board.move('a', 'done', 99);
  expect(past.body.position).toBe(3);
  await board.move('c', 'empty', 0);
  expect(await board.layout()).toEqual({ todo: '', done: 'xbya', empty: 'c' });
});

test('within its own list, the last position and one past it both mean last', async () => {
  const board = await boardWith(await newUser(), { todo: ['a', 'b', 'c'] });

  expect((await board.move('a', 'todo', 2)).body.position).toBe(2);
  expect(await board.layout()).toEqual({ todo: 'bca' });
  expect((await board.move('b', 'todo', 3)).body.position).toBe(2);
  expect(await board.layout()).toEqual({ todo: 'cab' });
});

test('a move needs a whole position of 0 or more', async () => {
  const board = await boardWith(await newUser(), { todo: ['a'] });
  for (const position of [-1, 0.5]) {
    expect((await board.move('a', 'todo', position)).status).toBe(400);
  }
});

test('moves made at the same moment leave every card in exactly one place', async () => {
  const titles = [...'abcdefgh'];
  const board = await boardWith(await newUser(), { left: titles.slice(0, 4), right: titles.slice(4) });
  const answers = await Promise.all(titles.map((title, i) => board.move(title, i % 3 ? 'left' : 'right', i % 4)));
  expect(answers.map((a) => a.status)).toEqual(Array(8).fill(200));
  const layout = await board.layout(); // also checks the positions run 0, 1, 2, …
  expect([...`${layout.left}${layout.right}`].sort()).toEqual(titles);
});

test('a card can not move to a list on another board', async () => {
  const ada = await newUser();
  const board = await boardWith(ada, { todo: ['a'] });
  const other = await boardWith(ada, { todo: [] });
  const answer = await ada.request('POST', `/api/cards/${board.cards.a}/move`, {
    listId: other.lists.todo,
    position: 0,
  });
  expect(answer.status).toBe(404);
  expect(await board.layout()).toEqual({ todo: 'a' });
});

test('outsiders get 404 and the signed-out 401 on every board, list and card request', async () => {
  const ada = await newUser();
  const eve = await newUser();
  const board = await boardWith(ada, { todo: ['a'] });
  const own = await boardWith(eve, { mine: ['z'] });
  const signedOut = client(testApp);

  const requests = [
    ['GET', `/api/boards/${board.id}`, undefined],
    ['POST', `/api/boards/${board.id}/lists`, { name: 'Sneaky' }],
    ['POST', `/api/lists/${board.lists.todo}/cards`, { title: 'Sneaky' }],
    ['POST', `/api/cards/${board.cards.a}/move`, { listId: board.lists.todo, position: 0 }],
    ['POST', `/api/cards/${board.cards.a}/move`, { listId: own.lists.mine, position: 0 }],
    ['POST', `/api/cards/${own.cards.z}/move`, { listId: board.lists.todo, position: 0 }],
  ] as const;

  for (const [method, url, body] of requests) {
    const outsider = await eve.request(method, url, body);
    expect(outsider.status, `${method} ${url}`).toBe(404);
    expect(outsider.body).toEqual({ error: expect.any(String) });
    expect((await signedOut.request(method, url, body)).status, `${method} ${url}`).toBe(401);
  }
  for (const [method, url] of [['GET', '/api/boards'], ['POST', '/api/boards']] as const) {
    expect((await signedOut.request(method, url, method === 'POST' ? { name: 'x' } : undefined)).status).toBe(401);
  }
  expect(await board.layout()).toEqual({ todo: 'a' });
  expect(await own.layout()).toEqual({ mine: 'z' });
});

test('ids that name nothing get 404', async () => {
  const ada = await newUser();
  const board = await boardWith(ada, { todo: ['a'] });
  for (const id of ['00000000-0000-0000-0000-000000000000', 'nonsense']) {
    expect((await ada.request('GET', `/api/boards/${id}`)).status).toBe(404);
    expect((await ada.request('POST', `/api/boards/${id}/lists`, { name: 'x' })).status).toBe(404);
    expect((await ada.request('POST', `/api/lists/${id}/cards`, { title: 'x' })).status).toBe(404);
    expect((await ada.request('POST', `/api/cards/${id}/move`, { listId: board.lists.todo, position: 0 })).status).toBe(404);
    expect((await ada.request('POST', `/api/cards/${board.cards.a}/move`, { listId: id, position: 0 })).status).toBe(404);
  }
});
