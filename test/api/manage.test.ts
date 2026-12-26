import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addMember, makeBoard, signUp, startTestApp, titles, type TestApp } from './helpers.ts';

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

let app: TestApp;
beforeAll(async () => {
  app = await startTestApp();
});
afterAll(async () => app.stop());

describe('renaming and deleting a board', () => {
  it('lets the owner rename it', async () => {
    const ada = await signUp(app);
    const board = await makeBoard(ada, {});

    const renamed = await ada.patch(`/api/boards/${board.id}`, { name: ' Home ' });
    expect(renamed.status).toBe(200);
    expect(renamed.body).toEqual({ id: board.id, name: 'Home', ownerId: ada.user.id });
    expect((await ada.get(`/api/boards/${board.id}`)).body.name).toBe('Home');
  });

  it('takes a name of 100 characters', async () => {
    const ada = await signUp(app);
    const board = await makeBoard(ada, {});
    const name = '😀'.repeat(100);
    expect((await ada.patch(`/api/boards/${board.id}`, { name })).body.name).toBe(name);
  });

  it.each([{}, { name: ' ' }, { name: null }, { name: 'n'.repeat(101) }])(
    'answers 400 for the body %o, and keeps the name',
    async (body) => {
      const ada = await signUp(app);
      const board = await makeBoard(ada, {});
      expect((await ada.patch(`/api/boards/${board.id}`, body)).status).toBe(400);
      expect((await ada.get(`/api/boards/${board.id}`)).body.name).toBe('Work');
    },
  );

  it('lets the owner delete it, with everything on it', async () => {
    const ada = await signUp(app);
    const board = await makeBoard(ada, { todo: ['a'] });
    const kept = await makeBoard(ada, { mine: ['m'] });

    const deleted = await ada.delete(`/api/boards/${board.id}`);
    expect(deleted.status).toBe(204);
    expect((await ada.get(`/api/boards/${board.id}`)).status).toBe(404);
    expect((await ada.get('/api/boards')).body.map((b: any) => b.id)).toEqual([kept.id]);
    expect((await ada.patch(`/api/lists/${board.lists.todo}`, { name: 'x' })).status).toBe(404);
    expect((await ada.post(`/api/cards/${board.cards.a}/move`, { listId: kept.lists.mine, position: 0 })).status).toBe(404);
    expect(await titles(ada, kept.id)).toEqual({ mine: ['m'] });
  });

  it('answers 403 to a member who is not the owner', async () => {
    const ada = await signUp(app);
    const bo = await signUp(app, 'Bo');
    const board = await makeBoard(ada, { todo: ['a'] });
    await addMember(app, board.id, bo.user.id);

    expect((await bo.patch(`/api/boards/${board.id}`, { name: 'x' })).status).toBe(403);
    expect((await bo.delete(`/api/boards/${board.id}`)).status).toBe(403);
    expect((await ada.get(`/api/boards/${board.id}`)).body.name).toBe('Work');
    expect(await titles(ada, board.id)).toEqual({ todo: ['a'] });
  });
});

describe('renaming, reordering and deleting a list', () => {
  async function setUp() {
    const ada = await signUp(app);
    const board = await makeBoard(ada, { a: ['1'], b: ['2'], c: [] });
    const patch = (list: string, body: unknown) => ada.patch(`/api/lists/${board.lists[list]}`, body);
    const order = async () => Object.keys(await titles(ada, board.id));
    return { ada, board, patch, order };
  }

  it('renames it, leaving its place and cards', async () => {
    const { ada, board, patch } = await setUp();
    const renamed = await patch('b', { name: ' Doing ' });
    expect(renamed.status).toBe(200);
    expect(renamed.body).toEqual({ id: board.lists.b, name: 'Doing', position: 1 });
    expect(await titles(ada, board.id)).toEqual({ a: ['1'], Doing: ['2'], c: [] });
  });

  it('moves it right and left', async () => {
    const { patch, order } = await setUp();
    expect((await patch('a', { position: 2 })).body).toMatchObject({ name: 'a', position: 2 });
    expect(await order()).toEqual(['b', 'c', 'a']);
    await patch('a', { position: 0 });
    expect(await order()).toEqual(['a', 'b', 'c']);
    await patch('c', { position: 1 });
    expect(await order()).toEqual(['a', 'c', 'b']);
  });

  it('takes a name and a position at once', async () => {
    const { patch, order } = await setUp();
    expect((await patch('c', { name: 'first', position: 0 })).body).toMatchObject({ name: 'first', position: 0 });
    expect(await order()).toEqual(['first', 'a', 'b']);
  });

  it('takes a position past the end to mean the end', async () => {
    const { patch, order } = await setUp();
    expect((await patch('a', { position: 1e20 })).body.position).toBe(2);
    expect(await order()).toEqual(['b', 'c', 'a']);
  });

  it('takes a name of 100 characters', async () => {
    const { patch } = await setUp();
    const name = '😀'.repeat(100);
    expect((await patch('a', { name })).body.name).toBe(name);
  });

  it('takes a position one past the end to mean the end', async () => {
    const { patch, order } = await setUp();
    expect((await patch('a', { position: 3 })).body.position).toBe(2);
    expect(await order()).toEqual(['b', 'c', 'a']);
  });

  it.each([
    {},
    { position: -1 },
    { position: 1.5 },
    { position: '1' },
    { position: null },
    { name: '' },
    { name: 'n'.repeat(101) },
    { name: 'x', position: -1 },
    { name: ' ', position: 1 },
  ])('answers 400 for the body %o, and changes nothing', async (body) => {
    const { patch, order } = await setUp();
    expect((await patch('a', body)).status).toBe(400);
    expect(await order()).toEqual(['a', 'b', 'c']);
  });

  it('deletes it with its cards, and closes the gap', async () => {
    const { ada, board } = await setUp();
    expect((await ada.delete(`/api/lists/${board.lists.a}`)).status).toBe(204);
    expect(await titles(ada, board.id)).toEqual({ b: ['2'], c: [] });
    const move = await ada.post(`/api/cards/${board.cards['1']}/move`, { listId: board.lists.b, position: 0 });
    expect(move.status).toBe(404);
    expect((await ada.delete(`/api/lists/${board.lists.a}`)).status).toBe(404);
  });

  it('lets any member do it', async () => {
    const { ada, board } = await setUp();
    const bo = await signUp(app, 'Bo');
    await addMember(app, board.id, bo.user.id);
    expect((await bo.patch(`/api/lists/${board.lists.a}`, { name: 'x', position: 2 })).status).toBe(200);
    expect((await bo.delete(`/api/lists/${board.lists.b}`)).status).toBe(204);
    expect(await titles(ada, board.id)).toEqual({ c: [], x: ['1'] });
  });

  it('leaves no gaps after simultaneous reorders, additions and deletions', async () => {
    const ada = await signUp(app);
    const names = Array.from({ length: 12 }, (_, i) => `l${i}`);
    const board = await makeBoard(ada, Object.fromEntries(names.map((name) => [name, [`card of ${name}`]])));
    const id = (i: number) => board.lists[`l${i}`];

    const results = await Promise.all([
      ...Array.from({ length: 24 }, (_, i) => ada.patch(`/api/lists/${id(i % 12)}`, { position: (i * 5) % 9 })),
      ...Array.from({ length: 8 }, (_, i) => ada.post(`/api/boards/${board.id}/lists`, { name: `new${i}` })),
      ...[0, 3, 6, 9].map((i) => ada.delete(`/api/lists/${id(i)}`)),
      ...Array.from({ length: 12 }, (_, i) => ada.post(`/api/lists/${id(i)}/cards`, { title: `late ${i}` })),
    ]);
    // What comes after the deletion of its list is not found; nothing else may fail.
    expect(results.filter((r) => r.status >= 300 && r.status !== 404)).toEqual([]);
    const left = await titles(ada, board.id);
    expect(Object.keys(left).sort()).toEqual(
      [...names.filter((_, i) => i % 3), ...Array.from({ length: 8 }, (_, i) => `new${i}`)].sort(),
    );
  });

  it.each([
    ['a card added', (ada: any, board: any) => ada.post(`/api/lists/${board.lists.a}/cards`, { title: 'late' })],
    ['a rename', (ada: any, board: any) => ada.patch(`/api/lists/${board.lists.a}`, { name: 'late' })],
    ['a reorder', (ada: any, board: any) => ada.patch(`/api/lists/${board.lists.a}`, { position: 1 })],
    ['a second deletion', (ada: any, board: any) => ada.delete(`/api/lists/${board.lists.a}`)],
  ])('answers 404 to %s that waited for the list to be deleted', async (_what, late) => {
    const { ada, board, order } = await setUp();
    // Holds the board, so that both requests queue for it in the order they were sent.
    const holder = new pg.Client({ connectionString: app.schema.url });
    await holder.connect();
    await holder.query('BEGIN');
    await holder.query('SELECT 1 FROM boards WHERE id = $1 FOR UPDATE', [board.id]);
    const first = ada.delete(`/api/lists/${board.lists.a}`);
    await sleep(200);
    const second = late(ada, board);
    await sleep(200);
    await holder.query('COMMIT');
    await holder.end();

    expect((await first).status).toBe(204);
    expect((await second).status).toBe(404);
    expect(await order()).toEqual(['b', 'c']);
  });
});

describe('who may do it', () => {
  it('answers 404 to a user who is not a member, and changes nothing', async () => {
    const ada = await signUp(app);
    const eve = await signUp(app, 'Eve');
    const board = await makeBoard(ada, { todo: ['a'], done: [] });

    const answers = [
      await eve.patch(`/api/boards/${board.id}`, { name: 'x' }),
      await eve.delete(`/api/boards/${board.id}`),
      await eve.patch(`/api/lists/${board.lists.todo}`, { name: 'x', position: 1 }),
      await eve.delete(`/api/lists/${board.lists.todo}`),
    ];
    expect(answers.map((a) => a.status)).toEqual([404, 404, 404, 404]);
    expect((await ada.get(`/api/boards/${board.id}`)).body.name).toBe('Work');
    expect(await titles(ada, board.id)).toEqual({ todo: ['a'], done: [] });
  });

  it.each(['999999', 'abc', '2147483648'])('answers 404 for the id %s', async (id) => {
    const eve = await signUp(app, 'Eve');
    expect((await eve.patch(`/api/boards/${id}`, { name: 'x' })).status).toBe(404);
    expect((await eve.delete(`/api/boards/${id}`)).status).toBe(404);
    expect((await eve.patch(`/api/lists/${id}`, { name: 'x' })).status).toBe(404);
    expect((await eve.delete(`/api/lists/${id}`)).status).toBe(404);
  });
});
