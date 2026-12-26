import { beforeAll, describe, expect, it } from 'vitest';
import type { FullBoard } from '../src/shared/api.js';
import { useServer } from './harness.js';

const server = useServer();

let ada: Awaited<ReturnType<typeof server.signedUp>>;

beforeAll(async () => {
  ada = await server.signedUp('Ada');
});

/** A new board with the lists "To do" (cards A, B, C) and "Doing" (cards X, Y). */
async function newBoard() {
  const board = (await ada.request('POST', '/api/boards', { name: 'Launch' })).body;
  const ids: Record<string, number> = { board: board.id };
  for (const [name, titles] of [['todo', ['A', 'B', 'C']], ['doing', ['X', 'Y']]] as const) {
    ids[name] = (await ada.request('POST', `/api/boards/${board.id}/lists`, { name })).body.id;
    for (const title of titles) {
      ids[title] = (await ada.request('POST', `/api/lists/${ids[name]}/cards`, { title })).body.id;
    }
  }
  return ids;
}

/** The titles in each list, after a new load of the board. Also checks the positions. */
async function titles(boardId: number) {
  const board = (await ada.request('GET', `/api/boards/${boardId}`)).body as FullBoard;
  return board.lists.map((list) => {
    expect(list.cards.map((card) => card.position)).toEqual(list.cards.map((_, i) => i));
    expect(list.cards.every((card) => card.listId === list.id)).toBe(true);
    return list.cards.map((card) => card.title).join('');
  });
}

const move = (cardId: number, listId: unknown, position: unknown) =>
  ada.request('POST', `/api/cards/${cardId}/move`, { listId, position });

describe('a card move', () => {
  it.each([
    ['up in its list', 'C', 'todo', 0, ['CAB', 'XY']],
    ['down in its list', 'A', 'todo', 2, ['BCA', 'XY']],
    ['to the same place', 'B', 'todo', 1, ['ABC', 'XY']],
    ['to the top of another list', 'B', 'doing', 0, ['AC', 'BXY']],
    ['into another list', 'A', 'doing', 1, ['BC', 'XAY']],
    ['to the end of another list', 'C', 'doing', 2, ['AB', 'XYC']],
    ['past the end of another list, so it goes last', 'A', 'doing', 99, ['BC', 'XYA']],
    ['past the end of its list, so it goes last', 'A', 'todo', 3, ['BCA', 'XY']],
  ])('goes %s', async (_label, title, list, position, expected) => {
    const ids = await newBoard();

    const response = await move(ids[title]!, ids[list], position);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      id: ids[title],
      listId: ids[list],
      title,
      description: '',
      dueDate: null,
      assigneeId: null,
      position: expected[list === 'todo' ? 0 : 1]!.indexOf(title),
    });
    expect(await titles(ids.board!)).toEqual(expected);
  });

  it('can go into an empty list', async () => {
    const ids = await newBoard();
    const done = (await ada.request('POST', `/api/boards/${ids.board}/lists`, { name: 'Done' })).body;

    await move(ids.B!, done.id, 5);

    expect(await titles(ids.board!)).toEqual(['AC', 'XY', 'B']);
  });

  it('keeps each card one time when moves arrive at the same time', async () => {
    const ids = await newBoard();

    const responses = await Promise.all([
      move(ids.A!, ids.doing, 0),
      move(ids.B!, ids.doing, 0),
      move(ids.X!, ids.todo, 0),
      move(ids.Y!, ids.todo, 1),
      move(ids.C!, ids.todo, 0),
      move(ids.A!, ids.todo, 2),
    ]);

    expect(responses.map((r) => r.status)).toEqual(Array(6).fill(200));
    expect((await titles(ids.board!)).join('').split('').sort().join('')).toBe('ABCXY');
  });

  it.each([
    ['a negative position', -1],
    ['a position that is not a whole number', 1.5],
    ['a position that is text', '1'],
    ['no position', undefined],
  ])('refuses %s', async (_label, position) => {
    const ids = await newBoard();

    const response = await move(ids.A!, ids.doing, position);

    expect(response.status).toBe(400);
    expect(await titles(ids.board!)).toEqual(['ABC', 'XY']);
  });

  it('cannot go to a list on a different board', async () => {
    const ids = await newBoard();
    const other = await newBoard();

    const response = await move(ids.A!, other.todo, 0);

    expect(response.status).toBe(404);
    expect(response.body).toEqual({ error: 'list not found' });
    expect(await titles(ids.board!)).toEqual(['ABC', 'XY']);
    expect(await titles(other.board!)).toEqual(['ABC', 'XY']);
  });

  it('gives 404 to a person who is not a member, and 401 without a session', async () => {
    const ids = await newBoard();
    const mallory = await server.signedUp('Mallory');
    const body = { listId: ids.doing, position: 0 };

    const stranger = await mallory.request('POST', `/api/cards/${ids.A}/move`, body);
    const nobody = await server.client().request('POST', `/api/cards/${ids.A}/move`, body);

    expect(stranger.status).toBe(404);
    expect(stranger.body).toEqual({ error: 'card not found' });
    expect(nobody.status).toBe(401);
    expect(await titles(ids.board!)).toEqual(['ABC', 'XY']);
  });
});
