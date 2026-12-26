import { describe, expect, it } from 'vitest';
import type { FullBoard } from '../src/shared/api.js';
import { password, register, useServer } from './harness.js';

const server = useServer();

/** A new board with one list, "To do", that has these cards. */
async function boardWithCards(...titles: string[]) {
  const ada = await server.signedUp('Ada');
  const board = (await ada.request('POST', '/api/boards', { name: 'Launch' })).body;
  const list = (await ada.request('POST', `/api/boards/${board.id}/lists`, { name: 'To do' })).body;
  const cards = [];
  for (const title of titles) {
    cards.push((await ada.request('POST', `/api/lists/${list.id}/cards`, { title })).body);
  }
  /** The cards of the list, after a new load of the board. */
  const load = async () => ((await ada.request('GET', `/api/boards/${board.id}`)).body as FullBoard).lists[0]!.cards;
  return { ada, board, list, cards, card: cards[0]!, load };
}

describe('card details', () => {
  it('are an empty description and no due date on a new card', async () => {
    const { card, load } = await boardWithCards('Write');

    expect(card).toMatchObject({ description: '', dueDate: null });
    expect(await load()).toEqual([card]);
  });
});

describe('a change of a card', () => {
  it('sets the title, the description and the due date, and they stay after a new load', async () => {
    const { ada, card, load } = await boardWithCards('Write');
    const fields = { title: 'Write the text', description: 'Two pages.\n\n  Short.\n', dueDate: '2027-03-01' };

    const response = await ada.request('PATCH', `/api/cards/${card.id}`, fields);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ ...card, ...fields });
    expect(await load()).toEqual([response.body]);
  });

  it.each([
    ['title', 'Send'],
    ['description', 'Two pages.'],
    ['dueDate', '2027-04-30'],
  ])('changes only the %s when the body has only that field', async (field, value) => {
    const { ada, card } = await boardWithCards('Write');
    const before = (
      await ada.request('PATCH', `/api/cards/${card.id}`, { description: 'Old', dueDate: '2027-03-01' })
    ).body;

    const response = await ada.request('PATCH', `/api/cards/${card.id}`, { [field]: value });

    expect(response.body).toEqual({ ...before, [field]: value });
  });

  it('can remove the due date and the description', async () => {
    const { ada, card, load } = await boardWithCards('Write');
    await ada.request('PATCH', `/api/cards/${card.id}`, { description: 'Old', dueDate: '2027-03-01' });

    await ada.request('PATCH', `/api/cards/${card.id}`, { description: '', dueDate: null });

    expect(await load()).toEqual([card]);
  });

  it('changes nothing when the body has no field', async () => {
    const { ada, card } = await boardWithCards('Write');

    const response = await ada.request('PATCH', `/api/cards/${card.id}`, {});

    expect(response.status).toBe(200);
    expect(response.body).toEqual(card);
  });
});

describe('the limits of a card change', () => {
  // Each emoji is one character, two UTF-16 units and four bytes.
  const characters = (count: number) => '\u{1F600}'.repeat(count);

  it.each([
    ['title of 200 characters', { title: characters(200) }, 200],
    ['title of 201 characters', { title: characters(201) }, 400],
    ['title of 1 character', { title: 'a' }, 200],
    ['title of no characters', { title: '' }, 400],
    ['title of spaces', { title: '  ' }, 400],
    ['title that is null', { title: null }, 400],
    ['title that is a number', { title: 1 }, 400],
    ['description of no characters', { description: '' }, 200],
    ['description of 10,000 characters', { description: characters(10_000) }, 200],
    ['description of 10,001 characters', { description: characters(10_001) }, 400],
    ['description that is null', { description: null }, 400],
    ['title with a NUL character', { title: 'a\0b' }, 400],
    ['description with a NUL character', { description: 'a\0b' }, 400],
    ['first date, 0001-01-01', { dueDate: '0001-01-01' }, 200],
    ['date before the first date', { dueDate: '0000-12-31' }, 400],
    ['last date, 9999-12-31', { dueDate: '9999-12-31' }, 200],
    ['date after the last date', { dueDate: '10000-01-01' }, 400],
    ['31 January', { dueDate: '2027-01-31' }, 200],
    ['32 January', { dueDate: '2027-01-32' }, 400],
    ['day 0', { dueDate: '2027-01-00' }, 400],
    ['month 0', { dueDate: '2027-00-01' }, 400],
    ['month 13', { dueDate: '2027-13-01' }, 400],
    ['30 April', { dueDate: '2027-04-30' }, 200],
    ['31 April', { dueDate: '2027-04-31' }, 400],
    ['28 February', { dueDate: '2027-02-28' }, 200],
    ['29 February of a common year', { dueDate: '2027-02-29' }, 400],
    ['29 February of a leap year', { dueDate: '2028-02-29' }, 200],
    ['29 February 1900', { dueDate: '1900-02-29' }, 400],
    ['29 February 2000', { dueDate: '2000-02-29' }, 200],
    ['date without leading zeros', { dueDate: '2027-3-1' }, 400],
    ['date with a time', { dueDate: '2027-03-01T00:00:00Z' }, 400],
    ['date with a line end', { dueDate: '2027-03-01\n' }, 400],
    ['date in words', { dueDate: 'tomorrow' }, 400],
    ['date that is empty text', { dueDate: '' }, 400],
    ['date that is a number', { dueDate: 20270301 }, 400],
  ])('answer a %s', async (_label, body, status) => {
    const { ada, card, load } = await boardWithCards('Write');

    const response = await ada.request('PATCH', `/api/cards/${card.id}`, body);

    expect(response.status).toBe(status);
    expect(await load()).toEqual([status === 200 ? { ...card, ...body } : card]);
  });

  it('changes no field when one field is wrong', async () => {
    const { ada, card, load } = await boardWithCards('Write');

    await ada.request('PATCH', `/api/cards/${card.id}`, { title: 'Send', dueDate: '2027-02-30' });

    expect(await load()).toEqual([card]);
  });

  it('removes the spaces around a title, and keeps those of a description', async () => {
    const { ada, card } = await boardWithCards('Write');

    const response = await ada.request('PATCH', `/api/cards/${card.id}`, { title: ' Send ', description: ' two ' });

    expect(response.body).toMatchObject({ title: 'Send', description: ' two ' });
  });

  it('have room in the body for the longest description in its longest JSON form', async () => {
    const email = await register(server.app, 'longest@example.com');
    const login = await server.app.inject({ method: 'POST', url: '/api/login', payload: { email, password } });
    const cookie = `${login.cookies[0]!.name}=${login.cookies[0]!.value}`;
    const post = async (url: string, payload: object) =>
      (await server.app.inject({ method: 'POST', url, payload, headers: { cookie } })).json();
    const board = await post('/api/boards', { name: 'Launch' });
    const list = await post(`/api/boards/${board.id}/lists`, { name: 'To do' });
    const written = await post(`/api/lists/${list.id}/cards`, { title: 'Write' });

    // Twelve bytes for each character.
    const response = await server.app.inject({
      method: 'PATCH',
      url: `/api/cards/${written.id}`,
      headers: { cookie, 'content-type': 'application/json' },
      payload: `{"description":"${'\\ud83d\\ude00'.repeat(10_000)}"}`,
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().description).toBe(characters(10_000));
  });
});

describe('a new card with details', () => {
  const characters = (count: number) => '\u{1F600}'.repeat(count);

  it('has the title, the description and the due date from the request', async () => {
    const { ada, list, load } = await boardWithCards();
    const fields = { title: 'Write', description: ' Two pages. ', dueDate: '2027-03-01' };

    const response = await ada.request('POST', `/api/lists/${list.id}/cards`, fields);

    expect(response.status).toBe(201);
    expect(response.body).toMatchObject(fields);
    expect(await load()).toEqual([response.body]);
  });

  it.each([
    ['description of no characters', { description: '' }, 201],
    ['description of 10,000 characters', { description: characters(10_000) }, 201],
    ['description of 10,001 characters', { description: characters(10_001) }, 400],
    ['description that is null', { description: null }, 400],
    ['description with a NUL character', { description: 'a\0b' }, 400],
    ['due date that is null', { dueDate: null }, 201],
    ['first date, 0001-01-01', { dueDate: '0001-01-01' }, 201],
    ['date before the first date', { dueDate: '0000-12-31' }, 400],
    ['last date, 9999-12-31', { dueDate: '9999-12-31' }, 201],
    ['date after the last date', { dueDate: '10000-01-01' }, 400],
    ['29 February of a leap year', { dueDate: '2028-02-29' }, 201],
    ['29 February of a common year', { dueDate: '2027-02-29' }, 400],
    ['date that is empty text', { dueDate: '' }, 400],
    ['date that is a number', { dueDate: 20270301 }, 400],
  ])('is answered for a %s', async (_label, fields, status) => {
    const { ada, list, load } = await boardWithCards();

    const response = await ada.request('POST', `/api/lists/${list.id}/cards`, { title: 'Write', ...fields });

    expect(response.status).toBe(status);
    expect(await load()).toEqual(status === 201 ? [expect.objectContaining(fields)] : []);
  });
});

describe('access to a card', () => {
  it('gives 404 to a person who is not a member, and 401 without a session, and changes nothing', async () => {
    const { card, load } = await boardWithCards('Write');
    const mallory = await server.signedUp('Mallory');
    const body = { title: 'Mine' };

    const stranger = await mallory.request('PATCH', `/api/cards/${card.id}`, body);
    const nobody = await server.client().request('PATCH', `/api/cards/${card.id}`, body);

    expect(stranger.status).toBe(404);
    expect(stranger.body).toEqual({ error: 'card not found' });
    expect(nobody.status).toBe(401);
    expect(await load()).toEqual([card]);
  });

  it.each(['999999999', '2147483648', 'abc'])('gives 404 for the id %s', async (id) => {
    const { ada } = await boardWithCards();

    expect((await ada.request('PATCH', `/api/cards/${id}`, { title: 'x' })).status).toBe(404);
  });
});

describe('a change at the same time as moves', () => {
  it('succeeds, as each move does', async () => {
    const { ada, list, cards, load } = await boardWithCards('A', 'B', 'C', 'D');

    const responses = await Promise.all(
      cards.flatMap((card) => [
        ada.request('POST', `/api/cards/${card.id}/move`, { listId: list.id, position: 0 }),
        ada.request('PATCH', `/api/cards/${card.id}`, { title: `${card.title}2` }),
      ]),
    );

    expect(responses.map((r) => r.status)).toEqual(Array(8).fill(200));
    expect((await load()).map((card) => card.title).sort()).toEqual(['A2', 'B2', 'C2', 'D2']);
  });
});

describe('a deletion of a card', () => {
  it.each([
    ['first', 0, ['B', 'C']],
    ['middle', 1, ['A', 'C']],
    ['last', 2, ['A', 'B']],
  ])('removes the %s card and leaves no gap', async (_label, index, expected) => {
    const { ada, cards, load } = await boardWithCards('A', 'B', 'C');

    const response = await ada.request('DELETE', `/api/cards/${cards[index]!.id}`);

    expect(response.status).toBe(204);
    expect(response.body).toBeUndefined();
    expect((await load()).map(({ title, position }) => [title, position])).toEqual(
      expected.map((title, position) => [title, position]),
    );
  });

  it('leaves the cards of a different list as they are', async () => {
    const { ada, board, cards } = await boardWithCards('A', 'B');
    const doing = (await ada.request('POST', `/api/boards/${board.id}/lists`, { name: 'Doing' })).body;
    for (const title of ['X', 'Y']) await ada.request('POST', `/api/lists/${doing.id}/cards`, { title });
    const other = async () => (await ada.request('GET', `/api/boards/${board.id}`)).body.lists[1];
    const before = await other();

    await ada.request('DELETE', `/api/cards/${cards[0].id}`);

    expect(await other()).toEqual(before);
  });

  it('gives 404 for a change, a move or a second deletion after it', async () => {
    const { ada, list, card } = await boardWithCards('Write');
    await ada.request('DELETE', `/api/cards/${card.id}`);

    const responses = [
      await ada.request('PATCH', `/api/cards/${card.id}`, { title: 'x' }),
      await ada.request('POST', `/api/cards/${card.id}/move`, { listId: list.id, position: 0 }),
      await ada.request('DELETE', `/api/cards/${card.id}`),
    ];

    expect(responses.map((r) => r.status)).toEqual([404, 404, 404]);
  });

  it('keeps the positions without gaps when deletions and moves arrive at the same time', async () => {
    const { ada, list, cards, load } = await boardWithCards('A', 'B', 'C', 'D', 'E');

    const responses = await Promise.all([
      ada.request('DELETE', `/api/cards/${cards[0].id}`),
      ada.request('POST', `/api/cards/${cards[4].id}/move`, { listId: list.id, position: 0 }),
      ada.request('DELETE', `/api/cards/${cards[2].id}`),
      ada.request('POST', `/api/cards/${cards[1].id}/move`, { listId: list.id, position: 2 }),
    ]);

    expect(responses.map((r) => r.status)).toEqual([204, 200, 204, 200]);
    expect((await load()).map((card) => card.position)).toEqual([0, 1, 2]);
  });

  it('gives 404 to a person who is not a member, and 401 without a session, and deletes nothing', async () => {
    const { card, load } = await boardWithCards('Write');
    const mallory = await server.signedUp('Mallory');

    const stranger = await mallory.request('DELETE', `/api/cards/${card.id}`);
    const nobody = await server.client().request('DELETE', `/api/cards/${card.id}`);

    expect(stranger.status).toBe(404);
    expect(stranger.body).toEqual({ error: 'card not found' });
    expect(nobody.status).toBe(401);
    expect(await load()).toEqual([card]);
  });
});
