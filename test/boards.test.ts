import { describe, expect, it } from 'vitest';
import { useServer } from './harness.js';

const server = useServer();

describe('boards', () => {
  it('has no lists when it is new, and the user who makes it is the owner and a member', async () => {
    const ada = await server.signedUp('Ada');

    const created = await ada.request('POST', '/api/boards', { name: 'Launch' });
    const board = await ada.request('GET', `/api/boards/${created.body.id}`);

    expect(created.status).toBe(201);
    expect(created.body).toEqual({ id: expect.any(Number), name: 'Launch', ownerId: ada.user.id });
    expect(board.status).toBe(200);
    expect(board.body).toEqual({ ...created.body, members: [ada.user], lists: [] });
  });

  it('shows each user only their own boards', async () => {
    const ada = await server.signedUp('Ada');
    const grace = await server.signedUp('Grace');
    const launch = await ada.request('POST', '/api/boards', { name: 'Launch' });
    const garden = await grace.request('POST', '/api/boards', { name: 'Garden' });

    expect((await ada.request('GET', '/api/boards')).body).toEqual([launch.body]);
    expect((await grace.request('GET', '/api/boards')).body).toEqual([garden.body]);
  });

  it('cannot have an empty name', async () => {
    const ada = await server.signedUp();

    const response = await ada.request('POST', '/api/boards', { name: '  ' });

    expect(response.status).toBe(400);
    expect((await ada.request('GET', '/api/boards')).body).toEqual([]);
  });
});

describe('lists and cards', () => {
  it('puts a new list and a new card last', async () => {
    const ada = await server.signedUp();
    const board = (await ada.request('POST', '/api/boards', { name: 'Launch' })).body;

    const todo = await ada.request('POST', `/api/boards/${board.id}/lists`, { name: 'To do' });
    const done = await ada.request('POST', `/api/boards/${board.id}/lists`, { name: 'Done' });
    const first = await ada.request('POST', `/api/lists/${todo.body.id}/cards`, { title: 'Write' });
    const second = await ada.request('POST', `/api/lists/${todo.body.id}/cards`, { title: 'Send' });

    expect(todo.status).toBe(201);
    expect(todo.body).toEqual({ id: expect.any(Number), name: 'To do', position: 0 });
    expect(done.body.position).toBe(1);
    expect(first.status).toBe(201);
    expect(first.body).toEqual({
      id: expect.any(Number),
      listId: todo.body.id,
      title: 'Write',
      description: '',
      dueDate: null,
      assigneeId: null,
      position: 0,
    });
    expect(second.body.position).toBe(1);
    expect((await ada.request('GET', `/api/boards/${board.id}`)).body.lists).toEqual([
      { ...todo.body, cards: [first.body, second.body] },
      { ...done.body, cards: [] },
    ]);
  });

  it('gives different positions to cards that arrive at the same time', async () => {
    const ada = await server.signedUp();
    const board = (await ada.request('POST', '/api/boards', { name: 'Launch' })).body;
    const list = (await ada.request('POST', `/api/boards/${board.id}/lists`, { name: 'To do' })).body;

    const responses = await Promise.all(
      Array.from({ length: 8 }, (_, i) => ada.request('POST', `/api/lists/${list.id}/cards`, { title: `${i}` })),
    );

    expect(responses.map((r) => r.status)).toEqual(Array(8).fill(201));
    expect(responses.map((r) => r.body.position).sort()).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  });

  it('cannot have an empty name or title', async () => {
    const ada = await server.signedUp();
    const board = (await ada.request('POST', '/api/boards', { name: 'Launch' })).body;
    const list = (await ada.request('POST', `/api/boards/${board.id}/lists`, { name: 'To do' })).body;

    expect((await ada.request('POST', `/api/boards/${board.id}/lists`, { name: ' ' })).status).toBe(400);
    expect((await ada.request('POST', `/api/lists/${list.id}/cards`, { title: '' })).status).toBe(400);
    expect((await ada.request('POST', `/api/lists/${list.id}/cards`, { title: 'a'.repeat(201) })).status).toBe(400);
  });
});

describe('access', () => {
  async function adasBoard() {
    const ada = await server.signedUp('Ada');
    const board = (await ada.request('POST', '/api/boards', { name: 'Secret' })).body;
    const list = (await ada.request('POST', `/api/boards/${board.id}/lists`, { name: 'To do' })).body;
    return { ada, board, list };
  }

  it('gives 404 to a person who is not a member, and changes nothing', async () => {
    const { ada, board, list } = await adasBoard();
    const mallory = await server.signedUp('Mallory');

    const responses = [
      await mallory.request('GET', `/api/boards/${board.id}`),
      await mallory.request('POST', `/api/boards/${board.id}/lists`, { name: 'Mine' }),
      await mallory.request('POST', `/api/lists/${list.id}/cards`, { title: 'Mine' }),
    ];

    expect(responses.map((r) => r.status)).toEqual([404, 404, 404]);
    expect((await ada.request('GET', `/api/boards/${board.id}`)).body.lists).toEqual([{ ...list, cards: [] }]);
  });

  it.each(['999999999', '99999999999999999999', 'abc', '-1', '1.5'])('gives 404 for the id %s', async (id) => {
    const ada = await server.signedUp();

    expect((await ada.request('GET', `/api/boards/${id}`)).status).toBe(404);
    expect((await ada.request('POST', `/api/boards/${id}/lists`, { name: 'x' })).status).toBe(404);
    expect((await ada.request('POST', `/api/lists/${id}/cards`, { title: 'x' })).status).toBe(404);
  });

  it('gives 401 without a session', async () => {
    const { board, list } = await adasBoard();
    const nobody = server.client();

    const responses = [
      await nobody.request('GET', '/api/boards'),
      await nobody.request('POST', '/api/boards', { name: 'x' }),
      await nobody.request('GET', `/api/boards/${board.id}`),
      await nobody.request('POST', `/api/boards/${board.id}/lists`, { name: 'x' }),
      await nobody.request('POST', `/api/lists/${list.id}/cards`, { title: 'x' }),
      // Also before the server examines the body.
      await nobody.request('POST', '/api/boards', {}),
    ];

    expect(responses.map((r) => r.status)).toEqual([401, 401, 401, 401, 401, 401]);
  });
});
