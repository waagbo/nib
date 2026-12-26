import { describe, expect, test } from 'vitest';
import { useApp } from './harness.js';

const { signUp } = useApp();

describe('boards', () => {
  test('the creator of a board is its owner and a member', async () => {
    const ada = await signUp('Ada');

    const created = await ada.post('/api/boards', { name: 'Release' });

    expect(created.status).toBe(201);
    expect(created.body).toEqual({ id: expect.any(Number), name: 'Release', ownerId: ada.user.id });
    const board = await ada.get(`/api/boards/${created.body.id}`);
    expect(board.status).toBe(200);
    expect(board.body).toEqual({ ...created.body, members: [ada.user], lists: [] });
  });

  test('My boards lists only the boards the user is a member of', async () => {
    const ada = await signUp('Ada');
    const grace = await signUp('Grace');
    const hers = (await ada.post('/api/boards', { name: 'Ada’s' })).body;
    const theirs = (await grace.post('/api/boards', { name: 'Grace’s' })).body;

    expect((await ada.get('/api/boards')).body).toEqual([hers]);
    expect((await grace.get('/api/boards')).body).toEqual([theirs]);
  });

  test('a board needs a name', async () => {
    const ada = await signUp();

    const response = await ada.post('/api/boards', { name: ' ' });

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: expect.any(String) });
  });
});

describe('lists and cards', () => {
  test('are added last, and a card needs only a title', async () => {
    const ada = await signUp();
    const board = (await ada.post('/api/boards', { name: 'Release' })).body;

    const todo = await ada.post(`/api/boards/${board.id}/lists`, { name: 'To do' });
    const done = await ada.post(`/api/boards/${board.id}/lists`, { name: 'Done' });
    expect(todo.status).toBe(201);
    expect(todo.body).toEqual({ id: expect.any(Number), name: 'To do', position: 0 });
    expect(done.body.position).toBe(1);

    const first = await ada.post(`/api/lists/${todo.body.id}/cards`, { title: 'Write notes' });
    const second = await ada.post(`/api/lists/${todo.body.id}/cards`, { title: 'Tag release' });
    expect(first.status).toBe(201);
    expect(first.body).toEqual({
      id: expect.any(Number),
      listId: todo.body.id,
      title: 'Write notes',
      description: '',
      dueDate: null,
      assigneeId: null,
      position: 0,
    });
    expect(second.body.position).toBe(1);

    const contents = (await ada.get(`/api/boards/${board.id}`)).body;
    expect(contents.lists).toEqual([
      { ...todo.body, cards: [first.body, second.body] },
      { ...done.body, cards: [] },
    ]);
  });

  test('cards added at the same moment each get their own position', async () => {
    const ada = await signUp();
    const board = (await ada.post('/api/boards', { name: 'Release' })).body;
    const list = (await ada.post(`/api/boards/${board.id}/lists`, { name: 'To do' })).body;

    const added = await Promise.all(
      Array.from({ length: 8 }, (_, i) => ada.post(`/api/lists/${list.id}/cards`, { title: `Card ${i}` })),
    );

    expect(added.map((response) => response.body.position).sort()).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  });

  test('need a name or a title', async () => {
    const ada = await signUp();
    const board = (await ada.post('/api/boards', { name: 'Release' })).body;
    const list = (await ada.post(`/api/boards/${board.id}/lists`, { name: 'To do' })).body;

    expect((await ada.post(`/api/boards/${board.id}/lists`, {})).status).toBe(400);
    expect((await ada.post(`/api/lists/${list.id}/cards`, { title: '' })).status).toBe(400);
  });
});
