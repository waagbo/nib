import pg from 'pg';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { client, signedUp, startTestApp, type Client, type TestApp } from '../support/app.js';

let testApp: TestApp;
beforeAll(async () => {
  testApp = await startTestApp();
});
afterAll(() => testApp.close());

let users = 0;
const newUser = (name = 'Ada') => signedUp(testApp, `user${++users}@example.com`, name);

async function create(by: Client, url: string, body: object) {
  const answer = await by.request('POST', url, body);
  expect(answer.status, JSON.stringify(answer.body)).toBe(201);
  return answer.body;
}

/** A board with one list and one card, owned by a new user. */
async function newBoard() {
  const owner = await newUser('Olga');
  const board = await create(owner, '/api/boards', { name: 'Shared' });
  const list = await create(owner, `/api/boards/${board.id}/lists`, { name: 'To do' });
  const card = await create(owner, `/api/lists/${list.id}/cards`, { title: 'Write' });
  const members = `/api/boards/${board.id}/members`;
  return {
    owner,
    id: board.id as string,
    list: list.id as string,
    card: card.id as string,
    members,
    invite: (email: string, by: Client = owner) => by.request('POST', members, { email }),
    remove: (userId: string, by: Client = owner) => by.request('DELETE', `${members}/${userId}`),
    async memberIds() {
      const { body } = await owner.request('GET', `/api/boards/${board.id}`);
      return body.members.map((member: { id: string }) => member.id).sort();
    },
  };
}

test('an invited user sees the board on My boards and can change its lists and cards', async () => {
  const board = await newBoard();
  const bo = await newUser('Bo');

  const answer = await board.invite(bo.user.email);

  expect(answer.status).toBe(201);
  expect(answer.body).toEqual(bo.user);
  expect((await bo.request('GET', '/api/boards')).body).toEqual([
    { id: board.id, name: 'Shared', ownerId: board.owner.user.id },
  ]);
  const list = await create(bo, `/api/boards/${board.id}/lists`, { name: 'Done' });
  await create(bo, `/api/lists/${board.list}/cards`, { title: 'Ship' });
  expect((await bo.request('POST', `/api/cards/${board.card}/move`, { listId: list.id, position: 0 })).status).toBe(200);
  expect(await board.memberIds()).toEqual([board.owner.user.id, bo.user.id].sort());
});

test('the invite ignores case and surrounding spaces in the email', async () => {
  const board = await newBoard();
  const bo = await signedUp(testApp, 'Bo.Case@Example.com', 'Bo');

  const answer = await board.invite('  bO.cASE@eXAMPLE.COM ');

  expect(answer.status).toBe(201);
  expect(answer.body).toEqual(bo.user);
});

test('an email nobody has signed up with is refused with "no user with that email"', async () => {
  const board = await newBoard();
  const bo = await newUser('Bo');

  // Also near misses: part of an address, and what a pattern match would accept.
  for (const email of ['nobody@example.com', bo.user.email.slice(1), '%', 'user_@example.com', 'not an email']) {
    const answer = await board.invite(email);
    expect(answer.status, email).toBe(404);
    expect(answer.body).toEqual({ error: 'no user with that email' });
  }
  expect(await board.memberIds()).toEqual([board.owner.user.id]);
});

test('inviting someone who is already a member is refused, and changes nothing', async () => {
  const board = await newBoard();
  const bo = await newUser('Bo');
  await board.invite(bo.user.email);

  for (const email of [bo.user.email.toUpperCase(), board.owner.user.email]) {
    const answer = await board.invite(email);
    expect(answer.status, email).toBe(409);
    expect(answer.body).toEqual({ error: 'already a member of this board' });
  }
  expect(await board.memberIds()).toEqual([board.owner.user.id, bo.user.id].sort());
});

test('the same invite sent twice at once adds the member once', async () => {
  const board = await newBoard();
  const bo = await newUser('Bo');

  const answers = await Promise.all([board.invite(bo.user.email), board.invite(bo.user.email)]);

  expect(answers.map((answer) => answer.status).sort()).toEqual([201, 409]);
  expect(await board.memberIds()).toEqual([board.owner.user.id, bo.user.id].sort());
});

test('an invite needs an email that is not blank or over 254 characters, and nothing else', async () => {
  const board = await newBoard();
  const bad = [{}, { email: '' }, { email: '  ' }, { email: 7 }, { email: 'a'.repeat(255) }, { email: 'a@b.c', role: 'x' }];
  for (const body of [...bad, { email: 'a\u0000@b.c' }]) {
    const answer = await board.owner.request('POST', board.members, body);
    expect(answer.status, JSON.stringify(body)).toBe(400);
    expect(answer.body).toEqual({ error: expect.any(String) });
  }
  // 254 is still an email nobody has, rather than bad input.
  expect((await board.invite('a'.repeat(254))).status).toBe(404);
});

test('the owner removes a member, who then gets 404 on the board and everything on it', async () => {
  const board = await newBoard();
  const bo = await newUser('Bo');
  await board.invite(bo.user.email);

  const answer = await board.remove(bo.user.id);

  expect(answer.status).toBe(204);
  expect(answer.body).toBeUndefined();
  expect(await board.memberIds()).toEqual([board.owner.user.id]);
  expect((await bo.request('GET', '/api/boards')).body).toEqual([]);
  for (const [method, url, body] of [
    ['GET', `/api/boards/${board.id}`, undefined],
    ['POST', `/api/boards/${board.id}/lists`, { name: 'x' }],
    ['POST', `/api/lists/${board.list}/cards`, { title: 'x' }],
    ['POST', `/api/cards/${board.card}/move`, { listId: board.list, position: 0 }],
    ['POST', board.members, { email: bo.user.email }],
    ['DELETE', `${board.members}/${bo.user.id}`, undefined],
  ] as const) {
    expect((await bo.request(method, url, body)).status, `${method} ${url}`).toBe(404);
  }
});

test('a member leaves by removing themselves, and can be invited back', async () => {
  const board = await newBoard();
  const bo = await newUser('Bo');
  await board.invite(bo.user.email);

  // An id in capitals is the same id.
  expect((await board.remove(bo.user.id.toUpperCase(), bo)).status).toBe(204);

  expect((await bo.request('GET', `/api/boards/${board.id}`)).status).toBe(404);
  expect(await board.memberIds()).toEqual([board.owner.user.id]);
  expect((await board.invite(bo.user.email)).status).toBe(201);
  expect((await bo.request('GET', `/api/boards/${board.id}`)).status).toBe(200);
});

test('a member who is not the owner gets 403 on inviting or removing others, and nothing changes', async () => {
  const board = await newBoard();
  const bo = await newUser('Bo');
  const cy = await newUser('Cy');
  const dee = await newUser('Dee');
  await board.invite(bo.user.email);
  await board.invite(cy.user.email);

  const attempts = [
    // Whether the email is known, unknown or a member's makes no difference.
    await board.invite(dee.user.email, bo),
    await board.invite('nobody@example.com', bo),
    await board.invite(cy.user.email, bo),
    await board.remove(cy.user.id, bo),
    await board.remove(board.owner.user.id, bo),
    await board.remove(dee.user.id, bo),
  ];

  for (const answer of attempts) {
    expect(answer.status).toBe(403);
    expect(answer.body).toEqual({ error: 'only the owner can do that' });
  }
  expect(await board.memberIds()).toEqual([board.owner.user.id, bo.user.id, cy.user.id].sort());
});

test('outsiders get 404 and the signed-out 401 on inviting and removing', async () => {
  const board = await newBoard();
  const bo = await newUser('Bo');
  const eve = await newUser('Eve');
  await board.invite(bo.user.email);
  const signedOut = client(testApp);

  for (const [method, url, body] of [
    ['POST', board.members, { email: eve.user.email }],
    ['POST', board.members, { email: 'nobody@example.com' }],
    ['DELETE', `${board.members}/${bo.user.id}`, undefined],
    ['DELETE', `${board.members}/${board.owner.user.id}`, undefined],
    ['DELETE', `${board.members}/${eve.user.id}`, undefined],
  ] as const) {
    const answer = await eve.request(method, url, body);
    expect(answer.status, `${method} ${url}`).toBe(404);
    expect(answer.body).toEqual({ error: 'board not found' });
    expect((await signedOut.request(method, url, body)).status, `${method} ${url}`).toBe(401);
  }
  expect(await board.memberIds()).toEqual([board.owner.user.id, bo.user.id].sort());
});

test("the owner can't be removed", async () => {
  const board = await newBoard();

  const answer = await board.remove(board.owner.user.id);

  expect(answer.status).toBe(409);
  expect(answer.body).toEqual({ error: "the owner can't be removed" });
  expect((await board.remove(board.owner.user.id.toUpperCase())).status).toBe(409);
  expect(await board.memberIds()).toEqual([board.owner.user.id]);
});

test('removing someone who is not a member gets 404', async () => {
  const board = await newBoard();
  const bo = await newUser('Bo');
  await board.invite(bo.user.email);
  await board.remove(bo.user.id);

  for (const id of [bo.user.id, '00000000-0000-0000-0000-000000000000', 'nonsense']) {
    const answer = await board.remove(id);
    expect(answer.status, id).toBe(404);
    expect(answer.body).toEqual({ error: 'member not found' });
  }
});

test("a board's members come in alphabetical order, whatever their case or accents", async () => {
  const board = await newBoard();
  for (const name of ['zed', 'Émile', 'bo', 'Cy']) await board.invite((await newUser(name)).user.email);

  const { body } = await board.owner.request('GET', `/api/boards/${board.id}`);

  expect(body.members.map((member: { name: string }) => member.name)).toEqual(['bo', 'Cy', 'Émile', 'Olga', 'zed']);
});

test('an email of 254 characters, the longest there is, can be invited', async () => {
  const board = await newBoard();
  const longest = await signedUp(testApp, `${'a'.repeat(242)}@example.com`, 'Long');
  expect(longest.user.email).toHaveLength(254);

  const answer = await board.invite(longest.user.email);

  expect(answer.status).toBe(201);
  expect(answer.body).toEqual(longest.user);
});

/** For what the API can't do: a change held half done. */
async function database<T>(use: (db: pg.Client) => Promise<T>) {
  const db = new pg.Client({ connectionString: testApp.databaseUrl });
  await db.connect();
  try {
    return await use(db);
  } finally {
    await db.end();
  }
}

for (const how of ['is removed', 'leaves'] as const) {
  test(`when a member ${how}, their cards on that board, and only those, become unassigned`, async () => {
    const board = await newBoard();
    const other = await newBoard();
    const bo = await newUser('Bo');
    await board.invite(bo.user.email);
    await other.invite(bo.user.email);
    const second = await create(board.owner, `/api/boards/${board.id}/lists`, { name: 'Done' });
    const inSecond = await create(board.owner, `/api/lists/${second.id}/cards`, { title: 'Ship' });
    const owners = await create(board.owner, `/api/lists/${board.list}/cards`, { title: 'Mine' });
    const assign = async (by: Client, card: string, assigneeId: string) =>
      expect((await by.request('PATCH', `/api/cards/${card}`, { assigneeId })).status).toBe(200);
    for (const card of [board.card, inSecond.id]) await assign(board.owner, card, bo.user.id);
    await assign(other.owner, other.card, bo.user.id);
    await assign(board.owner, owners.id, board.owner.user.id);

    expect((await board.remove(bo.user.id, how === 'leaves' ? bo : board.owner)).status).toBe(204);

    const assignees = async (of: typeof board) => {
      const { body } = await of.owner.request('GET', `/api/boards/${of.id}`);
      const cards = body.lists.flatMap((list: { cards: { id: string; assigneeId: string | null }[] }) => list.cards);
      return Object.fromEntries(cards.map((card: { id: string; assigneeId: string | null }) => [card.id, card.assigneeId]));
    };
    expect(await assignees(board)).toEqual({ [board.card]: null, [inSecond.id]: null, [owners.id]: board.owner.user.id });
    expect(await assignees(other)).toEqual({ [other.card]: bo.user.id });
  });
}

test('a change still waiting for the board when its author is removed is refused', async () => {
  const board = await newBoard();
  const bo = await newUser('Bo');
  await board.invite(bo.user.email);

  await database(async (db) => {
    // A removal in progress: it holds the board, as the server's does, and has not committed.
    await db.query('begin');
    await db.query('select id from boards where id = $1 for update', [board.id]);
    await db.query('delete from board_members where board_id = $1 and user_id = $2', [board.id, bo.user.id]);
    const change = bo.request('POST', `/api/lists/${board.list}/cards`, { title: 'Too late' });
    await expect
      .poll(async () => {
        const waiting = await db.query(
          "select 1 from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'",
        );
        return waiting.rowCount;
      })
      .toBe(1);
    await db.query('commit');

    expect((await change).status).toBe(404);
  });
});
