import { afterAll, beforeAll, expect, test } from 'vitest';
import { client, create, lockAwaited, startTestApp, userMaker, withDatabase, type Client, type TestApp } from '../support/app.js';

let testApp: TestApp;
beforeAll(async () => {
  testApp = await startTestApp();
});
afterAll(() => testApp.close());

const newUser = userMaker(() => testApp);

/** A board with these lists and card titles, owned by a new user, with Bo as a member. */
async function newBoard(contents: Record<string, string[]> = { todo: ['a', 'b'], doing: ['c'], done: [] }) {
  const owner = await newUser('Olga');
  const bo = await newUser('Bo');
  const board = await create(owner, '/api/boards', { name: 'Shared' });
  await create(owner, `/api/boards/${board.id}/members`, { email: bo.user.email });
  const lists: Record<string, string> = {};
  const cards: Record<string, string> = {};
  for (const [name, titles] of Object.entries(contents)) {
    lists[name] = (await create(owner, `/api/boards/${board.id}/lists`, { name })).id;
    for (const title of titles) cards[title] = (await create(owner, `/api/lists/${lists[name]}/cards`, { title })).id;
  }
  return {
    owner,
    bo,
    id: board.id as string,
    url: `/api/boards/${board.id}`,
    lists,
    cards,
    edit: (list: string, body: object, by: Client = bo) => by.request('PATCH', `/api/lists/${lists[list]}`, body),
    /** The lists in order, each with its cards' titles. Also checks that positions run 0, 1, 2, … */
    async layout() {
      const { status, body } = await owner.request('GET', `/api/boards/${board.id}`);
      expect(status).toBe(200);
      type Item = { name: string; position: number; cards: { title: string; position: number }[] };
      const inOrder = (items: { position: number }[]) => expect(items.map((i) => i.position)).toEqual(items.map((_, i) => i));
      inOrder(body.lists);
      return (body.lists as Item[]).map((list) => {
        inOrder(list.cards);
        return `${list.name}:${list.cards.map((card) => card.title).join('')}`;
      });
    },
  };
}

test('a member renames a list, with surrounding spaces dropped', async () => {
  const board = await newBoard();

  const answer = await board.edit('doing', { name: '  In progress ' });

  expect(answer.status).toBe(200);
  expect(answer.body).toEqual({ id: board.lists.doing, name: 'In progress', position: 1 });
  expect(await board.layout()).toEqual(['todo:ab', 'In progress:c', 'done:']);
});

test('a list name can be 100 characters, and no more, and not blank', async () => {
  const board = await newBoard();
  const bad = [{}, { name: '' }, { name: ' \n ' }, { name: 'x'.repeat(101) }, { name: 7 }, { name: null }, { name: 'a\u0000' }];
  for (const body of [...bad, { name: 'x', color: 'red' }, { name: '', position: 2 }]) {
    const answer = await board.edit('todo', body);
    expect(answer.status, JSON.stringify(body)).toBe(400);
    expect(answer.body).toEqual({ error: expect.any(String) });
  }
  expect(await board.layout()).toEqual(['todo:ab', 'doing:c', 'done:']);
  // Counted as characters, not UTF-16 units.
  expect((await board.edit('todo', { name: '🙂'.repeat(100) })).status).toBe(200);
});

test('a member moves a list, and the others make room, cards and all', async () => {
  const board = await newBoard();

  const right = await board.edit('todo', { position: 1 });
  expect(right.status).toBe(200);
  expect(right.body).toEqual({ id: board.lists.todo, name: 'todo', position: 1 });
  expect(await board.layout()).toEqual(['doing:c', 'todo:ab', 'done:']);

  await board.edit('done', { position: 0 });
  expect(await board.layout()).toEqual(['done:', 'doing:c', 'todo:ab']);
  // Where it already is.
  await board.edit('doing', { position: 1 });
  expect(await board.layout()).toEqual(['done:', 'doing:c', 'todo:ab']);
});

test('a position past the end means last, however far past', async () => {
  const board = await newBoard();
  for (const position of [2, 3, 1e20]) {
    await board.edit('todo', { position: 0 });
    const answer = await board.edit('todo', { position });
    expect(answer.body.position, String(position)).toBe(2);
    expect(await board.layout()).toEqual(['doing:c', 'done:', 'todo:ab']);
  }
});

test('a move needs a whole position of 0 or more', async () => {
  const board = await newBoard();
  for (const position of [-1, 0.5, '1', null]) {
    expect((await board.edit('doing', { position, name: 'Changed' })).status, String(position)).toBe(400);
  }
  expect(await board.layout()).toEqual(['todo:ab', 'doing:c', 'done:']);
});

test('a list can be renamed and moved in one request', async () => {
  const board = await newBoard();
  const answer = await board.edit('done', { name: 'Shipped', position: 0 });
  expect(answer.body).toEqual({ id: board.lists.done, name: 'Shipped', position: 0 });
  expect(await board.layout()).toEqual(['Shipped:', 'todo:ab', 'doing:c']);
});

test('lists moved at the same moment keep one position each', async () => {
  const names = [...'abcdefgh'];
  const board = await newBoard(Object.fromEntries(names.map((name) => [name, [`${name}1`]])));

  const answers = await Promise.all(names.map((name, i) => board.edit(name, { position: (i * 3) % 8 })));

  expect(answers.map((answer) => answer.status)).toEqual(Array(8).fill(200));
  const layout = await board.layout(); // also checks the positions run 0, 1, 2, …
  expect(layout.sort()).toEqual(names.map((name) => `${name}:${name}1`));
});

test('a deleted list takes its cards with it, and the lists after it close the gap', async () => {
  for (const [gone, left] of [
    ['todo', ['doing:c', 'done:']],
    ['doing', ['todo:ab', 'done:']],
    ['done', ['todo:ab', 'doing:c']],
  ] as const) {
    const board = await newBoard();

    const answer = await board.bo.request('DELETE', `/api/lists/${board.lists[gone]}`);

    expect(answer.status).toBe(204);
    expect(answer.body).toBeUndefined();
    expect(await board.layout()).toEqual(left);
    for (const title of gone === 'todo' ? ['a', 'b'] : gone === 'doing' ? ['c'] : []) {
      expect((await board.owner.request('PATCH', `/api/cards/${board.cards[title]}`, { title: 'x' })).status).toBe(404);
    }
  }
});

test('the only list of a board can be deleted, and a new one is first', async () => {
  const board = await newBoard({ only: ['a'] });
  expect((await board.owner.request('DELETE', `/api/lists/${board.lists.only}`)).status).toBe(204);
  expect(await board.layout()).toEqual([]);
  expect((await create(board.owner, `${board.url}/lists`, { name: 'Again' })).position).toBe(0);
});

test('lists deleted and moved at the same moment leave no gaps', async () => {
  const names = [...'abcdefgh'];
  const board = await newBoard(Object.fromEntries(names.map((name) => [name, []])));

  const answers = await Promise.all(
    names.map((name, i) =>
      i % 2 ? board.bo.request('DELETE', `/api/lists/${board.lists[name]}`) : board.edit(name, { position: 7 - i }),
    ),
  );

  expect(answers.map((answer) => answer.status)).toEqual([200, 204, 200, 204, 200, 204, 200, 204]);
  expect((await board.layout()).sort()).toEqual(['a:', 'c:', 'e:', 'g:']);
});

test('the owner renames a board, which every member then sees', async () => {
  const board = await newBoard();

  const answer = await board.owner.request('PATCH', board.url, { name: '  Launch ' });

  expect(answer.status).toBe(200);
  const renamed = { id: board.id, name: 'Launch', ownerId: board.owner.user.id };
  expect(answer.body).toEqual(renamed);
  expect((await board.bo.request('GET', '/api/boards')).body).toEqual([renamed]);
  expect((await board.bo.request('GET', board.url)).body).toMatchObject(renamed);
});

test('a board name can be 100 characters, and no more, and not blank', async () => {
  const board = await newBoard();
  for (const body of [{}, { name: '' }, { name: '  ' }, { name: 'x'.repeat(101) }, { name: 7 }, { name: 'a\u0000' }]) {
    expect((await board.owner.request('PATCH', board.url, body)).status, JSON.stringify(body)).toBe(400);
  }
  const owned = { name: 'x', ownerId: board.bo.user.id };
  expect((await board.owner.request('PATCH', board.url, owned)).status).toBe(400);
  expect((await board.owner.request('GET', board.url)).body.name).toBe('Shared');
  expect((await board.owner.request('PATCH', board.url, { name: 'x'.repeat(100) })).status).toBe(200);
});

test("the owner deletes a board, and it is gone from everyone's My boards", async () => {
  const board = await newBoard();
  const other = await create(board.owner, '/api/boards', { name: 'Kept' });

  const answer = await board.owner.request('DELETE', board.url);

  expect(answer.status).toBe(204);
  expect(answer.body).toBeUndefined();
  expect((await board.owner.request('GET', '/api/boards')).body).toEqual([other]);
  expect((await board.bo.request('GET', '/api/boards')).body).toEqual([]);
  for (const by of [board.owner, board.bo]) {
    expect((await by.request('GET', board.url)).status).toBe(404);
    expect((await by.request('PATCH', `/api/lists/${board.lists.todo}`, { name: 'x' })).status).toBe(404);
    expect((await by.request('PATCH', `/api/cards/${board.cards.a}`, { title: 'x' })).status).toBe(404);
  }
});

test('a member who is not the owner gets 403 on renaming or deleting a board', async () => {
  const board = await newBoard();
  for (const [method, body] of [['PATCH', { name: 'Mine now' }], ['DELETE', undefined]] as const) {
    const answer = await board.bo.request(method, board.url, body);
    expect(answer.status, method).toBe(403);
    expect(answer.body).toEqual({ error: 'only the owner can do that' });
  }
  expect((await board.owner.request('GET', board.url)).body.name).toBe('Shared');
});

test('outsiders get 404 and the signed-out 401 on managing lists and boards', async () => {
  const board = await newBoard();
  const eve = await newUser('Eve');
  const signedOut = client(testApp);

  for (const [method, url, body] of [
    ['PATCH', `/api/lists/${board.lists.todo}`, { name: 'x' }],
    ['PATCH', `/api/lists/${board.lists.todo}`, { position: 2 }],
    ['DELETE', `/api/lists/${board.lists.todo}`, undefined],
    ['PATCH', board.url, { name: 'x' }],
    ['DELETE', board.url, undefined],
  ] as const) {
    const outsider = await eve.request(method, url, body);
    expect(outsider.status, `${method} ${url}`).toBe(404);
    expect(outsider.body).toEqual({ error: url.includes('lists') ? 'list not found' : 'board not found' });
    expect((await signedOut.request(method, url, body)).status, `${method} ${url}`).toBe(401);
  }
  expect((await board.owner.request('GET', board.url)).body.name).toBe('Shared');
  expect(await board.layout()).toEqual(['todo:ab', 'doing:c', 'done:']);
});

test('managing a list or board that is gone or never was gets 404', async () => {
  const board = await newBoard();
  await board.owner.request('DELETE', `/api/lists/${board.lists.done}`);
  for (const id of [board.lists.done, '00000000-0000-0000-0000-000000000000', 'nonsense']) {
    expect((await board.owner.request('PATCH', `/api/lists/${id}`, { position: 0 })).status).toBe(404);
    expect((await board.owner.request('DELETE', `/api/lists/${id}`)).status).toBe(404);
  }
  for (const id of ['00000000-0000-0000-0000-000000000000', 'nonsense']) {
    expect((await board.owner.request('PATCH', `/api/boards/${id}`, { name: 'x' })).status).toBe(404);
    expect((await board.owner.request('DELETE', `/api/boards/${id}`)).status).toBe(404);
  }
  await board.owner.request('DELETE', board.url);
  expect((await board.owner.request('DELETE', board.url)).status).toBe(404);
});

/**
 * Holds the board while `send` sends requests, which queue up for it in the order sent, so that
 * each acts on a board the ones before it have changed since it found its way there.
 */
async function queuedBehindBoard(boardId: string, send: ((() => ReturnType<Client['request']>))[]) {
  return withDatabase(testApp, async (db) => {
    await db.query('begin');
    await db.query('select id from boards where id = $1 for update', [boardId]);
    const answers = [];
    for (const [i, request] of send.entries()) {
      answers.push(request());
      await lockAwaited(db, i + 1);
    }
    await db.query('commit');
    return Promise.all(answers);
  });
}

test('whatever waits for a list being deleted finds it gone', async () => {
  const board = await newBoard();
  const { owner, bo, lists, cards } = board;
  const list = `/api/lists/${lists.doing}`;

  const answers = await queuedBehindBoard(board.id, [
    () => owner.request('DELETE', list),
    () => bo.request('POST', `${list}/cards`, { title: 'Too late' }),
    () => bo.request('POST', `/api/cards/${cards.a}/move`, { listId: lists.doing, position: 0 }),
    () => bo.request('PATCH', `/api/cards/${cards.c}`, { title: 'Too late' }),
    () => bo.request('PATCH', list, { name: 'Too late' }),
    () => bo.request('DELETE', list),
  ]);

  expect(answers.map((answer) => answer.status)).toEqual([204, 404, 404, 404, 404, 404]);
  expect(await board.layout()).toEqual(['todo:ab', 'done:']);
});

test('a card added or moved into a list just before it is deleted goes with it', async () => {
  const board = await newBoard();
  const { owner, bo, lists, cards } = board;

  const answers = await queuedBehindBoard(board.id, [
    () => bo.request('POST', `/api/lists/${lists.doing}/cards`, { title: 'Just in time' }),
    () => bo.request('POST', `/api/cards/${cards.a}/move`, { listId: lists.doing, position: 0 }),
    () => owner.request('DELETE', `/api/lists/${lists.doing}`),
  ]);

  expect(answers.map((answer) => answer.status)).toEqual([201, 200, 204]);
  expect(await board.layout()).toEqual(['todo:b', 'done:']);
});

test('whatever waits for a board being deleted finds it gone', async () => {
  const board = await newBoard();
  const { owner, bo, url, lists, cards } = board;
  const eve = await newUser('Eve');

  const answers = await queuedBehindBoard(board.id, [
    () => owner.request('DELETE', url),
    () => bo.request('POST', `${url}/lists`, { name: 'Too late' }),
    () => bo.request('POST', `/api/lists/${lists.todo}/cards`, { title: 'Too late' }),
    () => bo.request('POST', `/api/cards/${cards.a}/move`, { listId: lists.done, position: 0 }),
    () => bo.request('PATCH', `/api/cards/${cards.a}`, { title: 'Too late' }),
    () => bo.request('PATCH', `/api/lists/${lists.todo}`, { position: 1 }),
    () => owner.request('POST', `${url}/members`, { email: eve.user.email }),
    () => owner.request('PATCH', url, { name: 'Too late' }),
    () => owner.request('DELETE', url),
  ]);

  expect(answers.map((answer) => answer.status)).toEqual([204, ...Array(8).fill(404)]);
  expect((await eve.request('GET', '/api/boards')).body).toEqual([]);
});

test('names and titles are measured after surrounding spaces are dropped', async () => {
  const board = await newBoard();
  const padded = (length: number) => `  ${'x'.repeat(length)}\n `;
  const list = `/api/lists/${board.lists.todo}`;
  const card = `/api/cards/${board.cards.a}`;
  const signup = (length: number) =>
    client(testApp).request('POST', '/api/signup', { name: padded(length), email: `padded${length}@example.com`, password: 'correct horse' });

  for (const [method, url, field, max] of [
    ['POST', '/api/boards', 'name', 100],
    ['PATCH', board.url, 'name', 100],
    ['POST', `${board.url}/lists`, 'name', 100],
    ['PATCH', list, 'name', 100],
    ['POST', `${list}/cards`, 'title', 500],
    ['PATCH', card, 'title', 500],
  ] as const) {
    const fits = await board.owner.request(method, url, { [field]: padded(max) });
    expect(fits.status, `${method} ${url}`).toBeLessThan(300);
    expect(fits.body[field]).toBe('x'.repeat(max));
    expect((await board.owner.request(method, url, { [field]: padded(max + 1) })).status, `${method} ${url}`).toBe(400);
  }
  expect((await signup(100)).body.name).toBe('x'.repeat(100));
  expect((await signup(101)).status).toBe(400);
});

test('a board name of 100 characters is counted in code points', async () => {
  const board = await newBoard();
  expect((await board.owner.request('PATCH', board.url, { name: '🙂'.repeat(100) })).status).toBe(200);
  expect((await board.owner.request('PATCH', board.url, { name: '🙂'.repeat(101) })).status).toBe(400);
});

test('a removed member can no longer rename, move or delete a list', async () => {
  const board = await newBoard();
  await board.owner.request('DELETE', `${board.url}/members/${board.bo.user.id}`);
  const list = `/api/lists/${board.lists.todo}`;

  for (const [method, body] of [['PATCH', { name: 'x' }], ['PATCH', { position: 2 }], ['DELETE', undefined]] as const) {
    const answer = await board.bo.request(method, list, body);
    expect(answer.status, method).toBe(404);
    expect(answer.body).toEqual({ error: 'list not found' });
  }
  expect(await board.layout()).toEqual(['todo:ab', 'doing:c', 'done:']);
});

test("a member's list changes waiting behind their removal are refused", async () => {
  const board = await newBoard();
  const list = `/api/lists/${board.lists.todo}`;

  const answers = await queuedBehindBoard(board.id, [
    () => board.owner.request('DELETE', `${board.url}/members/${board.bo.user.id}`),
    () => board.bo.request('PATCH', list, { name: 'x' }),
    () => board.bo.request('PATCH', list, { position: 2 }),
    () => board.bo.request('DELETE', list),
  ]);

  expect(answers.map((answer) => answer.status)).toEqual([204, 404, 404, 404]);
  expect(await board.layout()).toEqual(['todo:ab', 'doing:c', 'done:']);
});

test('a card moved out of a list just before it is deleted stays', async () => {
  const board = await newBoard();
  const { owner, bo, lists, cards } = board;

  const answers = await queuedBehindBoard(board.id, [
    () => bo.request('POST', `/api/cards/${cards.a}/move`, { listId: lists.done, position: 0 }),
    () => owner.request('DELETE', `/api/lists/${lists.todo}`),
  ]);

  expect(answers.map((answer) => answer.status)).toEqual([200, 204]);
  expect(await board.layout()).toEqual(['doing:c', 'done:a']);
});
