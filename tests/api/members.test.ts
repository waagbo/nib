import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { query, testDatabaseUrl } from '../database.js';
import { boardWith, newEmail, signedUp, startApp, titlesOn, visitor, type Visitor } from './helpers.js';

let app: Awaited<ReturnType<typeof startApp>>;
beforeAll(async () => {
  app = await startApp();
});
afterAll(() => app.close());

type SignedUp = Awaited<ReturnType<typeof signedUp>>;

const userOf = ({ id, name, email }: SignedUp) => ({ id, name, email });
const addMember = (by: Visitor, boardId: number, email: string) =>
  by.send('POST', `/api/boards/${boardId}/members`, { email });
const boardIdsOf = async (user: Visitor) =>
  (await user.send('GET', '/api/boards')).body.map((board: { id: number }) => board.id);
const membersOf = async (member: Visitor, boardId: number) =>
  (await member.send('GET', `/api/boards/${boardId}`)).body.members;

describe('adding a member', () => {
  it('shows the board to that user at once, and both work on it', async () => {
    const ada = await signedUp(app.url);
    const grace = await signedUp(app.url, 'Grace');
    const board = await boardWith(ada, { 'To do': ['a'], Done: [] });

    expect(await addMember(ada, board.id, grace.email)).toMatchObject({ status: 201, body: userOf(grace) });
    expect(await boardIdsOf(grace)).toEqual([board.id]);
    expect(await membersOf(grace, board.id)).toEqual([userOf(ada), userOf(grace)]);

    expect((await grace.send('POST', `/api/lists/${board.lists[0]}/cards`, { title: 'b' })).status).toBe(201);
    const move = { listId: board.lists[1], position: 0 };
    expect((await grace.send('POST', `/api/cards/${board.cards.a}/move`, move)).status).toBe(200);
    expect((await grace.send('POST', `/api/boards/${board.id}/lists`, { name: 'Doing' })).status).toBe(201);
    expect(await titlesOn(ada, board.id)).toEqual([['b'], ['a'], []]);
  });
});

describe('adding a member that cannot be added', () => {
  it('gets 404 for an email that nobody signed up with', async () => {
    const ada = await signedUp(app.url);
    const board = await boardWith(ada);
    const answer = await addMember(ada, board.id, newEmail());
    expect(answer).toMatchObject({ status: 404, body: { error: 'Nobody has signed up with that email' } });
    expect(await membersOf(ada, board.id)).toEqual([userOf(ada)]);
  });

  it('gets 409 for a member, the owner included, in any letter case', async () => {
    const ada = await signedUp(app.url);
    const grace = await signedUp(app.url, 'Grace');
    const board = await boardWith(ada);
    expect((await addMember(ada, board.id, ` ${grace.email.toUpperCase()} `)).status).toBe(201);
    for (const email of [grace.email, grace.email.toUpperCase(), ada.email]) {
      expect(await addMember(ada, board.id, email)).toMatchObject({ status: 409, body: { error: expect.any(String) } });
    }
    expect(await membersOf(ada, board.id)).toEqual([userOf(ada), userOf(grace)]);
  });

  it('adds a user once when asked twice at the same time', async () => {
    const ada = await signedUp(app.url);
    const grace = await signedUp(app.url, 'Grace');
    const board = await boardWith(ada);
    const answers = await Promise.all([1, 2, 3].map(() => addMember(ada, board.id, grace.email)));
    expect(answers.map((answer) => answer.status).sort()).toEqual([201, 409, 409]);
  });

  it('takes an email of 254 characters, and no more', async () => {
    const ada = await signedUp(app.url);
    const board = await boardWith(ada);
    const email = `${newEmail()}${'x'.repeat(254)}`.slice(0, 254);
    const long = { name: 'Long', email, password: 'correct horse' };
    expect((await visitor(app.url).send('POST', '/api/signup', long)).status).toBe(201);
    expect((await addMember(ada, board.id, email)).status).toBe(201);
    expect((await addMember(ada, board.id, `${email}x`)).status).toBe(400);
  });

  it.each([{}, { email: ' ' }, { email: 'grace' }, { email: 5 }])('refuses the body %j', async (body) => {
    const ada = await signedUp(app.url);
    const board = await boardWith(ada);
    expect((await ada.send('POST', `/api/boards/${board.id}/members`, body)).status).toBe(400);
  });

  it('gets 403 from a member who is not the owner, and 404 from anyone else', async () => {
    const ada = await signedUp(app.url);
    const grace = await signedUp(app.url, 'Grace');
    const eve = await signedUp(app.url, 'Eve');
    const board = await boardWith(ada);
    await addMember(ada, board.id, grace.email);
    // A member learns nothing about who has signed up: every email gets the same answer.
    for (const email of [eve.email, ada.email, newEmail()]) {
      expect(await addMember(grace, board.id, email)).toMatchObject({ status: 403, body: { error: expect.any(String) } });
    }
    expect((await addMember(eve, board.id, eve.email)).status).toBe(404);
    expect(await membersOf(ada, board.id)).toEqual([userOf(ada), userOf(grace)]);
  });
});

/** A board of Ada with Grace and Linus as members. */
async function sharedBoard(lists: Record<string, string[]> = {}) {
  const ada = await signedUp(app.url);
  const grace = await signedUp(app.url, 'Grace');
  const linus = await signedUp(app.url, 'Linus');
  const board = await boardWith(ada, lists);
  for (const each of [grace, linus]) expect((await addMember(ada, board.id, each.email)).status).toBe(201);
  return { ada, grace, linus, board };
}

const remove = (by: Visitor, boardId: number, user: { id: number }) =>
  by.send('DELETE', `/api/boards/${boardId}/members/${user.id}`);

describe('ending a membership', () => {
  it('lets the owner remove a member, who then gets 404 for everything on the board', async () => {
    const { ada, grace, linus, board } = await sharedBoard({ 'To do': ['a'] });

    expect(await remove(ada, board.id, grace)).toMatchObject({ status: 204, body: undefined });

    expect(await boardIdsOf(grace)).toEqual([]);
    const attempts = [
      await grace.send('GET', `/api/boards/${board.id}`),
      await grace.send('POST', `/api/boards/${board.id}/lists`, { name: 'x' }),
      await grace.send('POST', `/api/lists/${board.lists[0]}/cards`, { title: 'x' }),
      await grace.send('POST', `/api/cards/${board.cards.a}/move`, { listId: board.lists[0], position: 0 }),
      await addMember(grace, board.id, grace.email),
      await remove(grace, board.id, linus),
    ];
    expect(attempts.map((answer) => answer.status)).toEqual([404, 404, 404, 404, 404, 404]);
    expect(await membersOf(ada, board.id)).toEqual([userOf(ada), userOf(linus)]);
  });

  it('lets a member leave', async () => {
    const { ada, grace, linus, board } = await sharedBoard();
    expect((await remove(grace, board.id, grace)).status).toBe(204);
    expect(await boardIdsOf(grace)).toEqual([]);
    expect((await grace.send('GET', `/api/boards/${board.id}`)).status).toBe(404);
    expect(await membersOf(ada, board.id)).toEqual([userOf(ada), userOf(linus)]);
  });

  it('refuses a member who removes someone else with 403', async () => {
    const { ada, grace, linus, board } = await sharedBoard();
    const eve = await signedUp(app.url, 'Eve');
    for (const target of [linus, ada, eve]) {
      expect(await remove(grace, board.id, target)).toMatchObject({ status: 403, body: { error: expect.any(String) } });
    }
    expect((await remove(eve, board.id, grace)).status).toBe(404);
    expect(await membersOf(ada, board.id)).toEqual([userOf(ada), userOf(grace), userOf(linus)]);
  });

  it('never removes the owner', async () => {
    const { ada, grace, linus, board } = await sharedBoard();
    expect(await remove(ada, board.id, ada)).toMatchObject({ status: 403, body: { error: 'The owner cannot leave the board' } });
    expect(await boardIdsOf(ada)).toContain(board.id);
    expect(await membersOf(ada, board.id)).toEqual([userOf(ada), userOf(grace), userOf(linus)]);
  });

  it('gets 404 when the user to remove is not a member', async () => {
    const { ada, grace, board } = await sharedBoard();
    await remove(ada, board.id, grace);
    expect((await remove(ada, board.id, grace)).status).toBe(404);
    for (const id of ['999999999', '2147483647', '2147483648', 'abc']) {
      expect((await ada.send('DELETE', `/api/boards/${board.id}/members/${id}`)).status).toBe(404);
    }
  });

  it('can be undone by adding the user again', async () => {
    const { ada, grace, board } = await sharedBoard();
    await remove(ada, board.id, grace);
    expect((await addMember(ada, board.id, grace.email)).status).toBe(201);
    expect(await boardIdsOf(grace)).toEqual([board.id]);
  });
});

describe('a removal while the removed member is making a change', () => {
  it('stops a change that was waiting for its turn on the board', async () => {
    const { ada, grace, board } = await sharedBoard({ 'To do': [] });
    // Holds the board, as a change in progress does, so that the removal and the card queue up behind it.
    const holder = new pg.Client({ connectionString: testDatabaseUrl });
    await holder.connect();
    const waiting = (count: number) =>
      vi.waitFor(async () => {
        const rows = await query(
          testDatabaseUrl,
          `SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'
           AND query LIKE '%FOR UPDATE%'`,
        );
        expect(rows).toHaveLength(count);
      });
    try {
      await holder.query('BEGIN');
      await holder.query('SELECT 1 FROM boards WHERE id = $1 FOR UPDATE', [board.id]);
      const removal = remove(ada, board.id, grace);
      await waiting(1);
      const card = grace.send('POST', `/api/lists/${board.lists[0]}/cards`, { title: 'late' });
      await waiting(2);
      await holder.query('COMMIT');
      expect((await removal).status).toBe(204);
      expect((await card).status).toBe(404);
    } finally {
      await holder.end();
    }
    expect(await titlesOn(ada, board.id)).toEqual([[]]);
  });
});
