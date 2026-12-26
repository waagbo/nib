// Runs the built server against the database in TEST_DATABASE_URL.
// Use a throwaway database: the tests leave their users and boards behind.
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { after, before, describe, it } from 'node:test';
import type { BoardDetail } from '../src/shared/types.js';

const DATABASE_URL = process.env.TEST_DATABASE_URL;
let server: ChildProcess;
let base: string;

before(async () => {
  assert.ok(DATABASE_URL, 'Set TEST_DATABASE_URL to run the tests');
  server = spawn('node', ['dist/server/index.js'], {
    env: { ...process.env, DATABASE_URL, PORT: '0' },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  base = await new Promise((resolve, reject) => {
    server.on('exit', (code) => reject(new Error(`server exited with ${code}`)));
    server.stdout!.on('data', (data) => {
      const port = /port (\d+)/.exec(String(data))?.[1];
      if (port) resolve(`http://127.0.0.1:${port}`);
    });
  });
});
after(() => void server?.kill());

async function person(name: string) {
  let cookie = '';
  const email = `${name}-${randomUUID()}@example.com`;
  const call = async (method: string, path: string, body?: unknown) => {
    const response = await fetch(base + path, {
      method,
      headers: { cookie, ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    });
    const set = response.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0]!;
    const text = await response.text();
    return {
      status: response.status,
      body: response.headers.get('content-type')?.includes('json') ? JSON.parse(text) : text,
      set,
    };
  };
  const signup = await call('POST', '/api/signup', { name, email, password: 'correct horse' });
  assert.equal(signup.status, 201);
  return { call, email, id: signup.body.id as number };
}
type Person = Awaited<ReturnType<typeof person>>;

async function newBoard(owner: Person, ...listNames: string[]) {
  const board = (await owner.call('POST', '/api/boards', { name: 'Work' })).body;
  const lists: number[] = [];
  for (const name of listNames) {
    lists.push((await owner.call('POST', `/api/boards/${board.id}/lists`, { name })).body.id);
  }
  return { id: board.id as number, lists };
}
const addCard = async (who: Person, list: number, title: string) =>
  (await who.call('POST', `/api/lists/${list}/cards`, { title })).body.id as number;
const read = async (who: Person, board: number) =>
  (await who.call('GET', `/api/boards/${board}`)).body as BoardDetail;
/** Card titles by list, checking that positions count 0, 1, 2… */
async function layout(who: Person, board: number) {
  const { lists } = await read(who, board);
  lists.forEach((list, i) => {
    assert.equal(list.position, i);
    list.cards.forEach((card, j) => assert.equal(card.position, j));
  });
  return Object.fromEntries(lists.map((l) => [l.name, l.cards.map((c) => c.title).join('')]));
}

describe('accounts', () => {
  it('signs up, logs in and out', async () => {
    const ann = await person('ann');
    assert.deepEqual((await ann.call('GET', '/api/me')).body, { id: ann.id, name: 'ann', email: ann.email });
    const out = await ann.call('POST', '/api/logout');
    assert.equal(out.status, 204);
    assert.equal((await ann.call('GET', '/api/me')).status, 401);
    const wrong = await ann.call('POST', '/api/login', { email: ann.email, password: 'nope nope' });
    assert.deepEqual([wrong.status, wrong.body], [401, { error: 'Wrong email or password' }]);
    const back = await ann.call('POST', '/api/login', { email: ann.email.toUpperCase(), password: 'correct horse' });
    assert.equal(back.status, 200);
    assert.match(back.set!, /HttpOnly/);
    assert.match(back.set!, /SameSite=Lax/);
    assert.equal((await ann.call('GET', '/api/me')).status, 200);
  });

  it('rejects bad input with an error body', async () => {
    const ann = await person('ann');
    const cases: [unknown, number][] = [
      [{ name: 'x', email: ann.email, password: 'long enough' }, 409],
      [{ name: ' ', email: 'a@b.c', password: 'long enough' }, 400],
      [{ name: 'x', email: 'nope', password: 'long enough' }, 400],
      [{ name: 'x', email: 'a@b.c', password: 'short' }, 400],
      [{ name: 'x\0', email: 'a@b.c', password: 'long enough' }, 400],
      ['{not json', 400],
      [[], 400],
    ];
    for (const [body, status] of cases) {
      const answer = await ann.call('POST', '/api/signup', body);
      assert.equal(answer.status, status, JSON.stringify(body));
      assert.equal(typeof answer.body.error, 'string');
    }
    assert.equal((await ann.call('GET', '/api/nothing')).status, 404);
    assert.equal((await ann.call('GET', '/api/boards/abc')).status, 404);
    assert.equal((await ann.call('GET', '/api/boards/99999999999')).status, 404);
  });

  it('serves the user interface for page addresses', async () => {
    for (const path of ['/', '/boards/1/cards/2']) {
      const page = await fetch(base + path);
      assert.equal(page.status, 200);
      assert.match(await page.text(), /<div id="root">/);
    }
    assert.equal((await fetch(`${base}/assets/missing.js`)).status, 404);
  });
});

describe('access', () => {
  it('hides a board and everything on it from outsiders', async () => {
    const [ann, eve] = [await person('ann'), await person('eve')];
    const board = await newBoard(ann, 'A');
    const card = await addCard(ann, board.lists[0]!, '1');
    const mine = await newBoard(eve, 'E');
    const attempts: [string, string, unknown?][] = [
      ['GET', `/api/boards/${board.id}`],
      ['PATCH', `/api/boards/${board.id}`, { name: 'x' }],
      ['DELETE', `/api/boards/${board.id}`],
      ['POST', `/api/boards/${board.id}/members`, { email: eve.email }],
      ['DELETE', `/api/boards/${board.id}/members/${ann.id}`],
      ['POST', `/api/boards/${board.id}/lists`, { name: 'x' }],
      ['PATCH', `/api/lists/${board.lists[0]}`, { name: 'x' }],
      ['DELETE', `/api/lists/${board.lists[0]}`],
      ['POST', `/api/lists/${board.lists[0]}/cards`, { title: 'x' }],
      ['PATCH', `/api/cards/${card}`, { title: 'x' }],
      ['POST', `/api/cards/${card}/move`, { listId: mine.lists[0], position: 0 }],
      ['DELETE', `/api/cards/${card}`],
    ];
    for (const [method, path, body] of attempts) {
      assert.equal((await eve.call(method, path, body)).status, 404, `${method} ${path}`);
    }
    assert.deepEqual(await layout(ann, board.id), { A: '1' });
    assert.deepEqual((await eve.call('GET', '/api/boards')).body.map((b: { id: number }) => b.id), [mine.id]);
    // Nor can a card be pushed onto someone else's board.
    const own = await addCard(eve, mine.lists[0]!, 'e');
    const push = await eve.call('POST', `/api/cards/${own}/move`, { listId: board.lists[0], position: 0 });
    assert.equal(push.status, 400);
  });

  it('lets the owner manage members, and members leave', async () => {
    const [ann, bo, cy] = [await person('ann'), await person('bo'), await person('cy')];
    const board = await newBoard(ann, 'A');
    const members = `/api/boards/${board.id}/members`;
    assert.equal((await ann.call('POST', members, { email: 'nobody@example.com' })).status, 404);
    assert.equal((await ann.call('POST', members, { email: bo.email })).status, 201);
    assert.equal((await ann.call('POST', members, { email: bo.email })).status, 409);
    assert.equal((await bo.call('POST', members, { email: cy.email })).status, 403);
    assert.equal((await ann.call('POST', members, { email: cy.email })).status, 201);
    assert.equal((await bo.call('DELETE', `${members}/${cy.id}`)).status, 403);
    assert.equal((await bo.call('DELETE', `/api/boards/${board.id}`)).status, 403);
    assert.equal((await ann.call('DELETE', `${members}/${ann.id}`)).status, 400);

    const card = await addCard(ann, board.lists[0]!, '1');
    assert.equal((await ann.call('PATCH', `/api/cards/${card}`, { assigneeId: bo.id })).status, 200);
    assert.equal((await ann.call('DELETE', `${members}/${bo.id}`)).status, 204);
    assert.equal((await read(ann, board.id)).lists[0]!.cards[0]!.assigneeId, null);
    assert.equal((await bo.call('GET', `/api/boards/${board.id}`)).status, 404);
    assert.equal((await ann.call('PATCH', `/api/cards/${card}`, { assigneeId: bo.id })).status, 400);
    assert.equal((await cy.call('DELETE', `${members}/${cy.id}`)).status, 204);
    assert.equal((await ann.call('DELETE', `/api/boards/${board.id}`)).status, 204);
    assert.equal((await ann.call('GET', `/api/boards/${board.id}`)).status, 404);
  });
});

describe('cards and lists', () => {
  it('keeps every field, and changes only the ones sent', async () => {
    const ann = await person('ann');
    const board = await newBoard(ann, 'A');
    const fields = { title: 'T', description: 'line 1\nline 2', dueDate: '2027-03-01', assigneeId: ann.id };
    const made = await ann.call('POST', `/api/lists/${board.lists[0]}/cards`, fields);
    assert.equal(made.status, 201);
    assert.deepEqual(made.body, { id: made.body.id, listId: board.lists[0], position: 0, ...fields });
    const patched = await ann.call('PATCH', `/api/cards/${made.body.id}`, { title: 'U' });
    assert.deepEqual(patched.body, { ...made.body, title: 'U' });
    const cleared = await ann.call('PATCH', `/api/cards/${made.body.id}`, { dueDate: null, assigneeId: null });
    assert.deepEqual([cleared.body.dueDate, cleared.body.assigneeId], [null, null]);
    for (const bad of [{ dueDate: '2027-02-30' }, { dueDate: 'soon' }, { title: '' }, { assigneeId: 'me' }]) {
      assert.equal((await ann.call('PATCH', `/api/cards/${made.body.id}`, bad)).status, 400, JSON.stringify(bad));
    }
  });

  it('moves and deletes, leaving positions without gaps', async () => {
    const ann = await person('ann');
    const board = await newBoard(ann, 'A', 'B', 'C');
    const [a, b] = board.lists as [number, number, number];
    const ids: number[] = [];
    for (const title of ['1', '2', '3', '4']) ids.push(await addCard(ann, a, title));
    const move = async (card: number, listId: number, position: number) =>
      (await ann.call('POST', `/api/cards/${card}/move`, { listId, position })).body;

    await move(ids[0]!, a, 2);
    assert.equal((await layout(ann, board.id)).A, '2314');
    await move(ids[3]!, a, 0);
    assert.equal((await layout(ann, board.id)).A, '4231');
    assert.equal((await move(ids[1]!, b, 99)).position, 0);
    await move(ids[2]!, b, 0);
    assert.deepEqual(await layout(ann, board.id), { A: '41', B: '32', C: '' });
    assert.equal((await move(ids[2]!, b, 99)).position, 1);
    assert.equal((await ann.call('POST', `/api/cards/${ids[0]}/move`, { listId: a, position: -1 })).status, 400);
    await ann.call('DELETE', `/api/cards/${ids[1]}`);
    assert.deepEqual(await layout(ann, board.id), { A: '41', B: '3', C: '' });

    await ann.call('PATCH', `/api/lists/${a}`, { position: 2 });
    assert.deepEqual(Object.keys(await layout(ann, board.id)), ['B', 'C', 'A']);
    await ann.call('PATCH', `/api/lists/${a}`, { position: 0, name: 'Z' });
    assert.deepEqual(Object.keys(await layout(ann, board.id)), ['Z', 'B', 'C']);
    assert.equal((await ann.call('DELETE', `/api/lists/${b}`)).status, 204);
    assert.deepEqual(await layout(ann, board.id), { Z: '41', C: '' });
    assert.equal((await ann.call('DELETE', `/api/cards/${ids[2]}`)).status, 404);
  });

  it('stays in order when many changes arrive at once', async () => {
    const ann = await person('ann');
    const board = await newBoard(ann, 'A', 'B');
    const [a, b] = board.lists as [number, number];
    const ids = await Promise.all([...'abcdefghij'].map((title) => addCard(ann, a, title)));
    const answers = await Promise.all(
      ids.map((id, i) => ann.call('POST', `/api/cards/${id}/move`, { listId: i % 2 ? a : b, position: i % 3 })),
    );
    assert.ok(answers.every((r) => r.status === 200));
    const result = await layout(ann, board.id); // also checks the positions
    assert.equal([...result.A! + result.B!].sort().join(''), 'abcdefghij');
  });
});
