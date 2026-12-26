import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addMember, makeBoard, signUp, startTestApp, titles, type TestApp } from './helpers.ts';

let app: TestApp;
beforeAll(async () => {
  app = await startTestApp();
});
afterAll(async () => app.stop());

async function setUp() {
  const ada = await signUp(app);
  const board = await makeBoard(ada, { todo: ['a', 'b', 'c'], done: ['x'] });
  const card = async (title: string) =>
    (await ada.get(`/api/boards/${board.id}`)).body.lists.flatMap((l: any) => l.cards).find((c: any) => c.id === board.cards[title]);
  return { ada, board, card };
}

describe('adding a card with its details', () => {
  it('takes a description and a due date', async () => {
    const { ada, board } = await setUp();
    const added = await ada.post(`/api/lists/${board.lists.done}/cards`, {
      title: ' Report ',
      description: ' Two\nlines ',
      dueDate: '2027-03-01',
    });
    expect(added.status).toBe(201);
    expect(added.body).toMatchObject({ title: 'Report', description: ' Two\nlines ', dueDate: '2027-03-01', position: 1 });
    expect((await ada.get(`/api/boards/${board.id}`)).body.lists[1].cards[1]).toEqual(added.body);
  });

  it.each([{ assigneeId: null }, { description: null }, { description: 'd'.repeat(10_001) }, { dueDate: '2027-02-29' }])(
    'answers 400 for %o, and adds nothing',
    async (field) => {
      const { ada, board } = await setUp();
      expect((await ada.post(`/api/lists/${board.lists.done}/cards`, { title: 't', ...field })).status).toBe(400);
      expect((await titles(ada, board.id)).done).toEqual(['x']);
    },
  );
});

describe('changing a card', () => {
  it('changes only the fields that are sent', async () => {
    const { ada, board, card } = await setUp();
    const patch = (body: unknown) => ada.patch(`/api/cards/${board.cards.b}`, body);

    const first = await patch({ description: 'Why', dueDate: '2027-03-01' });
    expect(first.status).toBe(200);
    expect(first.body).toEqual({
      id: board.cards.b,
      listId: board.lists.todo,
      title: 'b',
      description: 'Why',
      dueDate: '2027-03-01',
      assigneeId: null,
      position: 1,
    });
    await patch({ title: ' B ' });
    expect(await card('b')).toMatchObject({ title: 'B', description: 'Why', dueDate: '2027-03-01' });
    await patch({ description: '', dueDate: null });
    expect(await card('b')).toMatchObject({ title: 'B', description: '', dueDate: null, position: 1 });
  });

  it.each([
    ['a title of 200 characters', { title: '😀'.repeat(200) }],
    ['a description of 10,000 characters', { description: '😀'.repeat(10_000) }],
    ['a description of only spaces', { description: '  ' }],
    ['the first day there is', { dueDate: '0001-01-01' }],
    ['the last day there is', { dueDate: '9999-12-31' }],
    ['a leap day', { dueDate: '2028-02-29' }],
  ])('takes %s', async (_what, body) => {
    const { ada, board, card } = await setUp();
    expect((await ada.patch(`/api/cards/${board.cards.a}`, body)).status).toBe(200);
    expect(await card('a')).toMatchObject(body);
  });

  it.each([
    {},
    { listId: 1 },
    { title: ' ' },
    { title: null },
    { title: '😀'.repeat(201) },
    { description: null },
    { description: 1 },
    { description: 'a\0b' },
    { description: '😀'.repeat(10_001) },
    { dueDate: '' },
    { dueDate: '2027-02-29' },
    { dueDate: '2027-13-01' },
    { dueDate: '2027-04-31' },
    { dueDate: '0000-01-01' },
    { dueDate: '10000-01-01' },
    { dueDate: '2027-3-1' },
    { dueDate: '2027-03-01T00:00:00Z' },
    { dueDate: 20270301 },
    { assigneeId: null },
    { title: 'new', assigneeId: 1 },
    { title: 'new', dueDate: 'soon' },
  ])('answers 400 for %j, and changes nothing', async (body) => {
    const { ada, board, card } = await setUp();
    const before = await card('a');
    expect((await ada.patch(`/api/cards/${board.cards.a}`, body)).status).toBe(400);
    expect(await card('a')).toEqual(before);
  });
});

describe('deleting a card', () => {
  it('closes the gap in its list', async () => {
    const { ada, board } = await setUp();
    expect((await ada.delete(`/api/cards/${board.cards.a}`)).status).toBe(204);
    expect(await titles(ada, board.id)).toEqual({ todo: ['b', 'c'], done: ['x'] });
    expect((await ada.delete(`/api/cards/${board.cards.a}`)).status).toBe(404);
    expect((await ada.patch(`/api/cards/${board.cards.a}`, { title: 'late' })).status).toBe(404);
  });

  it('leaves no gaps after simultaneous deletions, moves and additions', async () => {
    const ada = await signUp(app);
    const names = Array.from({ length: 12 }, (_, i) => `c${i}`);
    const board = await makeBoard(ada, { todo: names, done: [] });
    const results = await Promise.all([
      ...[0, 3, 6, 9].map((i) => ada.delete(`/api/cards/${board.cards[`c${i}`]}`)),
      ...Array.from({ length: 24 }, (_, i) =>
        ada.post(`/api/cards/${board.cards[`c${i % 12}`]}/move`, {
          listId: board.lists[i % 2 ? 'todo' : 'done'],
          position: (i * 5) % 7,
        }),
      ),
      ...Array.from({ length: 6 }, (_, i) => ada.post(`/api/lists/${board.lists.todo}/cards`, { title: `new${i}` })),
    ]);
    // A move that comes after the deletion of its card is not found; nothing else may fail.
    expect(results.filter((r) => r.status >= 300 && r.status !== 404)).toEqual([]);
    const left = Object.values(await titles(ada, board.id)).flat();
    expect(left.sort()).toEqual([...names.filter((_, i) => i % 3), ...Array.from({ length: 6 }, (_, i) => `new${i}`)].sort());
  });
});

describe('a change that waited for another', () => {
  const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

  it.each([
    ['a change after the card was deleted', 'card', (ada: any, id: number) => ada.patch(`/api/cards/${id}`, { title: 'late' })],
    ['a second deletion', 'card', (ada: any, id: number) => ada.delete(`/api/cards/${id}`)],
    ['a change after its list was deleted', 'list', (ada: any, id: number) => ada.patch(`/api/cards/${id}`, { title: 'late' })],
    ['a deletion after its list was deleted', 'list', (ada: any, id: number) => ada.delete(`/api/cards/${id}`)],
  ])('answers 404 to %s', async (_what, first, late) => {
    const { ada, board } = await setUp();
    // Holds the board, so that both requests queue for it in the order they were sent.
    const holder = new pg.Client({ connectionString: app.schema.url });
    await holder.connect();
    await holder.query('BEGIN');
    await holder.query('SELECT 1 FROM boards WHERE id = $1 FOR UPDATE', [board.id]);
    const deletion = ada.delete(first === 'card' ? `/api/cards/${board.cards.a}` : `/api/lists/${board.lists.todo}`);
    await sleep(200);
    const second = late(ada, board.cards.a!);
    await sleep(200);
    await holder.query('COMMIT');
    await holder.end();

    expect((await deletion).status).toBe(204);
    expect((await second).status).toBe(404);
  });

  it('deletes a card from the list it was moved to while waiting', async () => {
    const { ada, board } = await setUp();
    const holder = new pg.Client({ connectionString: app.schema.url });
    await holder.connect();
    await holder.query('BEGIN');
    await holder.query('SELECT 1 FROM boards WHERE id = $1 FOR UPDATE', [board.id]);
    const move = ada.post(`/api/cards/${board.cards.a}/move`, { listId: board.lists.done, position: 0 });
    await sleep(200);
    const deletion = ada.delete(`/api/cards/${board.cards.a}`);
    await sleep(200);
    await holder.query('COMMIT');
    await holder.end();

    expect([(await move).status, (await deletion).status]).toEqual([200, 204]);
    expect(await titles(ada, board.id)).toEqual({ todo: ['b', 'c'], done: ['x'] });
  });
});

describe('who may change or delete a card', () => {
  it('lets any member do it', async () => {
    const { ada, board } = await setUp();
    const bo = await signUp(app, 'Bo');
    await addMember(app, board.id, bo.user.id);
    expect((await bo.patch(`/api/cards/${board.cards.a}`, { title: 'A' })).status).toBe(200);
    expect((await bo.delete(`/api/cards/${board.cards.b}`)).status).toBe(204);
    expect(await titles(ada, board.id)).toEqual({ todo: ['A', 'c'], done: ['x'] });
  });

  it('answers 404 to a non-member and 401 without a session, and changes nothing', async () => {
    const { ada, board } = await setUp();
    const eve = await signUp(app, 'Eve');
    for (const [caller, status] of [
      [eve, 404],
      [app.client(), 401],
    ] as const) {
      expect((await caller.patch(`/api/cards/${board.cards.a}`, { title: 'x' })).status).toBe(status);
      expect((await caller.delete(`/api/cards/${board.cards.a}`)).status).toBe(status);
    }
    expect(await titles(ada, board.id)).toEqual({ todo: ['a', 'b', 'c'], done: ['x'] });
  });

  it.each(['999999', 'abc', '2147483648'])('answers 404 for the id %s', async (id) => {
    const eve = await signUp(app, 'Eve');
    expect((await eve.patch(`/api/cards/${id}`, { title: 'x' })).status).toBe(404);
    expect((await eve.delete(`/api/cards/${id}`)).status).toBe(404);
  });
});
