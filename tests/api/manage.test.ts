import { describe, expect, test } from 'vitest';
import type { BoardContents } from '../../src/shared/types.js';
import { useApp } from './harness.js';
import { sendWhileBoardHeld } from './held-board.js';

const { signUp, database } = useApp();

type Person = Awaited<ReturnType<typeof signUp>>;

/** Ada's board with the lists, each with the cards, and Grace as a member. */
async function setUp(names: Record<string, string[]> = { 'To do': ['A', 'B'] }) {
  const ada = await signUp('Ada');
  const grace = await signUp('Grace');
  const board = (await ada.post('/api/boards', { name: 'Release' })).body;
  await ada.post(`/api/boards/${board.id}/members`, { email: grace.user.email });
  const lists: Record<string, number> = {};
  for (const [name, titles] of Object.entries(names)) {
    lists[name] = (await ada.post(`/api/boards/${board.id}/lists`, { name })).body.id;
    for (const title of titles) await ada.post(`/api/lists/${lists[name]}/cards`, { title });
  }
  return { ada, grace, board, lists };
}

const contentsOf = async (person: Person, boardId: number): Promise<BoardContents> =>
  (await person.get(`/api/boards/${boardId}`)).body;

/** The lists as `[position, name, card titles]`. */
const layout = async (person: Person, boardId: number) =>
  (await contentsOf(person, boardId)).lists.map((list) => [list.position, list.name, list.cards.map((card) => card.title)]);

describe('renaming a board', () => {
  test('by the owner answers the board under its new name', async () => {
    const { ada, grace, board } = await setUp();

    const response = await ada.patch(`/api/boards/${board.id}`, { name: '  Launch ' });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ id: board.id, name: 'Launch', ownerId: ada.user.id });
    expect((await contentsOf(grace, board.id)).name).toBe('Launch');
  });

  test('by a member is refused with 403, and changes nothing', async () => {
    const { ada, grace, board } = await setUp();

    const response = await grace.patch(`/api/boards/${board.id}`, { name: 'Mine' });

    expect(response.status).toBe(403);
    expect((await contentsOf(ada, board.id)).name).toBe('Release');
  });

  test.each([
    ['no name', {}],
    ['a blank name', { name: '  ' }],
    ['a name of 101 characters', { name: 'x'.repeat(101) }],
  ])('with %s is refused', async (_, body) => {
    const { ada, board } = await setUp();

    expect((await ada.patch(`/api/boards/${board.id}`, body)).status).toBe(400);
  });

  test('takes a name of 100 characters', async () => {
    const { ada, board } = await setUp();

    expect((await ada.patch(`/api/boards/${board.id}`, { name: 'x'.repeat(100) })).status).toBe(200);
  });
});

describe('deleting a board', () => {
  test('by the owner deletes everything on it, and nothing else', async () => {
    const { ada, grace, board, lists } = await setUp();
    const cardId = (await contentsOf(ada, board.id)).lists[0]!.cards[0]!.id;
    const other = (await ada.post('/api/boards', { name: 'Other' })).body;

    const response = await ada.delete(`/api/boards/${board.id}`);

    expect(response.status).toBe(204);
    expect((await ada.get(`/api/boards/${board.id}`)).status).toBe(404);
    expect((await grace.get('/api/boards')).body).toEqual([]);
    expect((await ada.get('/api/boards')).body).toEqual([other]);
    expect((await ada.patch(`/api/lists/${lists['To do']}`, { name: 'x' })).status).toBe(404);
    expect((await ada.patch(`/api/cards/${cardId}`, { title: 'x' })).status).toBe(404);
  });

  test('by a member is refused with 403, and changes nothing', async () => {
    const { ada, grace, board } = await setUp();

    expect((await grace.delete(`/api/boards/${board.id}`)).status).toBe(403);
    expect(await layout(ada, board.id)).toEqual([[0, 'To do', ['A', 'B']]]);
  });

  test.each([
    ['inviting', (ada: Person, id: number, email: string) => ada.post(`/api/boards/${id}/members`, { email })],
    ['renaming it', (ada: Person, id: number) => ada.patch(`/api/boards/${id}`, { name: 'x' })],
    ['deleting it', (ada: Person, id: number) => ada.delete(`/api/boards/${id}`)],
    ['adding a list', (ada: Person, id: number) => ada.post(`/api/boards/${id}/lists`, { name: 'x' })],
  ])('while %s answers that request 404', async (_, send) => {
    const { ada, board } = await setUp();
    const joiner = await signUp('Joan');

    const response = await sendWhileBoardHeld(
      database(),
      board.id,
      () => send(ada, board.id, joiner.user.email),
      (tx) => tx`delete from boards where id = ${board.id}`,
    );

    expect(response.status).toBe(404);
  });
});

const three = { 'To do': ['A'], Doing: ['B'], Done: ['C'] };

describe('changing a list', () => {
  test('renames it and answers the list', async () => {
    const { grace, board, lists } = await setUp(three);

    const response = await grace.patch(`/api/lists/${lists.Doing}`, { name: ' Under way ' });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ id: lists.Doing, name: 'Under way', position: 1 });
    expect(await layout(grace, board.id)).toEqual([[0, 'To do', ['A']], [1, 'Under way', ['B']], [2, 'Done', ['C']]]);
  });

  test.each([
    ['Done', 0, ['Done', 'To do', 'Doing']],
    ['To do', 1, ['Doing', 'To do', 'Done']],
    ['To do', 2, ['Doing', 'Done', 'To do']],
    ['To do', 3, ['Doing', 'Done', 'To do']],
    ['To do', 99, ['Doing', 'Done', 'To do']],
  ] as const)('moves %s to position %i, and the others make room', async (name, position, order) => {
    const { grace, board, lists } = await setUp(three);

    const response = await grace.patch(`/api/lists/${lists[name]}`, { position });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ id: lists[name], name, position: order.indexOf(name) });
    expect((await layout(grace, board.id)).map(([at, listName]) => [at, listName])).toEqual(order.map((n, i) => [i, n]));
  });

  test('renames and moves it at once', async () => {
    const { ada, lists } = await setUp(three);

    const response = await ada.patch(`/api/lists/${lists.Done}`, { name: 'Shipped', position: 0 });

    expect(response.body).toEqual({ id: lists.Done, name: 'Shipped', position: 0 });
  });

  test('with nothing to change answers the list as it is', async () => {
    const { ada, lists } = await setUp(three);

    const response = await ada.patch(`/api/lists/${lists.Doing}`, {});

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ id: lists.Doing, name: 'Doing', position: 1 });
  });

  test.each([
    ['a blank name', { name: ' ' }],
    ['a name of 101 characters', { name: 'x'.repeat(101) }],
    ['a negative position', { position: -1 }],
    ['a position between two', { position: 0.5 }],
    ['a position as text', { position: '1' }],
  ])('with %s is refused', async (_, body) => {
    const { ada, lists } = await setUp();

    expect((await ada.patch(`/api/lists/${lists['To do']}`, body)).status).toBe(400);
  });

  test('takes a name of 100 characters', async () => {
    const { ada, lists } = await setUp();

    expect((await ada.patch(`/api/lists/${lists['To do']}`, { name: 'x'.repeat(100) })).status).toBe(200);
  });

  test('at the same moment as others leaves positions without gaps', async () => {
    const { ada, board, lists } = await setUp(three);

    await Promise.all(Object.values(lists).map((id) => ada.patch(`/api/lists/${id}`, { position: 0 })));

    expect((await layout(ada, board.id)).map(([position]) => position)).toEqual([0, 1, 2]);
  });
});

describe('deleting a list', () => {
  test('deletes its cards, and numbers the other lists from 0', async () => {
    const { ada, grace, board, lists } = await setUp(three);
    const cardId = (await contentsOf(ada, board.id)).lists[0]!.cards[0]!.id;

    const response = await grace.delete(`/api/lists/${lists['To do']}`);

    expect(response.status).toBe(204);
    expect(await layout(ada, board.id)).toEqual([[0, 'Doing', ['B']], [1, 'Done', ['C']]]);
    expect((await ada.patch(`/api/cards/${cardId}`, { title: 'x' })).status).toBe(404);
    expect((await ada.delete(`/api/lists/${lists['To do']}`)).status).toBe(404);
  });
});

test.each([
  ['changing', (person: Person, id: number) => person.patch(`/api/lists/${id}`, { name: 'x', position: 1 })],
  ['deleting', (person: Person, id: number) => person.delete(`/api/lists/${id}`)],
])('a member removed while %s a list changes nothing', async (_, send) => {
  const { ada, grace, board, lists } = await setUp(three);

  const response = await sendWhileBoardHeld(
    database(),
    board.id,
    () => send(grace, lists['To do']!),
    (tx) => tx`delete from members where board_id = ${board.id} and user_id = ${grace.user.id}`,
  );

  expect(response.status).toBe(404);
  expect(await layout(ada, board.id)).toEqual([[0, 'To do', ['A']], [1, 'Doing', ['B']], [2, 'Done', ['C']]]);
});
