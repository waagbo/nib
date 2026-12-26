import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { boardWith, signedUp, startApp, titlesOn, type Visitor } from './helpers.js';

let app: Awaited<ReturnType<typeof startApp>>;
let ada: Visitor;
beforeAll(async () => {
  app = await startApp();
  ada = await signedUp(app.url);
});
afterAll(() => app.close());

const lists = { 'To do': ['a', 'b', 'c'], Doing: ['x', 'y'], Done: [] };

describe('moving a card', () => {
  it.each([
    ['down its list', 'a', 0, 2, [['b', 'c', 'a'], ['x', 'y'], []]],
    ['up its list', 'c', 0, 0, [['c', 'a', 'b'], ['x', 'y'], []]],
    ['to where it is', 'b', 0, 1, [['a', 'b', 'c'], ['x', 'y'], []]],
    ['into another list', 'b', 1, 1, [['a', 'c'], ['x', 'b', 'y'], []]],
    ['to the end of another list', 'a', 1, 2, [['b', 'c'], ['x', 'y', 'a'], []]],
    ['into an empty list', 'b', 2, 0, [['a', 'c'], ['x', 'y'], ['b']]],
    ['one past the end of its list', 'a', 0, 3, [['b', 'c', 'a'], ['x', 'y'], []]],
    ['one past the end of another list', 'a', 1, 3, [['b', 'c'], ['x', 'y', 'a'], []]],
    ['past the end of its list', 'a', 0, 99, [['b', 'c', 'a'], ['x', 'y'], []]],
    ['past the end of another list', 'a', 1, 1e12, [['b', 'c'], ['x', 'y', 'a'], []]],
  ])('%s', async (_, title, list, position, expected) => {
    const board = await boardWith(ada, lists);
    const answer = await ada.send('POST', `/api/cards/${board.cards[title]}/move`, {
      listId: board.lists[list],
      position,
    });
    expect(answer).toMatchObject({
      status: 200,
      body: { id: board.cards[title], listId: board.lists[list], position: expected[list]!.indexOf(title) },
    });
    expect(await titlesOn(ada, board.id)).toEqual(expected);
  });

  it.each([
    ['a negative position', { position: -1 }],
    ['a position that is not a whole number', { position: 0.5 }],
    ['a position that is text', { position: '0' }],
    ['no position', { position: undefined }],
    ['no list', { listId: undefined }],
    ['a list that does not exist', { listId: 999999999 }],
    ['a list id that no list can have', { listId: 1e12 }],
  ])('refuses %s', async (_, change) => {
    const board = await boardWith(ada, lists);
    const body = { listId: board.lists[1], position: 0, ...change };
    const answer = await ada.send('POST', `/api/cards/${board.cards.a}/move`, body);
    expect(answer).toMatchObject({ status: 400, body: { error: expect.any(String) } });
    expect(await titlesOn(ada, board.id)).toEqual([['a', 'b', 'c'], ['x', 'y'], []]);
  });

  it.each([
    // The largest id there can be is looked up; the next number is refused by its form.
    [2147483647, /not on this board/],
    [2147483648, /listId/],
  ])('refuses the list id %i', async (listId, message) => {
    const board = await boardWith(ada, lists);
    const answer = await ada.send('POST', `/api/cards/${board.cards.a}/move`, { listId, position: 0 });
    expect(answer).toMatchObject({ status: 400, body: { error: expect.stringMatching(message) } });
  });

  it("refuses a list of another board, also one of the same user's", async () => {
    const board = await boardWith(ada, lists);
    const other = await boardWith(ada, { Other: [] });
    const answer = await ada.send('POST', `/api/cards/${board.cards.a}/move`, { listId: other.lists[0], position: 0 });
    expect(answer.status).toBe(400);
    expect(await titlesOn(ada, board.id)).toEqual([['a', 'b', 'c'], ['x', 'y'], []]);
    expect(await titlesOn(ada, other.id)).toEqual([[]]);
  });

  it('answers 404 for a card that does not exist', async () => {
    const board = await boardWith(ada, lists);
    const answer = await ada.send('POST', '/api/cards/999999999/move', { listId: board.lists[0], position: 0 });
    expect(answer.status).toBe(404);
  });

  it('leaves no gaps or duplicates when many moves happen at once', async () => {
    const titles = Array.from({ length: 12 }, (_, i) => `c${i}`);
    const board = await boardWith(ada, { one: titles.slice(0, 6), two: titles.slice(6), three: [] });
    for (let round = 0; round < 3; round++) {
      const answers = await Promise.all(
        titles.map((title, i) =>
          ada.send('POST', `/api/cards/${board.cards[title]}/move`, {
            listId: board.lists[(i + round) % 3],
            position: (i * 5 + round) % 4,
          }),
        ),
      );
      expect(answers.map((answer) => answer.status)).toEqual(Array(12).fill(200));
      // titlesOn checks the positions of every list.
      expect((await titlesOn(ada, board.id)).flat().sort()).toEqual([...titles].sort());
    }
  });
});
