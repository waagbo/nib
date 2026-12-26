import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { startServer, type RunningServer } from '../../src/server/server.js';
import { createTestDatabase } from '../database.js';
import { addCards, newBoard, positions, readBoard, titles } from './board.js';
import { client, signedUp } from './client.js';

let db: Awaited<ReturnType<typeof createTestDatabase>>;
let server: RunningServer;

beforeAll(async () => {
  db = await createTestDatabase();
  server = await startServer({ databaseUrl: db.url, port: 0 });
  await server.ready;
});
afterAll(async () => {
  await server.close();
  await db.drop();
});

describe('boards', () => {
  test('a new board belongs to its creator and is on their boards', async () => {
    const http = await signedUp(server.url);
    const me = (await http.get('/api/me')).body;
    expect((await http.get('/api/boards')).body).toEqual([]);

    const res = await http.post('/api/boards', { name: ' Work ' });
    expect(res.status).toBe(201);
    expect(res.body).toEqual({ id: expect.any(String), name: 'Work', ownerId: me.id });
    expect((await http.get('/api/boards')).body).toEqual([res.body]);
    expect(await readBoard(http, res.body.id)).toEqual({ ...res.body, members: [me], lists: [] });
  });

  test('lists and cards are placed last', async () => {
    const http = await signedUp(server.url);
    const board = await http.post('/api/boards', { name: 'Work' });
    const first = await http.post(`/api/boards/${board.body.id}/lists`, { name: 'To do' });
    expect(first.status).toBe(201);
    expect(first.body).toEqual({ id: expect.any(String), name: 'To do', position: 0 });
    const second = await http.post(`/api/boards/${board.body.id}/lists`, { name: 'Done' });
    expect(second.body.position).toBe(1);

    const card = await http.post(`/api/lists/${first.body.id}/cards`, { title: 'Write' });
    expect(card.status).toBe(201);
    expect(card.body).toEqual({
      id: expect.any(String),
      listId: first.body.id,
      title: 'Write',
      description: '',
      dueDate: null,
      assigneeId: null,
      position: 0,
    });
    await addCards(http, first.body.id, ['Read']);
    expect(await titles(http, board.body.id)).toEqual([['Write', 'Read'], []]);
    expect(await positions(http, board.body.id)).toEqual([[0, 1], []]);
  });

  test('names and titles must not be empty', async () => {
    const http = await signedUp(server.url);
    const { id, lists } = await newBoard(http);
    const cases = [
      await http.post('/api/boards', { name: ' ' }),
      await http.post(`/api/boards/${id}/lists`, {}),
      await http.post(`/api/lists/${lists[0]!.id}/cards`, { title: 7 }),
    ];
    expect(cases.map((res) => [res.status, res.body.error])).toEqual([
      [400, 'Enter a name for the board.'],
      [400, 'Enter a name for the list.'],
      [400, 'Enter a title for the card.'],
    ]);
  });

  test('cards added at the same time get positions without gaps or repeats', async () => {
    const http = await signedUp(server.url);
    const { id, lists } = await newBoard(http, ['To do']);
    await Promise.all(Array.from({ length: 12 }, (_, i) => http.post(`/api/lists/${lists[0]!.id}/cards`, { title: `${i}` })));
    expect((await positions(http, id))[0]).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  });

  test('lists added at the same time get positions without gaps or repeats', async () => {
    const http = await signedUp(server.url);
    const { id } = await newBoard(http, []);
    await Promise.all(Array.from({ length: 8 }, () => http.post(`/api/boards/${id}/lists`, { name: 'x' })));
    expect((await readBoard(http, id)).lists.map((list) => list.position)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  });
});

describe('moving a card', () => {
  async function setup() {
    const http = await signedUp(server.url);
    const board = await newBoard(http, ['To do', 'Done']);
    const [todo, done] = board.lists;
    const cards = await addCards(http, todo!.id, ['A', 'B', 'C']);
    return { http, board, todo: todo!, done: done!, cards };
  }

  test.each([
    ['down', 0, 2, ['B', 'C', 'A']],
    ['up', 2, 0, ['C', 'A', 'B']],
    ['to the middle', 0, 1, ['B', 'A', 'C']],
    ['to where it is', 1, 1, ['A', 'B', 'C']],
    ['past the end, which means last', 0, 99, ['B', 'C', 'A']],
  ])('%s within its list', async (_label, from, position, expected) => {
    const { http, board, todo, cards } = await setup();
    const res = await http.post(`/api/cards/${cards[from]!.id}/move`, { listId: todo.id, position });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: cards[from]!.id, listId: todo.id, position: Math.min(position, 2) });
    expect(await titles(http, board.id)).toEqual([expected, []]);
    expect(await positions(http, board.id)).toEqual([[0, 1, 2], []]);
  });

  test('to an empty list, then before a card there', async () => {
    const { http, board, done, cards } = await setup();
    await http.post(`/api/cards/${cards[1]!.id}/move`, { listId: done.id, position: 0 });
    expect(await titles(http, board.id)).toEqual([['A', 'C'], ['B']]);
    await http.post(`/api/cards/${cards[2]!.id}/move`, { listId: done.id, position: 0 });
    expect(await titles(http, board.id)).toEqual([['A'], ['C', 'B']]);
    expect(await positions(http, board.id)).toEqual([[0], [0, 1]]);
  });

  test.each([-1, 1.5, '0', undefined])('refuses the position %j', async (position) => {
    const { http, todo, cards } = await setup();
    const res = await http.post(`/api/cards/${cards[0]!.id}/move`, { listId: todo.id, position });
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: expect.any(String) });
  });

  test('not to a list on another board, even the same user’s', async () => {
    const { http, board, cards } = await setup();
    const other = await newBoard(http, ['Elsewhere']);
    const res = await http.post(`/api/cards/${cards[0]!.id}/move`, { listId: other.lists[0]!.id, position: 0 });
    expect(res.status).toBe(404);
    expect(await titles(http, board.id)).toEqual([['A', 'B', 'C'], []]);
    expect(await titles(http, other.id)).toEqual([[]]);
  });

  test('moves sent at the same time leave positions without gaps or repeats', async () => {
    const { http, board, todo, done } = await setup();
    await addCards(http, todo.id, ['D', 'E', 'F']);
    const all = (await readBoard(http, board.id)).lists[0]!.cards;
    for (let round = 0; round < 5; round++) {
      const moves = await Promise.all(
        all.map((card, i) =>
          http.post(`/api/cards/${card.id}/move`, {
            listId: (i + round) % 2 ? todo.id : done.id,
            position: (i * round) % 3,
          }),
        ),
      );
      expect(moves.map((res) => res.status)).toEqual([200, 200, 200, 200, 200, 200]);
      const lists = await positions(http, board.id);
      for (const list of lists) expect(list).toEqual(list.map((_, i) => i));
      expect((await titles(http, board.id)).flat().sort()).toEqual(['A', 'B', 'C', 'D', 'E', 'F']);
    }
  });
});

describe('access', () => {
  async function requests() {
    const owner = await signedUp(server.url);
    const board = await newBoard(owner);
    const [card] = await addCards(owner, board.lists[0]!.id, ['Secret']);
    const every: [string, string, unknown?][] = [
      ['GET', `/api/boards/${board.id}`],
      ['POST', `/api/boards/${board.id}/lists`, { name: 'x' }],
      ['POST', `/api/lists/${board.lists[0]!.id}/cards`, { title: 'x' }],
      ['POST', `/api/cards/${card!.id}/move`, { listId: board.lists[1]!.id, position: 0 }],
      // A bad body must not reveal that the board exists.
      ['POST', `/api/boards/${board.id}/lists`, {}],
      ['POST', `/api/lists/${board.lists[0]!.id}/cards`, {}],
      ['POST', `/api/cards/${card!.id}/move`, {}],
    ];
    return { owner, board, every };
  }

  test('another user gets 404 on every request for the board, its lists and its cards', async () => {
    const { owner, board, every } = await requests();
    const stranger = await signedUp(server.url, 'Eve');
    for (const [method, path, body] of every) {
      const res = await stranger.request(method, path, body);
      expect([method, path, res.status]).toEqual([method, path, 404]);
      expect(res.body).toEqual({ error: expect.any(String) });
    }
    expect((await stranger.get('/api/boards')).body).toEqual([]);
    expect(await titles(owner, board.id)).toEqual([['Secret'], []]);
    expect((await readBoard(owner, board.id)).lists).toHaveLength(2);
  });

  test('a stranger cannot move their own card onto the board', async () => {
    const { owner, board } = await requests();
    const stranger = await signedUp(server.url, 'Eve');
    const own = await newBoard(stranger);
    const [card] = await addCards(stranger, own.lists[0]!.id, ['Graffiti']);
    const res = await stranger.post(`/api/cards/${card!.id}/move`, { listId: board.lists[0]!.id, position: 0 });
    expect(res.status).toBe(404);
    expect(await titles(owner, board.id)).toEqual([['Secret'], []]);
  });

  test('no session gets 401 on every request', async () => {
    const { every } = await requests();
    const nobody = client(server.url);
    for (const [method, path, body] of [...every, ['GET', '/api/boards'], ['POST', '/api/boards', { name: 'x' }]] as const) {
      const res = await nobody.request(method as string, path as string, body);
      expect([method, path, res.status]).toEqual([method, path, 401]);
    }
  });

  test('ids that do not exist, or are no ids at all, are 404', async () => {
    const http = await signedUp(server.url);
    for (const id of ['00000000-0000-0000-0000-000000000000', 'nonsense', "1'--"]) {
      expect((await http.get(`/api/boards/${id}`)).status).toBe(404);
      expect((await http.post(`/api/lists/${id}/cards`, { title: 'x' })).status).toBe(404);
      expect((await http.post(`/api/cards/${id}/move`, { listId: id, position: 0 })).status).toBe(404);
    }
  });
});
