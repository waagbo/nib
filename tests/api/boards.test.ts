import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { boardWith, signedUp, startApp, titlesOn } from './helpers.js';

let app: Awaited<ReturnType<typeof startApp>>;
beforeAll(async () => {
  app = await startApp();
});
afterAll(() => app.close());

describe('boards, lists and cards', () => {
  it('creates a board that its owner sees among their boards', async () => {
    const ada = await signedUp(app.url);
    expect(await ada.send('GET', '/api/boards')).toMatchObject({ status: 200, body: [] });
    const created = await ada.send('POST', '/api/boards', { name: ' Release ' });
    expect(created.status).toBe(201);
    expect(created.body).toEqual({ id: expect.any(Number), name: 'Release', ownerId: ada.id });
    expect((await ada.send('GET', '/api/boards')).body).toEqual([created.body]);
  });

  it('places new lists and cards last', async () => {
    const ada = await signedUp(app.url);
    const board = await boardWith(ada, { 'To do': ['first', 'second'], Done: [] });
    const answer = await ada.send('GET', `/api/boards/${board.id}`);
    const card = (title: string, position: number) => ({
      id: board.cards[title],
      listId: board.lists[0],
      title,
      description: '',
      dueDate: null,
      assigneeId: null,
      position,
    });
    expect(answer.body).toEqual({
      id: board.id,
      name: 'Work',
      ownerId: ada.id,
      members: [{ id: ada.id, name: ada.name, email: ada.email }],
      lists: [
        { id: board.lists[0], name: 'To do', position: 0, cards: [card('first', 0), card('second', 1)] },
        { id: board.lists[1], name: 'Done', position: 1, cards: [] },
      ],
    });
  });

  it('answers a new list and a new card in the shapes of the design', async () => {
    const ada = await signedUp(app.url);
    const board = await boardWith(ada);
    const list = await ada.send('POST', `/api/boards/${board.id}/lists`, { name: 'Doing' });
    expect(list.body).toEqual({ id: expect.any(Number), name: 'Doing', position: 0 });
    const card = await ada.send('POST', `/api/lists/${list.body.id}/cards`, { title: 'Write' });
    expect(card.body).toEqual({
      id: expect.any(Number),
      listId: list.body.id,
      title: 'Write',
      description: '',
      dueDate: null,
      assigneeId: null,
      position: 0,
    });
  });

  it('keeps positions without gaps when lists and cards are added at the same time', async () => {
    const ada = await signedUp(app.url);
    const board = await boardWith(ada, { 'To do': [] });
    const answers = await Promise.all([
      ...Array.from({ length: 10 }, (_, i) => ada.send('POST', `/api/lists/${board.lists[0]}/cards`, { title: `c${i}` })),
      ...Array.from({ length: 5 }, (_, i) => ada.send('POST', `/api/boards/${board.id}/lists`, { name: `l${i}` })),
    ]);
    expect(answers.map((answer) => answer.status)).toEqual(Array(15).fill(201));
    const lists = (await ada.send('GET', `/api/boards/${board.id}`)).body.lists;
    expect(lists.map((list: { position: number }) => list.position)).toEqual([0, 1, 2, 3, 4, 5]);
    expect((await titlesOn(ada, board.id))[0]).toHaveLength(10);
  });

  it('accepts names of 100 characters and titles of 200, and no more', async () => {
    const ada = await signedUp(app.url);
    const board = await boardWith(ada, { 'To do': [] });
    const post = async (path: string, body: object) => (await ada.send('POST', path, body)).status;
    expect(await post('/api/boards', { name: 'b'.repeat(100) })).toBe(201);
    expect(await post('/api/boards', { name: 'b'.repeat(101) })).toBe(400);
    expect(await post(`/api/boards/${board.id}/lists`, { name: 'l'.repeat(100) })).toBe(201);
    expect(await post(`/api/boards/${board.id}/lists`, { name: 'l'.repeat(101) })).toBe(400);
    expect(await post(`/api/lists/${board.lists[0]}/cards`, { title: '😀'.repeat(200) })).toBe(201);
    expect(await post(`/api/lists/${board.lists[0]}/cards`, { title: 't'.repeat(201) })).toBe(400);
    expect(await post(`/api/lists/${board.lists[0]}/cards`, { title: ' ' })).toBe(400);
    expect(await post('/api/boards', {})).toBe(400);
  });
});

describe('a user who is not a member', () => {
  it('does not see the board and gets 404 for everything on it', async () => {
    const ada = await signedUp(app.url);
    const eve = await signedUp(app.url, 'Eve');
    const board = await boardWith(ada, { 'To do': ['secret'], Done: [] });
    const evesBoard = await boardWith(eve, { Mine: [] });

    expect((await eve.send('GET', '/api/boards')).body.map((b: { id: number }) => b.id)).toEqual([evesBoard.id]);
    const attempts = [
      await eve.send('GET', `/api/boards/${board.id}`),
      await eve.send('POST', `/api/boards/${board.id}/lists`, { name: 'x' }),
      await eve.send('POST', `/api/lists/${board.lists[0]}/cards`, { title: 'x' }),
      await eve.send('POST', `/api/cards/${board.cards.secret}/move`, { listId: board.lists[1], position: 0 }),
      await eve.send('POST', `/api/cards/${board.cards.secret}/move`, { listId: evesBoard.lists[0], position: 0 }),
    ];
    expect(attempts.map((answer) => answer.status)).toEqual([404, 404, 404, 404, 404]);
    expect(await titlesOn(ada, board.id)).toEqual([['secret'], []]);
  });

  it.each(['999999999', '2147483647', '2147483648', '99999999999999', 'abc', '-1', '1.5'])('gets 404 for the board id %s', async (id) => {
    const ada = await signedUp(app.url);
    expect((await ada.send('GET', `/api/boards/${id}`)).status).toBe(404);
  });
});
