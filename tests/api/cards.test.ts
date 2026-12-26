import pg from 'pg';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { client, signedUp, startTestApp, type Client, type TestApp } from '../support/app.js';

let testApp: TestApp;
beforeAll(async () => {
  testApp = await startTestApp();
});
afterAll(() => testApp.close());

let users = 0;
const newUser = (name = 'Ada') => signedUp(testApp, `card${++users}@example.com`, name);

async function create(by: Client, url: string, body: object) {
  const answer = await by.request('POST', url, body);
  expect(answer.status, JSON.stringify(answer.body)).toBe(201);
  return answer.body;
}

/** A board with a second member, Bo, and one list. */
async function newBoard() {
  const owner = await newUser('Olga');
  const bo = await newUser('Bo');
  const board = await create(owner, '/api/boards', { name: 'Cards' });
  await create(owner, `/api/boards/${board.id}/members`, { email: bo.user.email });
  const list = await create(owner, `/api/boards/${board.id}/lists`, { name: 'To do' });
  const cards = `/api/lists/${list.id}/cards`;
  return {
    owner,
    bo,
    id: board.id as string,
    list: list.id as string,
    cards,
    add: (title: string, fields: object = {}) => create(owner, cards, { title, ...fields }),
    async onBoard() {
      const { body } = await owner.request('GET', `/api/boards/${board.id}`);
      return body.lists[0].cards;
    },
  };
}

test('a card can be created with a description, due date and assignee', async () => {
  const board = await newBoard();
  const fields = { description: '  Two\nlines  ', dueDate: '2027-03-01', assigneeId: board.bo.user.id };

  const card = await board.add('  Write  ', fields);

  expect(card).toEqual({ id: expect.any(String), listId: board.list, title: 'Write', position: 0, ...fields });
  expect(await board.onBoard()).toEqual([card]);
});

/** Values each field refuses, on create and on edit alike. */
const badFields: object[] = [
  { title: '' },
  { title: '   ' },
  { title: 'a'.repeat(501) },
  { title: null },
  { title: 7 },
  { description: 'a'.repeat(10_001) },
  { description: null },
  { description: 7 },
  { description: 'a\u0000' },
  ...['2027-02-30', '2027-02-29', '2027-04-31', '2027-13-01', '2027-00-10', '2027-01-00', '2027-1-1', '0000-01-01'].map(
    (dueDate) => ({ dueDate }),
  ),
  ...['10000-01-01', '2027-03-01T00:00:00Z', 'tomorrow', '', ' 2027-03-01', '2027-03-01\n'].map((dueDate) => ({ dueDate })),
  { dueDate: 20270301 },
  { assigneeId: 7 },
  { position: 0 },
  { listId: 'x' },
];

/** The longest and the outermost values each field takes. */
const goodFields = [
  { title: 'a'.repeat(500) },
  { title: '😀'.repeat(500) },
  { description: 'a'.repeat(10_000) },
  { description: '' },
  ...['2028-02-29', '2000-02-29', '0001-01-01', '9999-12-31'].map((dueDate) => ({ dueDate })),
  { dueDate: null },
  { assigneeId: null },
];

test('creating a card refuses bad fields and adds nothing', async () => {
  const board = await newBoard();
  for (const fields of [...badFields.filter((f) => !('listId' in f)), { listId: board.list }]) {
    const answer = await board.owner.request('POST', board.cards, { title: 'ok', ...fields });
    expect(answer.status, JSON.stringify(fields).slice(0, 80)).toBe(400);
    expect(answer.body).toEqual({ error: expect.any(String) });
  }
  expect((await board.owner.request('POST', board.cards, { description: 'no title' })).status).toBe(400);
  expect(await board.onBoard()).toEqual([]);
});

test('creating a card takes the longest and outermost values', async () => {
  const board = await newBoard();
  for (const fields of goodFields) {
    expect(await board.add('ok', fields), JSON.stringify(fields).slice(0, 80)).toMatchObject(fields);
  }
});

/** Ids that are no member of the board: an outsider's, nobody's, and no id at all. */
async function notMembers() {
  const eve = await newUser('Eve');
  return [eve.user.id, '00000000-0000-0000-0000-000000000000', 'nonsense', ''];
}

test('only a member of the board can be the assignee of a new card', async () => {
  const board = await newBoard();
  for (const assigneeId of await notMembers()) {
    const answer = await board.owner.request('POST', board.cards, { title: 'x', assigneeId });
    expect(answer.status, assigneeId).toBe(400);
    expect(answer.body).toEqual({ error: 'the assignee must be a member of the board' });
  }
  expect(await board.onBoard()).toEqual([]);
  // The owner is a member too, and an id in capitals is the same id.
  const card = await board.add('x', { assigneeId: board.owner.user.id.toUpperCase() });
  expect(card.assigneeId).toBe(board.owner.user.id);
});

test('an edit changes only the fields it is sent', async () => {
  const board = await newBoard();
  const before = await board.add('Write', { description: 'Draft', dueDate: '2027-03-01', assigneeId: board.bo.user.id });
  const url = `/api/cards/${before.id}`;

  let expected = before;
  for (const change of [
    { title: 'Rewrite' },
    { description: 'Final' },
    { dueDate: '2027-04-02' },
    { assigneeId: board.owner.user.id },
    { dueDate: null, assigneeId: null, description: '' },
  ]) {
    // Any member may edit.
    const answer = await board.bo.request('PATCH', url, change);
    expected = { ...expected, ...change };
    expect(answer.status, JSON.stringify(change)).toBe(200);
    expect(answer.body).toEqual(expected);
  }
  expect((await board.owner.request('PATCH', url, { title: '  Trimmed ' })).body.title).toBe('Trimmed');
  expect(await board.onBoard()).toEqual([{ ...expected, title: 'Trimmed' }]);
});

test('an edit refuses bad fields and an empty body, and changes nothing', async () => {
  const board = await newBoard();
  const card = await board.add('Write');
  for (const body of [...badFields, {}]) {
    // A bad field spoils the good one sent with it.
    const sent = Object.keys(body).length && !('title' in body) ? { title: 'changed', ...body } : body;
    const answer = await board.owner.request('PATCH', `/api/cards/${card.id}`, sent);
    expect(answer.status, JSON.stringify(sent).slice(0, 80)).toBe(400);
    expect(answer.body).toEqual({ error: expect.any(String) });
  }
  expect(await board.onBoard()).toEqual([card]);
});

test('an edit takes the longest and outermost values', async () => {
  const board = await newBoard();
  const card = await board.add('Write');
  for (const fields of goodFields) {
    const answer = await board.owner.request('PATCH', `/api/cards/${card.id}`, fields);
    expect(answer.status, JSON.stringify(fields).slice(0, 80)).toBe(200);
    expect(answer.body).toMatchObject(fields);
  }
});

test('only a member of the board can be made the assignee by an edit', async () => {
  const board = await newBoard();
  const card = await board.add('Write', { assigneeId: board.bo.user.id });
  for (const assigneeId of await notMembers()) {
    const answer = await board.owner.request('PATCH', `/api/cards/${card.id}`, { title: 'changed', assigneeId });
    expect(answer.status, assigneeId).toBe(400);
    expect(answer.body).toEqual({ error: 'the assignee must be a member of the board' });
  }
  expect(await board.onBoard()).toEqual([card]);
});

for (const how of ['edit', 'create'] as const) {
  test(`assigning by ${how} waits for a removal in progress, and is then refused`, async () => {
    const board = await newBoard();
    const card = await board.add('Write');
    const db = new pg.Client({ connectionString: testApp.databaseUrl });
    await db.connect();
    try {
      // A removal in progress: it holds the board, as the server's does, and has not committed.
      await db.query('begin');
      await db.query('select id from boards where id = $1 for update', [board.id]);
      await db.query('delete from board_members where board_id = $1 and user_id = $2', [board.id, board.bo.user.id]);
      const assigneeId = board.bo.user.id;
      const assigning =
        how === 'edit'
          ? board.owner.request('PATCH', `/api/cards/${card.id}`, { assigneeId })
          : board.owner.request('POST', board.cards, { title: 'Too late', assigneeId });
      await expect
        .poll(async () => {
          const waiting = await db.query(
            "select 1 from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'",
          );
          return waiting.rowCount;
        })
        .toBe(1);
      await db.query('commit');

      expect((await assigning).status).toBe(400);
      expect(await board.onBoard()).toEqual([card]);
    } finally {
      await db.end();
    }
  });
}

test('a deleted card is gone, and the cards after it close the gap', async () => {
  const board = await newBoard();
  const [a, b, c] = [await board.add('a'), await board.add('b'), await board.add('c')];

  const answer = await board.bo.request('DELETE', `/api/cards/${b.id}`);

  expect(answer.status).toBe(204);
  expect(answer.body).toBeUndefined();
  expect(await board.onBoard()).toEqual([a, { ...c, position: 1 }]);
  expect((await board.add('d')).position).toBe(2);
});

test('outsiders get 404 and the signed-out 401 on editing and deleting a card', async () => {
  const board = await newBoard();
  const card = await board.add('Write');
  const eve = await newUser('Eve');
  for (const [method, body] of [
    ['PATCH', { title: 'Sneaky' }],
    // Membership is judged before the assignee is.
    ['PATCH', { assigneeId: eve.user.id }],
    ['DELETE', undefined],
  ] as const) {
    const answer = await eve.request(method, `/api/cards/${card.id}`, body);
    expect(answer.status, method).toBe(404);
    expect(answer.body).toEqual({ error: 'card not found' });
    expect((await client(testApp).request(method, `/api/cards/${card.id}`, body)).status, method).toBe(401);
  }
  expect(await board.onBoard()).toEqual([card]);
});

test('editing or deleting a card that is gone or never was gets 404', async () => {
  const board = await newBoard();
  const card = await board.add('Write');
  await board.owner.request('DELETE', `/api/cards/${card.id}`);
  for (const id of [card.id, '00000000-0000-0000-0000-000000000000', 'nonsense']) {
    expect((await board.owner.request('PATCH', `/api/cards/${id}`, { title: 'x' })).status, id).toBe(404);
    expect((await board.owner.request('DELETE', `/api/cards/${id}`)).status, id).toBe(404);
  }
});
