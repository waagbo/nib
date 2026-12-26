import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { query, testDatabaseUrl } from '../database.js';
import { boardWith, signedUp, startApp, type Visitor } from './helpers.js';

let app: Awaited<ReturnType<typeof startApp>>;
beforeAll(async () => {
  app = await startApp();
});
afterAll(() => app.close());

/** A board of Ada with Grace as a member, and Eve who is not one. */
async function sharedBoard(lists: Record<string, string[]> = {}) {
  const ada = await signedUp(app.url);
  const grace = await signedUp(app.url, 'Grace');
  const eve = await signedUp(app.url, 'Eve');
  const board = await boardWith(ada, lists);
  expect((await ada.send('POST', `/api/boards/${board.id}/members`, { email: grace.email })).status).toBe(201);
  return { ada, grace, eve, board };
}

const nameOf = async (member: Visitor, boardId: number) => (await member.send('GET', `/api/boards/${boardId}`)).body.name;

describe('renaming a board', () => {
  it('gives the owner the board with its new, trimmed name, which members see', async () => {
    const { ada, grace, board } = await sharedBoard();
    const answer = await ada.send('PATCH', `/api/boards/${board.id}`, { name: ' Release ' });
    expect(answer).toMatchObject({ status: 200 });
    expect(answer.body).toEqual({ id: board.id, name: 'Release', ownerId: ada.id });
    expect(await nameOf(grace, board.id)).toBe('Release');
  });

  it('is refused to a member with 403, and to anyone else with 404', async () => {
    const { ada, grace, eve, board } = await sharedBoard();
    const rename = (by: Visitor) => by.send('PATCH', `/api/boards/${board.id}`, { name: 'Mine' });
    expect(await rename(grace)).toMatchObject({ status: 403, body: { error: 'Only the owner can rename the board' } });
    expect((await rename(eve)).status).toBe(404);
    expect(await nameOf(ada, board.id)).toBe('Work');
  });

  it('takes a name of 100 characters, and no more', async () => {
    const { ada, board } = await sharedBoard();
    const rename = async (name: string) => (await ada.send('PATCH', `/api/boards/${board.id}`, { name })).status;
    expect(await rename('😀'.repeat(100))).toBe(200);
    expect(await rename('n'.repeat(101))).toBe(400);
    expect(await nameOf(ada, board.id)).toBe('😀'.repeat(100));
  });

  it.each([{}, { name: '  ' }, { name: 5 }, { name: null }, { name: 'a\u0000b' }])('refuses the body %j', async (body) => {
    const { ada, board } = await sharedBoard();
    const answer = await ada.send('PATCH', `/api/boards/${board.id}`, body);
    expect(answer).toMatchObject({ status: 400, body: { error: expect.any(String) } });
    expect(await nameOf(ada, board.id)).toBe('Work');
  });
});

describe('deleting a board', () => {
  it('removes it with its members, lists and cards, for everyone', async () => {
    const { ada, grace, board } = await sharedBoard({ 'To do': ['a'], Done: [] });
    const other = await boardWith(ada, { 'To do': ['kept'] });

    expect(await ada.send('DELETE', `/api/boards/${board.id}`)).toMatchObject({ status: 204, body: undefined });

    for (const user of [ada, grace]) expect((await user.send('GET', `/api/boards/${board.id}`)).status).toBe(404);
    expect((await grace.send('GET', '/api/boards')).body).toEqual([]);
    expect((await ada.send('GET', '/api/boards')).body.map((each: { id: number }) => each.id)).toEqual([other.id]);
    const gone = [
      await ada.send('DELETE', `/api/boards/${board.id}`),
      await ada.send('PATCH', `/api/boards/${board.id}`, { name: 'x' }),
      await grace.send('POST', `/api/boards/${board.id}/lists`, { name: 'x' }),
      await grace.send('POST', `/api/lists/${board.lists[0]}/cards`, { title: 'x' }),
      await grace.send('PATCH', `/api/cards/${board.cards.a}`, { title: 'x' }),
    ];
    expect(gone.map((answer) => answer.status)).toEqual([404, 404, 404, 404, 404]);
    const [left] = await query(
      testDatabaseUrl,
      `SELECT (SELECT count(*)::int FROM lists WHERE board_id = $1) AS lists,
              (SELECT count(*)::int FROM cards WHERE id = $2) AS cards`,
      [board.id, board.cards.a],
    );
    expect(left).toEqual({ lists: 0, cards: 0 });
  });

  it('is refused to a member with 403, and to anyone else with 404', async () => {
    const { ada, grace, eve, board } = await sharedBoard();
    const answer = await grace.send('DELETE', `/api/boards/${board.id}`);
    expect(answer).toMatchObject({ status: 403, body: { error: 'Only the owner can delete the board' } });
    expect((await eve.send('DELETE', `/api/boards/${board.id}`)).status).toBe(404);
    expect(await nameOf(ada, board.id)).toBe('Work');
  });
});

/** The names of the lists, as the server has them, after checking that no position is missing or doubled. */
async function listsOn(member: Visitor, boardId: number): Promise<string[]> {
  const { body } = await member.send('GET', `/api/boards/${boardId}`);
  const lists: { name: string; position: number }[] = body.lists;
  expect(lists.map((list) => list.position)).toEqual(lists.map((_, index) => index));
  return lists.map((list) => list.name);
}

const THREE = { a: ['a1', 'a2'], b: [], c: ['c1'] };

describe('renaming a list', () => {
  it('can be done by any member, and answers the list', async () => {
    const { ada, grace, board } = await sharedBoard(THREE);
    const answer = await grace.send('PATCH', `/api/lists/${board.lists[1]}`, { name: ' Doing ' });
    expect(answer.status).toBe(200);
    expect(answer.body).toEqual({ id: board.lists[1], name: 'Doing', position: 1 });
    expect(await listsOn(ada, board.id)).toEqual(['a', 'Doing', 'c']);
  });

  it('takes a name of 100 characters, and no more', async () => {
    const { ada, board } = await sharedBoard(THREE);
    const rename = async (name: string) => (await ada.send('PATCH', `/api/lists/${board.lists[0]}`, { name })).status;
    expect(await rename('😀'.repeat(100))).toBe(200);
    expect(await rename('n'.repeat(101))).toBe(400);
    expect((await listsOn(ada, board.id))[0]).toBe('😀'.repeat(100));
  });

  it.each([{ name: '  ' }, { name: 5 }, { name: null }, { name: 'a\u0000b' }])('refuses the body %j', async (body) => {
    const { ada, board } = await sharedBoard(THREE);
    expect((await ada.send('PATCH', `/api/lists/${board.lists[0]}`, body)).status).toBe(400);
    expect(await listsOn(ada, board.id)).toEqual(['a', 'b', 'c']);
  });
});

describe('moving a list', () => {
  it.each([
    ['to the end', 'a', 2, ['b', 'c', 'a']],
    ['to the start', 'c', 0, ['c', 'a', 'b']],
    ['one up', 'a', 1, ['b', 'a', 'c']],
    ['to where it is', 'b', 1, ['a', 'b', 'c']],
    ['one past the end', 'a', 3, ['b', 'c', 'a']],
    ['far past the end', 'b', 1e12, ['a', 'c', 'b']],
  ])('%s', async (_, name, position, expected) => {
    const { grace, board } = await sharedBoard(THREE);
    const id = board.lists['abc'.indexOf(name)];
    const answer = await grace.send('PATCH', `/api/lists/${id}`, { position });
    expect(answer).toMatchObject({ status: 200, body: { id, name, position: expected.indexOf(name) } });
    expect(await listsOn(grace, board.id)).toEqual(expected);
    // The cards stay with their list.
    const { body } = await grace.send('GET', `/api/boards/${board.id}`);
    const titles = Object.fromEntries(
      body.lists.map((list: { name: string; cards: { title: string }[] }) => [list.name, list.cards.map((c) => c.title)]),
    );
    expect(titles).toEqual(THREE);
  });

  it('renames and moves in one request', async () => {
    const { ada, board } = await sharedBoard(THREE);
    const answer = await ada.send('PATCH', `/api/lists/${board.lists[2]}`, { name: 'first', position: 0 });
    expect(answer.body).toEqual({ id: board.lists[2], name: 'first', position: 0 });
    expect(await listsOn(ada, board.id)).toEqual(['first', 'a', 'b']);
  });

  it.each([{ position: -1 }, { position: 0.5 }, { position: '0' }, { position: null }, { name: 'x', position: -1 }])(
    'refuses the body %j, and changes nothing',
    async (body) => {
      const { ada, board } = await sharedBoard(THREE);
      const answer = await ada.send('PATCH', `/api/lists/${board.lists[2]}`, body);
      expect(answer).toMatchObject({ status: 400, body: { error: expect.any(String) } });
      expect(await listsOn(ada, board.id)).toEqual(['a', 'b', 'c']);
    },
  );

  it('leaves no gaps or duplicates when lists are moved, added and deleted at once', async () => {
    const names = Array.from({ length: 8 }, (_, i) => `l${i}`);
    const { ada, grace, board } = await sharedBoard(Object.fromEntries(names.map((name) => [name, []])));
    const answers = await Promise.all([
      ...board.lists.slice(0, 6).map((id, i) => ada.send('PATCH', `/api/lists/${id}`, { position: (i * 5) % 7 })),
      ...board.lists.slice(6).map((id) => grace.send('DELETE', `/api/lists/${id}`)),
      grace.send('POST', `/api/boards/${board.id}/lists`, { name: 'new' }),
    ]);
    expect(answers.map((answer) => answer.status)).toEqual([...Array(6).fill(200), 204, 204, 201]);
    expect((await listsOn(ada, board.id)).sort()).toEqual([...names.slice(0, 6), 'new'].sort());
  });
});

describe('deleting a list', () => {
  it('can be done by any member, deletes its cards, and closes the gap', async () => {
    const { ada, grace, board } = await sharedBoard(THREE);
    expect(await grace.send('DELETE', `/api/lists/${board.lists[0]}`)).toMatchObject({ status: 204, body: undefined });
    expect(await listsOn(ada, board.id)).toEqual(['b', 'c']);
    expect((await ada.send('PATCH', `/api/cards/${board.cards.a1}`, { title: 'x' })).status).toBe(404);
    const [left] = await query(testDatabaseUrl, 'SELECT count(*)::int AS n FROM cards WHERE list_id = $1', [board.lists[0]]);
    expect(left.n).toBe(0);
  });

  it('gets 404 for everything done to a list that is gone', async () => {
    const { ada, board } = await sharedBoard(THREE);
    await ada.send('DELETE', `/api/lists/${board.lists[0]}`);
    const answers = [
      await ada.send('DELETE', `/api/lists/${board.lists[0]}`),
      await ada.send('PATCH', `/api/lists/${board.lists[0]}`, { name: 'x' }),
      await ada.send('POST', `/api/lists/${board.lists[0]}/cards`, { title: 'x' }),
    ];
    expect(answers.map((answer) => answer.status)).toEqual([404, 404, 404]);
  });
});

describe('a list, for a user who is not a member', () => {
  it('cannot be renamed, moved or deleted: 404', async () => {
    const { ada, eve, board } = await sharedBoard(THREE);
    const answers = [
      await eve.send('PATCH', `/api/lists/${board.lists[0]}`, { name: 'x' }),
      await eve.send('PATCH', `/api/lists/${board.lists[0]}`, { position: 2 }),
      await eve.send('PATCH', `/api/lists/${board.lists[0]}`, {}),
      await eve.send('DELETE', `/api/lists/${board.lists[0]}`),
    ];
    expect(answers.map((answer) => answer.status)).toEqual([404, 404, 404, 404]);
    expect(await listsOn(ada, board.id)).toEqual(['a', 'b', 'c']);
  });

  it.each(['999999999', '2147483647', '2147483648', 'abc', '-1'])('gets 404 for the list id %s', async (id) => {
    const ada = await signedUp(app.url);
    expect((await ada.send('PATCH', `/api/lists/${id}`, { name: 'x' })).status).toBe(404);
    expect((await ada.send('DELETE', `/api/lists/${id}`)).status).toBe(404);
  });
});
