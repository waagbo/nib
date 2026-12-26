import { describe, expect, test } from 'vitest';
import type { BoardContents } from '../../src/shared/types.js';
import { useApp } from './harness.js';

const { request, signUp } = useApp();

async function setUp() {
  const ada = await signUp();
  const board = (await ada.post('/api/boards', { name: 'Release' })).body;
  const list = (await ada.post(`/api/boards/${board.id}/lists`, { name: 'To do' })).body;
  const card = (await ada.post(`/api/lists/${list.id}/cards`, { title: 'A' })).body;
  return { ada, board, list, card };
}

describe('names, titles and emails', () => {
  test.each([
    ['only spaces', ' \t\n '],
    ['a NUL character', 'a\u0000b'],
  ])('with %s are refused', async (_, text) => {
    const { ada, board, list } = await setUp();
    const account = { name: 'Ada', email: 'someone@example.com', password: 'correct horse' };

    const responses = [
      await ada.post('/api/boards', { name: text }),
      await ada.post(`/api/boards/${board.id}/lists`, { name: text }),
      await ada.post(`/api/lists/${list.id}/cards`, { title: text }),
      await request('POST', '/api/signup', { ...account, name: text }),
      await request('POST', '/api/signup', { ...account, email: `${text}@example.com` }),
    ];

    expect(responses.map((response) => response.status)).toEqual([400, 400, 400, 400, 400]);
  });

  test('lose the spaces around them', async () => {
    const { ada, board, list } = await setUp();

    const user = await request('POST', '/api/signup', {
      name: '  Grace ',
      email: ' grace@example.com ',
      password: 'correct horse',
    });
    const made = await ada.post('/api/boards', { name: '  Plan  ' });
    const added = await ada.post(`/api/boards/${board.id}/lists`, { name: '\tDoing\n' });
    const card = await ada.post(`/api/lists/${list.id}/cards`, { title: '  Ship it ' });

    expect(user.body).toMatchObject({ name: 'Grace', email: 'grace@example.com' });
    expect([made.body.name, added.body.name, card.body.title]).toEqual(['Plan', 'Doing', 'Ship it']);
  });

  test('in a body over 1 MB are refused with 413', async () => {
    const { ada } = await setUp();

    const response = await ada.post('/api/boards', { name: 'x'.repeat(2 ** 20) });

    expect(response.status).toBe(413);
    expect(response.body).toEqual({ error: expect.any(String) });
  });
});

// Each request that takes text with a limit, and the longest it takes.
type SetUp = Awaited<ReturnType<typeof setUp>>;
let signUps = 0;
const limited: [string, number, (all: SetUp, text: string) => Promise<{ status: number }>][] = [
  ['a user’s name', 100, (_, name) => request('POST', '/api/signup', { name, email: `limit${++signUps}@example.com`, password: 'correct horse' })],
  ['a board’s name', 100, ({ ada }, name) => ada.post('/api/boards', { name })],
  ['a list’s name', 100, ({ ada, board }, name) => ada.post(`/api/boards/${board.id}/lists`, { name })],
  ['a new card’s title', 200, ({ ada, list }, title) => ada.post(`/api/lists/${list.id}/cards`, { title })],
  ['a new card’s description', 10_000, ({ ada, list }, description) => ada.post(`/api/lists/${list.id}/cards`, { title: 'B', description })],
  ['a changed title', 200, ({ ada, card }, title) => ada.patch(`/api/cards/${card.id}`, { title })],
  ['a changed description', 10_000, ({ ada, card }, description) => ada.patch(`/api/cards/${card.id}`, { description })],
];

test.each(limited)('%s takes %i characters and refuses one more', async (_, max, send) => {
  const all = await setUp();

  expect([200, 201]).toContain((await send(all, 'x'.repeat(max))).status);
  expect((await send(all, 'x'.repeat(max + 1))).status).toBe(400);
});

describe('ids', () => {
  test.each([
    [1, 404],
    [2147483647, 404],
    [0, 400],
    [2147483648, 400],
  ])('moving to list %i answers %i', async (listId, status) => {
    await setUp(); // Takes the first ids, so that list 1 is someone else's.
    const { ada, card } = await setUp();

    const response = await ada.post(`/api/cards/${card.id}/move`, { listId, position: 0 });

    expect(response.status).toBe(status);
  });

  test.each([2147483647, 2147483648])('a path id of %i names nothing', async (id) => {
    const { ada, list } = await setUp();

    const responses = [
      await ada.get(`/api/boards/${id}`),
      await ada.post(`/api/boards/${id}/lists`, { name: 'x' }),
      await ada.post(`/api/lists/${id}/cards`, { title: 'x' }),
      await ada.post(`/api/cards/${id}/move`, { listId: list.id, position: 0 }),
    ];

    expect(responses.map((response) => response.status)).toEqual([404, 404, 404, 404]);
  });
});

test('lists added at the same moment each get their own position', async () => {
  const { ada, board } = await setUp();

  await Promise.all(Array.from({ length: 8 }, (_, i) => ada.post(`/api/boards/${board.id}/lists`, { name: `${i}` })));

  const contents: BoardContents = (await ada.get(`/api/boards/${board.id}`)).body;
  expect(contents.lists.map((list) => list.position)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
});
