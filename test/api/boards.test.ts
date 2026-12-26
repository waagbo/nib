import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addMember, makeBoard, signUp, startTestApp, titles, type TestApp } from './helpers.ts';

let app: TestApp;
beforeAll(async () => {
  app = await startTestApp();
});
afterAll(async () => app.stop());

describe('boards, lists and cards', () => {
  it('answers as the API table says', async () => {
    const ada = await signUp(app);
    expect((await ada.get('/api/boards')).body).toEqual([]);

    const board = await ada.post('/api/boards', { name: ' Work ' });
    expect(board.status).toBe(201);
    expect(board.body).toEqual({ id: expect.any(Number), name: 'Work', ownerId: ada.user.id });
    await ada.post('/api/boards', { name: 'Home' });
    expect((await ada.get('/api/boards')).body.map((b: any) => b.name)).toEqual(['Work', 'Home']);
    expect((await ada.get(`/api/boards/${board.body.id}`)).body).toEqual({
      ...board.body,
      members: [ada.user],
      lists: [],
    });

    const list = await ada.post(`/api/boards/${board.body.id}/lists`, { name: 'To do' });
    expect(list.status).toBe(201);
    expect(list.body).toEqual({ id: expect.any(Number), name: 'To do', position: 0 });

    const card = await ada.post(`/api/lists/${list.body.id}/cards`, { title: 'Write' });
    expect(card.status).toBe(201);
    expect(card.body).toEqual({
      id: expect.any(Number),
      listId: list.body.id,
      title: 'Write',
      description: '',
      dueDate: null,
      assigneeId: null,
      position: 0,
    });
    expect((await ada.get(`/api/boards/${board.body.id}`)).body.lists).toEqual([
      { ...list.body, cards: [card.body] },
    ]);
  });

  it('answers 400 for invalid names and titles', async () => {
    const ada = await signUp(app);
    const board = await makeBoard(ada, { 'To do': [] });
    const list = board.lists['To do'];
    const status = async (path: string, body: unknown) => (await ada.post(path, body)).status;

    expect(await status('/api/boards', { name: '' })).toBe(400);
    expect(await status('/api/boards', { name: 'n'.repeat(100) })).toBe(201);
    expect(await status(`/api/boards/${board.id}/lists`, { name: 'n'.repeat(100) })).toBe(201);
    expect(await status('/api/boards', { name: 'n'.repeat(101) })).toBe(400);
    expect(await status(`/api/boards/${board.id}/lists`, {})).toBe(400);
    expect(await status(`/api/boards/${board.id}/lists`, { name: 'n'.repeat(101) })).toBe(400);
    expect(await status(`/api/lists/${list}/cards`, { title: ' ' })).toBe(400);
    expect(await status(`/api/lists/${list}/cards`, { title: 't'.repeat(201) })).toBe(400);
    expect(await status(`/api/lists/${list}/cards`, { title: 't', assigneeId: ada.user.id })).toBe(400);
    expect(await status(`/api/lists/${list}/cards`, { title: 't'.repeat(200) })).toBe(201);
  });
});

describe('moving a card', () => {
  async function setUp() {
    const ada = await signUp(app);
    const board = await makeBoard(ada, { todo: ['a', 'b', 'c'], done: ['x'] });
    const move = (card: string, list: string, position: unknown) =>
      ada.post(`/api/cards/${board.cards[card]}/move`, { listId: board.lists[list], position });
    return { ada, board, move };
  }

  it('moves within its list, down and up', async () => {
    const { ada, board, move } = await setUp();
    expect((await move('a', 'todo', 2)).body).toMatchObject({ title: 'a', position: 2 });
    expect(await titles(ada, board.id)).toEqual({ todo: ['b', 'c', 'a'], done: ['x'] });
    await move('a', 'todo', 0);
    expect(await titles(ada, board.id)).toEqual({ todo: ['a', 'b', 'c'], done: ['x'] });
  });

  it('moves to another list, and a second member sees the same order', async () => {
    const { ada, board, move } = await setUp();
    const bo = await signUp(app, 'Bo');
    await addMember(app, board.id, bo.user.id);

    const moved = await move('b', 'done', 0);
    expect(moved.status).toBe(200);
    expect(moved.body).toMatchObject({ listId: board.lists.done, position: 0 });
    expect(await titles(bo, board.id)).toEqual({ todo: ['a', 'c'], done: ['b', 'x'] });
  });

  it('takes a position past the end to mean the end', async () => {
    const { ada, board, move } = await setUp();
    expect((await move('a', 'done', 99)).body.position).toBe(1);
    expect((await move('b', 'todo', 1e20)).body.position).toBe(1);
    expect(await titles(ada, board.id)).toEqual({ todo: ['c', 'b'], done: ['x', 'a'] });
  });

  it.each([-1, 1.5, '1', null, undefined])('answers 400 for the position %s', async (position) => {
    const { move } = await setUp();
    expect((await move('a', 'todo', position)).status).toBe(400);
  });

  it('cannot move a card to another board', async () => {
    const { ada, board } = await setUp();
    const other = await makeBoard(ada, { elsewhere: [] });
    const response = await ada.post(`/api/cards/${board.cards.a}/move`, {
      listId: other.lists.elsewhere,
      position: 0,
    });
    expect(response.status).toBe(400);
  });

  it('leaves no gaps or duplicates after simultaneous moves and additions', async () => {
    const { ada, board, move } = await setUp();
    const cards = ['a', 'b', 'c', 'x'];
    const results = await Promise.all([
      ...Array.from({ length: 40 }, (_, i) => move(cards[i % 4]!, i % 3 ? 'todo' : 'done', (i * 7) % 4)),
      ...Array.from({ length: 10 }, (_, i) =>
        ada.post(`/api/lists/${board.lists.todo}/cards`, { title: `new${i}` }),
      ),
    ]);
    expect(results.filter((r) => r.status >= 300)).toEqual([]);
    const all = Object.values(await titles(ada, board.id)).flat();
    expect(all).toHaveLength(14);
    expect(new Set(all).size).toBe(14);
  });
});
