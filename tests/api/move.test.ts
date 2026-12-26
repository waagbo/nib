import { describe, expect, test } from 'vitest';
import type { BoardContents, Card, List } from '../../src/shared/types.js';
import { useApp } from './harness.js';

const { signUp } = useApp();

/** A board with a list "To do" holding cards A, B and C, and a list "Done" holding D. */
async function setUp() {
  const ada = await signUp();
  const board = (await ada.post('/api/boards', { name: 'Release' })).body;
  const addList = async (name: string): Promise<List> =>
    (await ada.post(`/api/boards/${board.id}/lists`, { name })).body;
  const addCard = async (list: List, title: string): Promise<Card> =>
    (await ada.post(`/api/lists/${list.id}/cards`, { title })).body;

  const todo = await addList('To do');
  const done = await addList('Done');
  const a = await addCard(todo, 'A');
  const b = await addCard(todo, 'B');
  const c = await addCard(todo, 'C');
  const d = await addCard(done, 'D');

  const move = (card: Card, listId: number, position: number) =>
    ada.post(`/api/cards/${card.id}/move`, { listId, position });

  /** The titles in each list, after checking that positions count from 0. */
  async function titles() {
    const contents: BoardContents = (await ada.get(`/api/boards/${board.id}`)).body;
    return contents.lists.map((list) => {
      expect(list.cards.map((card) => card.position)).toEqual(list.cards.map((_, i) => i));
      return list.cards.map((card) => card.title).join('');
    });
  }

  return { ada, todo, done, a, b, c, d, move, titles };
}

describe('moving a card', () => {
  test.each([
    ['down', 0, 2, 'BCA'],
    ['up', 2, 0, 'CAB'],
    ['to where it is', 1, 1, 'ABC'],
    ['past the end', 0, 99, 'BCA'],
  ])('within its list, %s', async (_, from, to, expected) => {
    const { todo, a, b, c, move, titles } = await setUp();

    const response = await move([a, b, c][from]!, todo.id, to);

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ listId: todo.id, position: expected.indexOf('ABC'[from]!) });
    expect(await titles()).toEqual([expected, 'D']);
  });

  test.each([
    [0, 'BD'],
    [1, 'DB'],
    [99, 'DB'],
  ])('to another list at position %i', async (position, expected) => {
    const { done, b, move, titles } = await setUp();

    const response = await move(b, done.id, position);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ ...b, listId: done.id, position: expected.indexOf('B') });
    expect(await titles()).toEqual(['AC', expected]);
  });

  test('to a list on another board of theirs is refused and changes nothing', async () => {
    const { ada, a, move, titles } = await setUp();
    const other = (await ada.post('/api/boards', { name: 'Other' })).body;
    const list = (await ada.post(`/api/boards/${other.id}/lists`, { name: 'Elsewhere' })).body;

    const response = await move(a, list.id, 0);

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: 'a card can only move to a list on its own board' });
    expect(await titles()).toEqual(['ABC', 'D']);
  });

  test('to a list on someone else’s board answers as for a list that does not exist', async () => {
    const { a, move } = await setUp();
    const theirs = await setUp();

    const hidden = await move(a, theirs.todo.id, 0);
    const missing = await move(a, 999999, 0);

    expect(hidden.status).toBe(404);
    expect(hidden).toMatchObject({ status: missing.status, body: missing.body });
  });

  test.each([
    ['a negative position', { position: -1 }],
    ['a fractional position', { position: 0.5 }],
    ['no position', {}],
  ])('with %s is refused', async (_, body) => {
    const { ada, a, todo } = await setUp();

    const response = await ada.post(`/api/cards/${a.id}/move`, { listId: todo.id, ...body });

    expect(response.status).toBe(400);
  });

  test('many times at once leaves every list with positions from 0', async () => {
    const { todo, done, a, b, c, d, move, titles } = await setUp();

    const responses = await Promise.all(
      [a, b, c, d, a, b, c, d].map((card, i) => move(card, i % 2 ? todo.id : done.id, i % 3)),
    );

    expect(responses.map((response) => response.status)).toEqual(Array(8).fill(200));
    expect((await titles()).join('').split('').sort()).toEqual(['A', 'B', 'C', 'D']);
  });
});
