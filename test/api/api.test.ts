import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import pg from 'pg';
import type { Board, BoardDetail, Card, List, User } from '../../src/shared/types.js';
import { startServer } from '../support/server.js';

let server: Awaited<ReturnType<typeof startServer>>;
before(async () => {
  server = await startServer();
});
after(async () => {
  await server?.stop();
});

/** One person's browser: it keeps the session cookie between requests. */
function client() {
  let cookie = '';
  return async function call<T = any>(method: string, path: string, body?: unknown) {
    const response = await fetch(`${server.baseUrl}/api${path}`, {
      method,
      headers: {
        ...(cookie && { cookie }),
        ...(body !== undefined && { 'content-type': 'application/json' }),
      },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    });
    const set = response.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0]!;
    const text = await response.text();
    return { status: response.status, body: (text ? JSON.parse(text) : undefined) as T, setCookie: set };
  };
}

let people = 0;
async function signUp(name = 'Ada') {
  const call = client();
  const email = `person${++people}@example.com`;
  const { status, body } = await call<User>('POST', '/signup', { name, email, password: 'long enough' });
  assert.equal(status, 201);
  return { call, user: body, email };
}

async function makeBoard() {
  const owner = await signUp('Owner');
  const { body: board } = await owner.call<Board>('POST', '/boards', { name: 'Work' });
  const list = async (name: string) =>
    (await owner.call<List>('POST', `/boards/${board.id}/lists`, { name })).body;
  const card = async (listId: number, title: string) =>
    (await owner.call<Card>('POST', `/lists/${listId}/cards`, { title })).body;
  const read = async () => (await owner.call<BoardDetail>('GET', `/boards/${board.id}`)).body;
  const join = async () => {
    const person = await signUp('Member');
    assert.equal((await owner.call('POST', `/boards/${board.id}/members`, { email: person.email })).status, 201);
    return person;
  };
  return { owner, board, list, card, read, join };
}

const titles = (board: BoardDetail) => board.lists.map((l) => l.cards.map((c) => c.title));
const positions = (board: BoardDetail) => board.lists.map((l) => l.cards.map((c) => c.position));

describe('accounts', () => {
  test('sign up logs in, log out ends the session, log in starts a new one', async () => {
    const { call, user, email } = await signUp();
    assert.deepEqual((await call('GET', '/me')).body, user);
    assert.deepEqual(Object.keys(user).sort(), ['email', 'id', 'name']);
    assert.equal((await call('POST', '/logout')).status, 204);
    assert.equal((await call('GET', '/me')).status, 401);
    const login = await call('POST', '/login', { email: email.toUpperCase(), password: 'long enough' });
    assert.equal(login.status, 200);
    assert.match(login.setCookie!, /HttpOnly/);
    assert.match(login.setCookie!, /SameSite=Lax/);
    assert.equal((await call('GET', '/me')).status, 200);
  });

  test('a logged-out cookie no longer works', async () => {
    const { email } = await signUp();
    const login = await fetch(`${server.baseUrl}/api/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email, password: 'long enough' }),
    });
    const cookie = login.headers.get('set-cookie')!.split(';')[0]!;
    await fetch(`${server.baseUrl}/api/logout`, { method: 'POST', headers: { cookie } });
    const me = await fetch(`${server.baseUrl}/api/me`, { headers: { cookie } });
    assert.equal(me.status, 401);
  });

  test('refuses a taken email, a wrong password, an unknown email and bad input', async () => {
    const { email } = await signUp();
    const call = client();
    const again = await call('POST', '/signup', { name: 'B', email, password: 'long enough' });
    assert.equal(again.status, 409);
    assert.equal(typeof again.body.error, 'string');
    const wrong = await call('POST', '/login', { email, password: 'not it at all' });
    const unknown = await call('POST', '/login', { email: 'no@example.com', password: 'not it at all' });
    assert.equal(wrong.status, 401);
    assert.deepEqual([unknown.status, unknown.body], [wrong.status, wrong.body]);
    assert.equal((await call('POST', '/signup', { name: 'B', email: 'b@example.com', password: 'short' })).status, 400);
    assert.equal((await call('POST', '/signup', '{broken')).status, 400);
  });

  test('passwords and session tokens are not stored as they are', async () => {
    const { call, email } = await signUp();
    const login = await call('POST', '/login', { email, password: 'long enough' });
    const token = /session=([^;]+)/.exec(login.setCookie!)![1]!;
    const db = new pg.Client({ connectionString: server.databaseUrl });
    await db.connect();
    const stored = await db.query(
      'SELECT u.password_hash, s.token_hash FROM users u JOIN sessions s ON s.user_id = u.id WHERE email = $1',
      [email],
    );
    await db.end();
    assert.ok(stored.rows.length > 0);
    assert.ok(!JSON.stringify(stored.rows).includes('long enough'));
    assert.ok(!JSON.stringify(stored.rows).includes(token));
  });
});

describe('access', () => {
  test('everything but signing up and logging in needs a session', async () => {
    const call = client();
    for (const [method, path] of [['GET', '/me'], ['GET', '/boards'], ['POST', '/boards'], ['PATCH', '/cards/1']]) {
      const { status, body } = await call(method!, path!);
      assert.deepEqual([status, body], [401, { error: 'Not logged in' }], `${method} ${path}`);
    }
  });

  test('someone who is not a member can neither see nor change anything on a board', async () => {
    const { board, list, card, read } = await makeBoard();
    const todo = await list('To do');
    const one = await card(todo.id, 'One');
    const before = await read();
    const stranger = await signUp('Stranger');
    const { body: theirs } = await stranger.call<Board>('POST', '/boards', { name: 'Theirs' });
    const { body: theirList } = await stranger.call<List>('POST', `/boards/${theirs.id}/lists`, { name: 'X' });

    const attempts: [string, string, unknown?][] = [
      ['GET', `/boards/${board.id}`],
      ['PATCH', `/boards/${board.id}`, { name: 'Mine' }],
      ['DELETE', `/boards/${board.id}`],
      ['POST', `/boards/${board.id}/members`, { email: stranger.email }],
      ['DELETE', `/boards/${board.id}/members/${board.ownerId}`],
      ['POST', `/boards/${board.id}/lists`, { name: 'Mine' }],
      ['PATCH', `/lists/${todo.id}`, { name: 'Mine' }],
      ['DELETE', `/lists/${todo.id}`],
      ['POST', `/lists/${todo.id}/cards`, { title: 'Mine' }],
      ['PATCH', `/cards/${one.id}`, { title: 'Mine' }],
      ['POST', `/cards/${one.id}/move`, { listId: theirList.id, position: 0 }],
      ['DELETE', `/cards/${one.id}`],
    ];
    for (const [method, path, body] of attempts) {
      assert.equal((await stranger.call(method, path, body)).status, 404, `${method} ${path}`);
    }
    assert.deepEqual(await read(), before);
    assert.deepEqual((await stranger.call<Board[]>('GET', '/boards')).body.map((b) => b.name), ['Theirs']);
  });

  test('a card cannot be moved to another board, even between your own', async () => {
    const first = await makeBoard();
    const one = await first.card((await first.list('A')).id, 'One');
    const { body: other } = await first.owner.call<Board>('POST', '/boards', { name: 'Other' });
    const { body: otherList } = await first.owner.call<List>('POST', `/boards/${other.id}/lists`, { name: 'B' });
    const moved = await first.owner.call('POST', `/cards/${one.id}/move`, { listId: otherList.id, position: 0 });
    assert.equal(moved.status, 400);
  });

  test('members can change the board, but only the owner deletes it or removes others', async () => {
    const { owner, board, read, join } = await makeBoard();
    const member = await join();
    const other = await join();
    assert.equal((await member.call('PATCH', `/boards/${board.id}`, { name: 'Renamed' })).status, 200);
    assert.equal((await member.call('DELETE', `/boards/${board.id}`)).status, 403);
    assert.equal((await member.call('DELETE', `/boards/${board.id}/members/${other.user.id}`)).status, 403);
    assert.equal((await member.call('DELETE', `/boards/${board.id}/members/${board.ownerId}`)).status, 400);
    assert.equal((await member.call('DELETE', `/boards/${board.id}/members/${member.user.id}`)).status, 204);
    assert.equal((await member.call('GET', `/boards/${board.id}`)).status, 404);
    assert.equal((await read()).members.length, 2);
    assert.equal((await owner.call('DELETE', `/boards/${board.id}`)).status, 204);
    assert.equal((await owner.call('GET', `/boards/${board.id}`)).status, 404);
  });

  test('inviting: unknown email, and someone already there', async () => {
    const { owner, board, join } = await makeBoard();
    const member = await join();
    const path = `/boards/${board.id}/members`;
    assert.equal((await owner.call('POST', path, { email: 'nobody@example.com' })).status, 404);
    assert.equal((await owner.call('POST', path, { email: member.email })).status, 409);
  });
});

describe('lists and cards', () => {
  test('lists are added last, reorder, and close the gap when deleted', async () => {
    const { owner, list, card, read } = await makeBoard();
    const [a, , c] = [await list('A'), await list('B'), await list('C')];
    await card(a.id, 'goes with its list');
    const moved = await owner.call<List>('PATCH', `/lists/${c.id}`, { position: 0, name: 'C2' });
    assert.deepEqual(moved.body, { id: c.id, name: 'C2', position: 0 });
    assert.deepEqual((await read()).lists.map((l) => l.name), ['C2', 'A', 'B']);
    assert.equal((await owner.call('DELETE', `/lists/${a.id}`)).status, 204);
    const board = await read();
    assert.deepEqual(board.lists.map((l) => [l.name, l.position]), [['C2', 0], ['B', 1]]);
    assert.deepEqual(titles(board), [[], []]);
  });

  test('cards move within a list and between lists, and the order stays', async () => {
    const { owner, list, card, read } = await makeBoard();
    const [todo, done] = [await list('To do'), await list('Done')];
    const [one, two, three] = [await card(todo.id, '1'), await card(todo.id, '2'), await card(todo.id, '3')];
    const move = (id: number, listId: number, position: number) =>
      owner.call<Card>('POST', `/cards/${id}/move`, { listId, position });

    assert.equal((await move(three.id, todo.id, 0)).status, 200);
    assert.deepEqual(titles(await read()), [['3', '1', '2'], []]);
    assert.equal((await move(one.id, done.id, 99)).body.position, 0);
    await move(two.id, done.id, 0);
    const board = await read();
    assert.deepEqual(titles(board), [['3'], ['2', '1']]);
    assert.deepEqual(positions(board), [[0], [0, 1]]);
    await owner.call('DELETE', `/cards/${two.id}`);
    assert.deepEqual(positions(await read()), [[0], [0]]);
  });

  test('moves made at the same time leave positions whole', async () => {
    const { owner, list, card, read } = await makeBoard();
    const [a, b] = [await list('A'), await list('B')];
    const cards = [];
    for (let n = 0; n < 8; n++) cards.push(await card(a.id, String(n)));
    const answers = await Promise.all(
      cards.map((c, n) => owner.call('POST', `/cards/${c.id}/move`, { listId: n % 2 ? a.id : b.id, position: 0 })),
    );
    assert.ok(answers.every((answer) => answer.status === 200));
    assert.deepEqual(positions(await read()), [[0, 1, 2, 3], [0, 1, 2, 3]]);
  });

  test('a card keeps every field, and each can be cleared', async () => {
    const { owner, board, list, join } = await makeBoard();
    const member = await join();
    const todo = await list('To do');
    const fields = { title: 'T', description: 'Line 1\nLine 2', dueDate: '2027-03-01', assigneeId: member.user.id };
    const created = await owner.call<Card>('POST', `/lists/${todo.id}/cards`, fields);
    assert.equal(created.status, 201);
    assert.deepEqual(created.body, { id: created.body.id, listId: todo.id, position: 0, ...fields });
    const path = `/cards/${created.body.id}`;
    const renamed = await owner.call<Card>('PATCH', path, { title: 'New' });
    assert.deepEqual(renamed.body, { ...created.body, title: 'New' });
    const cleared = await owner.call<Card>('PATCH', path, { description: '', dueDate: null, assigneeId: null });
    assert.deepEqual(cleared.body, { ...renamed.body, description: '', dueDate: null, assigneeId: null });
    const read = await owner.call<BoardDetail>('GET', `/boards/${board.id}`);
    assert.deepEqual(read.body.lists[0]!.cards[0], cleared.body);
  });

  test('a removed member is no longer assigned', async () => {
    const { owner, board, list, card, read, join } = await makeBoard();
    const member = await join();
    const one = await card((await list('A')).id, 'One');
    await owner.call('PATCH', `/cards/${one.id}`, { assigneeId: member.user.id });
    await owner.call('DELETE', `/boards/${board.id}/members/${member.user.id}`);
    assert.equal((await read()).lists[0]!.cards[0]!.assigneeId, null);
  });

  test('bad input gets 400 and changes nothing', async () => {
    const { owner, board, list, card, read } = await makeBoard();
    const todo = await list('To do');
    const one = await card(todo.id, 'One');
    const stranger = await signUp();
    const before = await read();
    const attempts: [string, string, unknown][] = [
      ['POST', `/boards/${board.id}/lists`, {}],
      ['PATCH', `/lists/${todo.id}`, {}],
      ['PATCH', `/lists/${todo.id}`, { name: 'New', position: -1 }],
      ['POST', `/lists/${todo.id}/cards`, { title: ' ' }],
      ['PATCH', `/cards/${one.id}`, {}],
      ['PATCH', `/cards/${one.id}`, { title: 'New', dueDate: '2027-02-30' }],
      ['PATCH', `/cards/${one.id}`, { assigneeId: stranger.user.id }],
      ['POST', `/cards/${one.id}/move`, { listId: todo.id }],
    ];
    for (const [method, path, body] of attempts) {
      assert.equal((await owner.call(method, path, body)).status, 400, `${method} ${JSON.stringify(body)}`);
    }
    assert.deepEqual(await read(), before);
    assert.equal((await owner.call('GET', '/boards/abc')).status, 404);
    assert.equal((await owner.call('GET', '/boards/99999999999')).status, 404);
    assert.equal((await owner.call('GET', '/nothing')).status, 404);
  });
});
