import { describe, expect, it } from 'vitest';
import { useServer } from './harness.js';

const server = useServer();

const signUp = (fields: { name?: string; email?: string; password?: string }) =>
  server.client().request('POST', '/api/signup', {
    name: 'Ada',
    email: `${Math.random().toString(36).slice(2)}@example.com`,
    password: 'correct horse',
    ...fields,
  });

async function boardWithCard() {
  const ada = await server.signedUp();
  const board = (await ada.request('POST', '/api/boards', { name: 'Launch' })).body;
  const list = (await ada.request('POST', `/api/boards/${board.id}/lists`, { name: 'To do' })).body;
  const card = (await ada.request('POST', `/api/lists/${list.id}/cards`, { title: 'Write' })).body;
  return { ada, board, list, card };
}

describe('length limits', () => {
  /** An email address with this number of characters. */
  const email = (length: number) => `${'a'.repeat(length - '@example.com'.length)}@example.com`;

  it.each([
    ['a user name of 100 characters', { name: 'n'.repeat(100) }, 201],
    ['a user name of 101 characters', { name: 'n'.repeat(101) }, 400],
    ['an email of 254 characters', { email: email(254) }, 201],
    ['an email of 255 characters', { email: email(255) }, 400],
    // Each of these characters is two UTF-16 units.
    ['a password of 7 characters in 14 units', { password: '\u{1F600}'.repeat(7) }, 400],
    ['a password of 8 characters in 16 units', { password: '\u{1F600}'.repeat(8) }, 201],
    ['a password of 128 characters in 256 units', { password: '\u{1F600}'.repeat(128) }, 201],
    ['a password of 129 characters in 258 units', { password: '\u{1F600}'.repeat(129) }, 400],
  ])('answers %s at sign-up', async (_label, fields, status) => {
    expect((await signUp(fields)).status).toBe(status);
  });

  it.each([
    [100, 201],
    [101, 400],
  ])('answers a board name and a list name of %i characters with %i', async (length, status) => {
    const { ada, board } = await boardWithCard();
    const name = 'n'.repeat(length);

    expect((await ada.request('POST', '/api/boards', { name })).status).toBe(status);
    expect((await ada.request('POST', `/api/boards/${board.id}/lists`, { name })).status).toBe(status);
  });

  it.each([
    [100, 200],
    [101, 400],
  ])('answers a new board name and a new list name of %i characters with %i', async (length, status) => {
    const { ada, board, list } = await boardWithCard();
    const name = 'n'.repeat(length);

    expect((await ada.request('PATCH', `/api/boards/${board.id}`, { name })).status).toBe(status);
    expect((await ada.request('PATCH', `/api/lists/${list.id}`, { name })).status).toBe(status);
  });

  it.each([
    [200, 201],
    [201, 400],
  ])('answers a card title of %i characters with %i', async (length, status) => {
    const { ada, list } = await boardWithCard();

    const response = await ada.request('POST', `/api/lists/${list.id}/cards`, { title: 't'.repeat(length) });

    expect(response.status).toBe(status);
  });
});

describe('the NUL character', () => {
  it('is refused in each text', async () => {
    const { ada, board, list } = await boardWithCard();
    const text = 'a\0b';

    const responses = [
      await signUp({ name: text }),
      await signUp({ email: 'a\0b@example.com' }),
      await ada.request('POST', '/api/boards', { name: text }),
      await ada.request('POST', `/api/boards/${board.id}/lists`, { name: text }),
      await ada.request('POST', `/api/lists/${list.id}/cards`, { title: text }),
      await ada.request('PATCH', `/api/boards/${board.id}`, { name: text }),
      await ada.request('PATCH', `/api/lists/${list.id}`, { name: text }),
    ];

    expect(responses.map((r) => r.status)).toEqual([400, 400, 400, 400, 400, 400, 400]);
  });
});

describe('the largest id', () => {
  const largest = 2147483647;

  it('works in a path and as a listId, and the next number gets 404', async () => {
    const { ada, board, card } = await boardWithCard();
    // The server never gets this far in a test, so put the rows in directly.
    await server.db.query(
      `INSERT INTO boards (id, name, owner_id) OVERRIDING SYSTEM VALUE VALUES (${largest}, 'Last', ${ada.user.id})`,
    );
    await server.db.query(`INSERT INTO board_members (board_id, user_id) VALUES (${largest}, ${ada.user.id})`);
    await server.db.query(
      `INSERT INTO lists (id, board_id, name, position) OVERRIDING SYSTEM VALUE
       VALUES (${largest}, ${board.id}, 'Last', 1)`,
    );
    const move = (listId: number) => ada.request('POST', `/api/cards/${card.id}/move`, { listId, position: 0 });

    expect((await ada.request('GET', `/api/boards/${largest}`)).status).toBe(200);
    expect((await ada.request('GET', `/api/boards/${largest + 1}`)).status).toBe(404);
    expect((await move(largest)).status).toBe(200);
    const refused = await move(largest + 1);
    expect(refused.status).toBe(404);
    expect(refused.body).toEqual({ error: 'list not found' });
  });
});
