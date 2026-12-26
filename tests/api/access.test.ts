import { beforeAll, describe, expect, test } from 'vitest';
import { useApp } from './harness.js';

const { request, signUp } = useApp();

let grace: Awaited<ReturnType<typeof signUp>>;
let ids: { board: number; list: number; card: number };

beforeAll(async () => {
  const ada = await signUp('Ada');
  grace = await signUp('Grace');
  const board = (await ada.post('/api/boards', { name: 'Ada’s' })).body;
  const list = (await ada.post(`/api/boards/${board.id}/lists`, { name: 'To do' })).body;
  const card = (await ada.post(`/api/lists/${list.id}/cards`, { title: 'Private' })).body;
  ids = { board: board.id, list: list.id, card: card.id };
});

// Every board, list and card request. Add new routes here.
type Ids = typeof ids;
const requests: [string, 'GET' | 'POST', (ids: Ids) => string, (ids: Ids) => object | undefined][] = [
  ['get a board', 'GET', (i) => `/api/boards/${i.board}`, () => undefined],
  ['add a list', 'POST', (i) => `/api/boards/${i.board}/lists`, () => ({ name: 'Mine now' })],
  ['add a card', 'POST', (i) => `/api/lists/${i.list}/cards`, () => ({ title: 'Mine now' })],
  ['move a card', 'POST', (i) => `/api/cards/${i.card}/move`, (i) => ({ listId: i.list, position: 0 })],
];
const collection: typeof requests = [
  ['list my boards', 'GET', () => '/api/boards', () => undefined],
  ['create a board', 'POST', () => '/api/boards', () => ({ name: 'New' })],
];

describe('without a session', () => {
  test.each([...collection, ...requests])('%s answers 401', async (_, method, url, body) => {
    for (const cookie of [undefined, 'session=made-up']) {
      const response = await request(method, url(ids), body(ids), cookie);

      expect(response.status).toBe(401);
      expect(response.body).toEqual({ error: expect.any(String) });
    }
  });

  test('answers 401 before looking at the body', async () => {
    expect((await request('POST', '/api/boards', {})).status).toBe(401);
  });
});

describe('to someone who is not a member', () => {
  test.each(requests)('%s answers 404, as for something that does not exist', async (_, method, url, body) => {
    const theirs = await request(method, url(ids), body(ids), grace.cookie);
    expect(theirs.status).toBe(404);
    expect(theirs.body).toEqual({ error: expect.any(String) });

    for (const missing of [999999, 99999999999, 'abc']) {
      const none = { board: missing, list: missing, card: missing } as Ids;
      const response = await request(method, url(none), body(ids), grace.cookie);

      expect(response.status).toBe(404);
      expect(response.body).toEqual(theirs.body);
    }
  });
});
