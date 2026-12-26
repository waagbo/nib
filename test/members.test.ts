import { describe, expect, it } from 'vitest';
import type { FullBoard } from '../src/shared/api.js';
import { useServer } from './harness.js';

const server = useServer();

/** A board of Ada, who is its owner. */
async function newBoard() {
  const ada = await server.signedUp('Ada');
  const board = (await ada.request('POST', '/api/boards', { name: 'Launch' })).body;
  const members = `/api/boards/${board.id}/members`;
  const invite = (email: string) => ada.request('POST', members, { email });
  return { ada, board, members, invite };
}

/** A board with an owner, Ada, and a member, Grace. */
async function sharedBoard() {
  const shared = await newBoard();
  const grace = await server.signedUp('Grace');
  await shared.invite(grace.user.email);
  const list = (await shared.ada.request('POST', `/api/boards/${shared.board.id}/lists`, { name: 'To do' })).body;
  /** A new card on the board. Ada adds it. */
  const addCard = async (title: string, assigneeId: number | null = null) =>
    (await shared.ada.request('POST', `/api/lists/${list.id}/cards`, { title, assigneeId })).body;
  /** The cards of the board, after a new load. */
  const cards = async () =>
    ((await shared.ada.request('GET', `/api/boards/${shared.board.id}`)).body as FullBoard).lists.flatMap(
      (l) => l.cards,
    );
  return { ...shared, grace, list, addCard, cards };
}

describe('an invitation', () => {
  it('makes the user a member, who then sees the board and its members', async () => {
    const { ada, board, invite } = await newBoard();
    const grace = await server.signedUp('Grace');

    const response = await invite(grace.user.email);

    expect(response.status).toBe(201);
    expect(response.body).toEqual(grace.user);
    expect((await grace.request('GET', '/api/boards')).body).toEqual([board]);
    expect((await grace.request('GET', `/api/boards/${board.id}`)).body.members).toEqual([ada.user, grace.user]);
  });

  it('uses the email address without regard to case and outer spaces', async () => {
    const { invite } = await newBoard();
    const grace = await server.signedUp('Grace');

    const response = await invite(` ${grace.user.email.toUpperCase()} `);

    expect(response.status).toBe(201);
    expect(response.body).toEqual(grace.user);
  });

  it('gives 404 for an email address that no user has', async () => {
    const { invite } = await newBoard();

    const response = await invite('nobody@example.com');

    expect(response.status).toBe(404);
    expect(response.body).toEqual({ error: 'no user with that email' });
  });

  it('fails for a member, also for the owner', async () => {
    const { ada, grace, board, invite } = await sharedBoard();

    for (const email of [grace.user.email.toUpperCase(), ada.user.email]) {
      const response = await invite(email);
      expect(response.status).toBe(409);
      expect(response.body).toEqual({ error: 'that user is already a member' });
    }
    expect((await ada.request('GET', `/api/boards/${board.id}`)).body.members).toEqual([ada.user, grace.user]);
  });

  it('succeeds one time when the same one arrives at the same time', async () => {
    const { invite } = await newBoard();
    const grace = await server.signedUp('Grace');

    const responses = await Promise.all([invite(grace.user.email), invite(grace.user.email)]);

    expect(responses.map((r) => r.status).sort()).toEqual([201, 409]);
  });

  it.each([
    ['no email', {}],
    ['an empty email', { email: ' ' }],
    ['an email that is too long', { email: `${'a'.repeat(250)}@b.cd` }],
    ['an email that is not text', { email: 1 }],
  ])('refuses %s', async (_label, body) => {
    const { ada, members } = await newBoard();

    expect((await ada.request('POST', members, body)).status).toBe(400);
  });
});

describe('the assigned member of a card', () => {
  it('is nobody on a new card', async () => {
    const { addCard } = await sharedBoard();

    expect((await addCard('Write')).assigneeId).toBeNull();
  });

  it('can be a member when a member adds the card', async () => {
    const { grace, list, cards } = await sharedBoard();

    const response = await grace.request('POST', `/api/lists/${list.id}/cards`, {
      title: 'Write',
      assigneeId: grace.user.id,
    });

    expect(response.status).toBe(201);
    expect(response.body.assigneeId).toBe(grace.user.id);
    expect(await cards()).toEqual([response.body]);
  });

  it('can be set, changed and removed, and other changes keep it', async () => {
    const { ada, grace, addCard, cards } = await sharedBoard();
    const card = await addCard('Write');
    const change = async (body: object) => (await grace.request('PATCH', `/api/cards/${card.id}`, body)).body;

    expect((await change({ assigneeId: ada.user.id })).assigneeId).toBe(ada.user.id);
    expect((await change({ assigneeId: grace.user.id })).assigneeId).toBe(grace.user.id);
    expect((await change({ title: 'Send' })).assigneeId).toBe(grace.user.id);
    expect((await change({ assigneeId: null })).assigneeId).toBeNull();
    expect(await cards()).toEqual([{ ...card, title: 'Send' }]);
  });

  it('stays when the card moves', async () => {
    const { ada, board, grace, addCard } = await sharedBoard();
    const card = await addCard('Write', grace.user.id);
    const done = (await ada.request('POST', `/api/boards/${board.id}/lists`, { name: 'Done' })).body;

    const response = await ada.request('POST', `/api/cards/${card.id}/move`, { listId: done.id, position: 0 });

    expect(response.body.assigneeId).toBe(grace.user.id);
  });

  it.each([
    ['a user who is not a member', 'stranger', 400],
    ['an id that no user has', 999999999, 400],
    ['an id that is too large', 2147483648, 400],
    ['a negative id', -1, 400],
    ['an id that is not a whole number', 1.5, 400],
    ['an id that is text', '1', 400],
  ])('cannot be %s', async (_label, value, status) => {
    const { ada, list, addCard, cards } = await sharedBoard();
    const card = await addCard('Write');
    const assigneeId = value === 'stranger' ? (await server.signedUp('Mallory')).user.id : value;

    const created = await ada.request('POST', `/api/lists/${list.id}/cards`, { title: 'Send', assigneeId });
    const changed = await ada.request('PATCH', `/api/cards/${card.id}`, { title: 'Send', assigneeId });

    expect([created.status, changed.status]).toEqual([status, status]);
    expect(await cards()).toEqual([card]);
  });

  it('gets a clear error for a user who is not a member', async () => {
    const { ada, addCard } = await sharedBoard();
    const card = await addCard('Write');
    const mallory = await server.signedUp('Mallory');

    const response = await ada.request('PATCH', `/api/cards/${card.id}`, { assigneeId: mallory.user.id });

    expect(response.body).toEqual({ error: 'the assigned member must be a member of the board' });
  });
});

describe.each(['the owner removes a member', 'a member leaves'])('when %s', (way) => {
  const end = ({ ada, grace, members }: Awaited<ReturnType<typeof sharedBoard>>) =>
    (way === 'a member leaves' ? grace : ada).request('DELETE', `${members}/${grace.user.id}`);

  it('the user is not a member, and gets 404 for the board and everything on it', async () => {
    const shared = await sharedBoard();
    const { ada, board, grace, list, members, addCard } = shared;
    const card = await addCard('Write');

    const response = await end(shared);

    expect(response.status).toBe(204);
    expect((await ada.request('GET', `/api/boards/${board.id}`)).body.members).toEqual([ada.user]);
    expect((await grace.request('GET', '/api/boards')).body).toEqual([]);
    const after = [
      await grace.request('GET', `/api/boards/${board.id}`),
      await grace.request('POST', `/api/boards/${board.id}/lists`, { name: 'Mine' }),
      await grace.request('POST', `/api/lists/${list.id}/cards`, { title: 'Mine' }),
      await grace.request('PATCH', `/api/cards/${card.id}`, { title: 'Mine' }),
      await grace.request('POST', `/api/cards/${card.id}/move`, { listId: list.id, position: 0 }),
      await grace.request('DELETE', `/api/cards/${card.id}`),
      await grace.request('POST', members, { email: grace.user.email }),
      await grace.request('DELETE', `${members}/${grace.user.id}`),
    ];
    expect(after.map((r) => r.status)).toEqual(Array(8).fill(404));
  });

  it('their cards on that board have no assigned member, also after a new invitation', async () => {
    const shared = await sharedBoard();
    const { ada, grace, invite, addCard, cards } = shared;
    await addCard('Write', grace.user.id);
    await addCard('Send', ada.user.id);
    await addCard('Read', grace.user.id);
    const assigned = async () => (await cards()).map((card) => card.assigneeId);

    await end(shared);

    expect(await assigned()).toEqual([null, ada.user.id, null]);
    expect((await invite(grace.user.email)).status).toBe(201);
    expect(await assigned()).toEqual([null, ada.user.id, null]);
  });

  it('their cards on a different board keep them', async () => {
    const shared = await sharedBoard();
    const other = await sharedBoard();
    await other.invite(shared.grace.user.email);
    await other.addCard('Write', shared.grace.user.id);

    await end(shared);

    expect((await other.cards())[0]!.assigneeId).toBe(shared.grace.user.id);
  });
});

describe('the owner of a board', () => {
  it('cannot leave', async () => {
    const { ada, board, members, grace } = await sharedBoard();

    const response = await ada.request('DELETE', `${members}/${ada.user.id}`);

    expect(response.status).toBe(403);
    expect(response.body).toEqual({ error: 'the owner cannot leave the board' });
    expect((await ada.request('GET', `/api/boards/${board.id}`)).body.members).toEqual([ada.user, grace.user]);
  });

  it('cannot be removed by a member', async () => {
    const { ada, board, members, grace } = await sharedBoard();

    const response = await grace.request('DELETE', `${members}/${ada.user.id}`);

    expect(response.status).toBe(403);
    expect((await ada.request('GET', `/api/boards/${board.id}`)).body.members).toEqual([ada.user, grace.user]);
  });

  it.each(['stranger', '999999999', '2147483648', 'abc', '-1'])(
    'is the only one who learns that %s is not a member: a different member gets 403',
    async (value) => {
      const { ada, grace, board, members } = await sharedBoard();
      const id = value === 'stranger' ? (await server.signedUp('Mallory')).user.id : value;

      const response = await grace.request('DELETE', `${members}/${id}`);

      expect(response.status).toBe(403);
      expect((await ada.request('GET', `/api/boards/${board.id}`)).body.members).toEqual([ada.user, grace.user]);
    },
  );

  it.each(['999999999', '2147483648', 'abc', '-1'])('gets 404 for a removal of the member %s', async (id) => {
    const { ada, members } = await sharedBoard();

    const response = await ada.request('DELETE', `${members}/${id}`);

    expect(response.status).toBe(404);
    expect(response.body).toEqual({ error: 'member not found' });
  });

  it('gets 404 for a removal of a user who is not a member', async () => {
    const { ada, members } = await sharedBoard();
    const mallory = await server.signedUp('Mallory');

    expect((await ada.request('DELETE', `${members}/${mallory.user.id}`)).status).toBe(404);
  });
});

/**
 * Holds the lock of a board, then sends the requests one after the other. Each one
 * passes its first access check and waits for the lock. Then releases the lock, so
 * that they run in this order.
 */
async function queuedBehindLock<T>(boardId: number, ...requests: (() => Promise<T>)[]) {
  const holder = await server.db.connect();
  try {
    await holder.query('BEGIN');
    await holder.query('SELECT 1 FROM boards WHERE id = $1 FOR UPDATE', [boardId]);
    const { rows } = await holder.query<{ pid: number }>('SELECT pg_backend_pid() AS pid');
    const responses = [];
    for (const [i, request] of requests.entries()) {
      responses.push(request());
      await expect.poll(() => waitingFor(rows[0]!.pid), { timeout: 5000 }).toBe(i + 1);
    }
    await holder.query('COMMIT');
    return await Promise.all(responses);
  } finally {
    // Closes the connection, so that a failure cannot keep the lock.
    holder.release(true);
  }
}

/** The number of connections that wait for this one, directly or through each other. */
async function waitingFor(pid: number) {
  const { rows } = await server.db.query<{ count: number }>(
    `WITH RECURSIVE waiting (pid) AS (
       SELECT $1::int
       UNION
       SELECT a.pid FROM pg_stat_activity a JOIN waiting w ON w.pid = ANY (pg_blocking_pids(a.pid))
     )
     SELECT count(*)::int - 1 AS count FROM waiting`,
    [pid],
  );
  return rows[0]!.count;
}

describe('a removal at the same time as other requests', () => {
  it('comes before an assignment that waits, so the assignment fails', async () => {
    const { ada, grace, board, list, members, addCard, cards } = await sharedBoard();
    const card = await addCard('Write');

    const [removal, change, creation] = await queuedBehindLock(
      board.id,
      () => ada.request('DELETE', `${members}/${grace.user.id}`),
      () => ada.request('PATCH', `/api/cards/${card.id}`, { assigneeId: grace.user.id }),
      () => ada.request('POST', `/api/lists/${list.id}/cards`, { title: 'Send', assigneeId: grace.user.id }),
    );

    expect([removal!.status, change!.status, creation!.status]).toEqual([204, 400, 400]);
    expect(await cards()).toEqual([card]);
  });

  it('comes after an assignment that waits, and removes it', async () => {
    const { ada, grace, board, list, members, addCard, cards } = await sharedBoard();
    const card = await addCard('Write');

    const responses = await queuedBehindLock(
      board.id,
      () => ada.request('PATCH', `/api/cards/${card.id}`, { assigneeId: grace.user.id }),
      () => ada.request('POST', `/api/lists/${list.id}/cards`, { title: 'Send', assigneeId: grace.user.id }),
      () => ada.request('DELETE', `${members}/${grace.user.id}`),
    );

    expect(responses.map((r) => r.status)).toEqual([200, 201, 204]);
    expect((await cards()).map((c) => c.assigneeId)).toEqual([null, null]);
  });

  it('stops the requests of the removed member that wait, and they get 404', async () => {
    const { ada, grace, board, list, members, addCard, cards } = await sharedBoard();
    const card = await addCard('Write');

    const [, ...responses] = await queuedBehindLock(
      board.id,
      () => ada.request('DELETE', `${members}/${grace.user.id}`),
      () => grace.request('POST', `/api/lists/${list.id}/cards`, { title: 'Mine' }),
      () => grace.request('PATCH', `/api/cards/${card.id}`, { title: 'Mine' }),
      () => grace.request('POST', `/api/cards/${card.id}/move`, { listId: list.id, position: 0 }),
      () => grace.request('DELETE', `/api/cards/${card.id}`),
      () => grace.request('POST', `/api/boards/${board.id}/lists`, { name: 'Mine' }),
    );

    expect(responses.map((r) => r.status)).toEqual(Array(5).fill(404));
    expect((await ada.request('GET', `/api/boards/${board.id}`)).body.lists).toEqual([{ ...list, cards: [card] }]);
  });

  it('leaves no card with an assigned member who is not a member, and no gap', async () => {
    const { ada, grace, board, list, members, addCard, cards, invite } = await sharedBoard();
    const ids = [];
    for (const title of ['A', 'B', 'C']) ids.push((await addCard(title)).id);

    for (let round = 0; round < 5; round++) {
      await Promise.all([
        ...ids.map((id) => ada.request('PATCH', `/api/cards/${id}`, { assigneeId: grace.user.id })),
        ada.request('DELETE', `${members}/${grace.user.id}`),
        ada.request('POST', `/api/lists/${list.id}/cards`, { title: `${round}`, assigneeId: grace.user.id }),
        ...ids.map((id) => ada.request('POST', `/api/cards/${id}/move`, { listId: list.id, position: 0 })),
      ]);

      const after = await cards();
      expect((await ada.request('GET', `/api/boards/${board.id}`)).body.members).toEqual([ada.user]);
      expect(after.filter((card) => card.assigneeId !== null)).toEqual([]);
      expect(after.map((card) => card.position)).toEqual(after.map((_, i) => i));
      expect((await invite(grace.user.email)).status).toBe(201);
    }
  });
});
