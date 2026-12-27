import { afterAll, afterEach, beforeAll, describe, expect, test } from 'vitest';
import { startServer, type RunningServer } from '../../src/server/server.js';
import { createTestDatabase } from '../database.js';
import { addCards, newBoard, readBoard, titles } from './board.js';
import { client, signedUp, type Client } from './client.js';
import { databaseProxy } from './proxy.js';

let db: Awaited<ReturnType<typeof createTestDatabase>>;
let server: RunningServer;

beforeAll(async () => {
  db = await createTestDatabase();
  server = await startServer({ databaseUrl: db.url, port: 0 });
  await server.ready;
});
afterAll(async () => {
  await server.close();
  await db.drop();
});

const patch = (http: Client, path: string, body?: unknown) => http.request('PATCH', path, body);
const remove = (http: Client, path: string) => http.request('DELETE', path);

/** Resolves when this many statements in the database are waiting for a lock. */
const waiting = (count: number) =>
  expect
    .poll(async () => {
      const { rows } = await db.sql(
        `SELECT count(*)::int AS count FROM pg_stat_activity
          WHERE datname = current_database() AND wait_event_type = 'Lock'`,
      );
      return rows[0].count;
    })
    .toBe(count);

/** Ada's board with lists A, B, C, with Bob as a member and Eve not. */
async function setup(baseUrl = server.url) {
  const owner = await signedUp(baseUrl, 'Ada');
  const bob = await signedUp(baseUrl, 'Bob');
  const eve = await signedUp(baseUrl, 'Eve');
  const board = await newBoard(owner, ['A', 'B', 'C']);
  await owner.post(`/api/boards/${board.id}/members`, { email: bob.user.email });
  const [a, b, c] = board.lists.map((list) => ({ ...list, path: `/api/lists/${list.id}` }));
  return { owner, bob, eve, board, path: `/api/boards/${board.id}`, a: a!, b: b!, c: c! };
}

/** The lists as `name position`, in order. */
const lists = async (http: Client, boardId: string) =>
  (await readBoard(http, boardId)).lists.map((list) => `${list.name} ${list.position}`);

describe('renaming a board', () => {
  test('by any member, trimmed, is what everyone reads', async () => {
    const { owner, bob, board, path } = await setup();
    const res = await patch(bob, path, { name: '  Plans  ' });
    expect([res.status, res.body]).toEqual([200, { id: board.id, name: 'Plans', ownerId: owner.user.id }]);
    expect((await readBoard(owner, board.id)).name).toBe('Plans');
    expect((await owner.get('/api/boards')).body[0].name).toBe('Plans');
  });

  test('takes a name of one letter, and refuses an empty one', async () => {
    const { owner, board, path } = await setup();
    expect((await patch(owner, path, { name: 'x' })).status).toBe(200);
    for (const body of [{}, { name: '' }, { name: '   ' }, { name: 7 }, { name: 'a\u0000b' }]) {
      const res = await patch(owner, path, body);
      expect([body, res.status, res.body]).toEqual([body, 400, { error: 'Enter a name for the board.' }]);
    }
    expect((await readBoard(owner, board.id)).name).toBe('x');
  });
});

describe('deleting a board', () => {
  test('by the owner removes it and everything on it, and a second time does no harm', async () => {
    const { owner, bob, path, a } = await setup();
    const [card] = await addCards(owner, a.id, ['One']);
    const other = await newBoard(owner);
    expect((await remove(owner, path)).status).toBe(204);
    for (const http of [owner, bob]) {
      for (const res of [
        await http.get(path),
        await patch(http, `/api/cards/${card!.id}`, { title: 'x' }),
        await patch(http, a.path, { name: 'x' }),
      ]) {
        expect(res.status).toBe(404);
      }
    }
    expect((await owner.get('/api/boards')).body.map((each: { id: string }) => each.id)).toEqual([other.id]);
    const again = await remove(owner, path);
    expect([again.status, again.body]).toEqual([404, { error: 'Board not found.' }]);
    expect(await lists(owner, other.id)).toEqual(['To do 0', 'Done 1']);
  });

  test('by another member answers 403 and removes nothing', async () => {
    const { bob, board, path } = await setup();
    const res = await remove(bob, path);
    expect([res.status, res.body]).toEqual([403, { error: 'Only the owner of the board can do that.' }]);
    expect((await readBoard(bob, board.id)).lists).toHaveLength(3);
  });

  test('twice at once deletes it once', async () => {
    const { owner, path } = await setup();
    const both = await Promise.all([remove(owner, path), remove(owner, path)]);
    expect(both.map((res) => res.status).sort()).toEqual([204, 404]);
  });

  test('while a card is being added: the card gets 404', async () => {
    const { owner, bob, board, path, a } = await setup();
    const holder = await db.session();
    try {
      await holder.query('BEGIN');
      await holder.query('SELECT 1 FROM boards WHERE id = $1 FOR UPDATE', [board.id]);
      const deletion = remove(owner, path);
      await waiting(1);
      const change = bob.post(`${a.path}/cards`, { title: 'Late' });
      await waiting(2);
      await holder.query('COMMIT');
      expect((await deletion).status).toBe(204);
      expect((await change).status).toBe(404);
    } finally {
      await holder.end();
    }
  });
});

describe('changing a list', () => {
  test('renames it, trimmed, and leaves it in place', async () => {
    const { owner, bob, board, b } = await setup();
    const res = await patch(bob, b.path, { name: '  Doing ' });
    expect([res.status, res.body]).toEqual([200, { id: b.id, name: 'Doing', position: 1 }]);
    expect(await lists(owner, board.id)).toEqual(['A 0', 'Doing 1', 'C 2']);
  });

  test.each([
    ['A', 0, ['A 0', 'B 1', 'C 2']],
    ['A', 1, ['B 0', 'A 1', 'C 2']],
    ['A', 2, ['B 0', 'C 1', 'A 2']],
    ['C', 0, ['C 0', 'A 1', 'B 2']],
    // Past the end means last.
    ['A', 3, ['B 0', 'C 1', 'A 2']],
    ['A', 1e20, ['B 0', 'C 1', 'A 2']],
  ])('moves %s to position %d, with its cards', async (name, position, expected) => {
    const all = await setup();
    const moved = { A: all.a, C: all.c }[name as 'A' | 'C'];
    await addCards(all.owner, moved.id, ['One']);
    const res = await patch(all.bob, moved.path, { position });
    expect([res.status, res.body.position]).toEqual([200, Math.min(position, 2)]);
    expect(await lists(all.owner, all.board.id)).toEqual(expected);
    const read = await readBoard(all.owner, all.board.id);
    expect(read.lists.find((list) => list.name === name)!.cards.map((card) => card.title)).toEqual(['One']);
  });

  test('takes a name and a position together, and neither changes nothing', async () => {
    const { owner, board, a } = await setup();
    expect((await patch(owner, a.path, { name: 'Z', position: 2 })).body).toEqual({ id: a.id, name: 'Z', position: 2 });
    expect((await patch(owner, a.path, {})).body).toEqual({ id: a.id, name: 'Z', position: 2 });
    expect(await lists(owner, board.id)).toEqual(['B 0', 'C 1', 'Z 2']);
  });

  test.each([
    [{ name: '' }, 'Enter a name for the list.'],
    [{ name: ' ', position: 2 }, 'Enter a name for the list.'],
    [{ name: null }, 'Enter a name for the list.'],
    [{ position: -1 }, 'A position is a whole number, 0 or more.'],
    [{ position: 0.5 }, 'A position is a whole number, 0 or more.'],
    [{ position: '1' }, 'A position is a whole number, 0 or more.'],
    [{ position: null }, 'A position is a whole number, 0 or more.'],
    [{ name: 'Z', position: -1 }, 'A position is a whole number, 0 or more.'],
  ])('refuses %j and changes nothing', async (body, error) => {
    const { owner, board, a } = await setup();
    const res = await patch(owner, a.path, body);
    expect([res.status, res.body]).toEqual([400, { error }]);
    expect(await lists(owner, board.id)).toEqual(['A 0', 'B 1', 'C 2']);
  });
});

describe('deleting a list', () => {
  test('removes it with its cards, closes the gap, and a second time does no harm', async () => {
    const { owner, bob, board, a, b } = await setup();
    const [card] = await addCards(owner, b.id, ['Gone']);
    await addCards(owner, a.id, ['Kept']);
    expect((await remove(bob, b.path)).status).toBe(204);
    expect(await lists(owner, board.id)).toEqual(['A 0', 'C 1']);
    expect((await owner.get(`/api/cards/${card!.id}`)).status).toBe(404);
    expect(await titles(owner, board.id)).toEqual([['Kept'], []]);
    const again = await remove(bob, b.path);
    expect([again.status, again.body]).toEqual([404, { error: 'List not found.' }]);
    expect(await lists(owner, board.id)).toEqual(['A 0', 'C 1']);
  });

  test('keeps a card that was moved out of it first', async () => {
    const { owner, board, a, b } = await setup();
    const [card] = await addCards(owner, a.id, ['Moved']);
    await owner.post(`/api/cards/${card!.id}/move`, { listId: b.id, position: 0 });
    await remove(owner, a.path);
    expect(await titles(owner, board.id)).toEqual([['Moved'], []]);
  });
});

describe('reorders, additions, deletions and renames at once', () => {
  test('leave the positions 0, 1, 2…', async () => {
    const { owner, bob, board, path, a, b, c } = await setup();
    for (let round = 0; round < 3; round++) {
      const added = await owner.post(`${path}/lists`, { name: `X${round}` });
      const results = await Promise.all([
        patch(owner, a.path, { position: 2 }),
        patch(bob, b.path, { position: 0 }),
        patch(bob, c.path, { name: `C${round}`, position: 9 }),
        owner.post(`${path}/lists`, { name: `Y${round}` }),
        bob.post(`${path}/lists`, { name: `Z${round}` }),
        remove(bob, `/api/lists/${added.body.id}`),
        patch(owner, path, { name: 'Busy' }),
      ]);
      expect(results.map((res) => res.status)).toEqual([200, 200, 200, 201, 201, 204, 200]);
      const read = await readBoard(owner, board.id);
      expect(read.lists.map((list) => list.position)).toEqual(read.lists.map((_, index) => index));
    }
  });

  test.each(['reorder', 'rename', 'deletion'])('a %s waiting behind the deletion of the list gets 404', async (kind) => {
    const { owner, bob, board, a } = await setup();
    const holder = await db.session();
    try {
      await holder.query('BEGIN');
      await holder.query('SELECT 1 FROM boards WHERE id = $1 FOR UPDATE', [board.id]);
      const deletion = remove(owner, a.path);
      await waiting(1);
      const late =
        kind === 'deletion' ? remove(bob, a.path) : patch(bob, a.path, kind === 'rename' ? { name: 'x' } : { position: 2 });
      await waiting(2);
      await holder.query('COMMIT');
      expect((await deletion).status).toBe(204);
      expect((await late).status).toBe(404);
    } finally {
      await holder.end();
    }
    expect(await lists(owner, board.id)).toEqual(['B 0', 'C 1']);
  });

  test('a member removed while their change waits gets 404 and changes nothing', async () => {
    const { owner, bob, board, path, a } = await setup();
    const holder = await db.session();
    try {
      await holder.query('BEGIN');
      await holder.query('SELECT 1 FROM boards WHERE id = $1 FOR UPDATE', [board.id]);
      const removal = remove(owner, `${path}/members/${bob.user.id}`);
      await waiting(1);
      const changes = [patch(bob, path, { name: 'x' }), patch(bob, a.path, { position: 2 }), remove(bob, a.path)];
      await waiting(4);
      await holder.query('COMMIT');
      expect((await removal).status).toBe(204);
      expect((await Promise.all(changes)).map((res) => res.status)).toEqual([404, 404, 404]);
    } finally {
      await holder.end();
    }
    expect((await readBoard(owner, board.id)).name).toBe('Work');
    expect(await lists(owner, board.id)).toEqual(['A 0', 'B 1', 'C 2']);
  });
});

describe('who may manage', () => {
  test('a user who is not a member gets 404 and no session 401, whatever the body', async () => {
    const { owner, eve, board, path, a } = await setup();
    for (const [who, status] of [[eve, 404], [client(server.url), 401]] as const) {
      for (const res of [
        await patch(who, path, { name: 'x' }),
        await patch(who, path, {}),
        await remove(who, path),
        await patch(who, a.path, { name: 'x' }),
        await patch(who, a.path, { position: -1 }),
        await remove(who, a.path),
      ]) {
        expect(res.status).toBe(status);
      }
    }
    expect((await readBoard(owner, board.id)).name).toBe('Work');
    expect(await lists(owner, board.id)).toEqual(['A 0', 'B 1', 'C 2']);
  });

  test('something that is not there answers 404', async () => {
    const { owner } = await setup();
    for (const id of ['00000000-0000-0000-0000-000000000000', 'nonsense']) {
      for (const res of [
        await patch(owner, `/api/boards/${id}`, { name: 'x' }),
        await remove(owner, `/api/boards/${id}`),
        await patch(owner, `/api/lists/${id}`, { name: 'x' }),
        await remove(owner, `/api/lists/${id}`),
      ]) {
        expect(res.status).toBe(404);
      }
    }
  });
});

describe('when the database fails', () => {
  let proxy: Awaited<ReturnType<typeof databaseProxy>>;
  let behindProxy: RunningServer;

  beforeAll(async () => {
    proxy = await databaseProxy(db.url);
    behindProxy = await startServer({ databaseUrl: proxy.url, port: 0 });
    await behindProxy.ready;
  });
  afterEach(() => proxy.up());
  afterAll(async () => {
    await behindProxy.close();
    await proxy.close();
  });

  const back = (http: Client) =>
    expect.poll(async () => (await http.get('/api/me')).status, { timeout: 15_000, interval: 200 }).toBe(200);

  type All = Awaited<ReturnType<typeof setup>>;
  const start = ['Work', 'A 0', 'B 1', 'C 2'];
  const cases = [
    {
      what: 'a board rename',
      send: ({ owner, path }: All) => patch(owner, path, { name: 'New' }),
      query: 'UPDATE boards SET name',
      table: 'boards',
      event: 'UPDATE',
      after: ['New', 'A 0', 'B 1', 'C 2'],
      again: 200,
    },
    {
      what: 'a board deletion',
      send: ({ owner, path }: All) => remove(owner, path),
      query: 'DELETE FROM boards',
      table: 'boards',
      event: 'DELETE',
      after: ['gone'],
      again: 404,
    },
    {
      what: 'a reorder',
      send: ({ owner, a }: All) => patch(owner, a.path, { name: 'Z', position: 2 }),
      query: 'UPDATE lists SET name',
      table: 'lists',
      event: 'UPDATE',
      after: ['Work', 'B 0', 'C 1', 'Z 2'],
      again: 200,
    },
    {
      what: 'a list deletion',
      send: ({ owner, a }: All) => remove(owner, a.path),
      query: 'UPDATE lists SET position',
      table: 'lists',
      event: 'DELETE',
      after: ['Work', 'B 0', 'C 1'],
      again: 404,
    },
  ];

  async function state({ owner, path }: All) {
    const res = await owner.get(path);
    if (res.status === 404) return ['gone'];
    return [res.body.name, ...res.body.lists.map((list: { name: string; position: number }) => `${list.name} ${list.position}`)];
  }

  describe.each(cases)('during $what', ({ send, query, table, event, after, again }) => {
    test.each([query, 'COMMIT'])('a connection that drops before %s writes nothing', async (text) => {
      const all = await setup(behindProxy.url);
      proxy.cutBefore(text);
      const res = await send(all);
      expect(proxy.waitingToCut).toBe(false);
      expect([res.status, res.body]).toEqual([503, { error: expect.any(String) }]);
      await back(all.owner);
      expect(await state(all)).toEqual(start);
      expect((await send(all)).status).toBeLessThan(300);
      expect(await state(all)).toEqual(after);
    });

    test.each(['drop', 'silence'] as const)('a lost COMMIT reply (%s) makes a retry harmless', async (how) => {
      const all = await setup(behindProxy.url);
      proxy.loseReplyTo('COMMIT', how);
      const res = await send(all);
      expect(proxy.waitingToCut).toBe(false);
      expect(res.status).toBe(503);
      proxy.up();
      await back(all.owner);
      expect(await state(all)).toEqual(after);
      expect((await send(all)).status).toBe(again);
      expect(await state(all)).toEqual(after);
    });

    test('a database that never answers gets an error after 5 seconds', async () => {
      const all = await setup(behindProxy.url);
      proxy.silent();
      const started = Date.now();
      const res = await send(all);
      expect(Date.now() - started).toBeLessThan(7_000);
      expect([res.status, res.body]).toEqual([503, { error: expect.any(String) }]);
      proxy.up();
      await back(all.owner);
      expect(await state(all)).toEqual(start);
    });

    test('a database error answers 500 and writes nothing', async () => {
      const all = await setup(behindProxy.url);
      await db.sql(`CREATE FUNCTION fault() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'boom'; END $$`);
      // At commit, when the rest of the work is done.
      await db.sql(`CREATE CONSTRAINT TRIGGER fault AFTER ${event} ON ${table}
        DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION fault()`);
      try {
        const res = await send(all);
        expect([res.status, res.body]).toEqual([500, { error: 'Something went wrong on the server.' }]);
        expect(await state(all)).toEqual(start);
      } finally {
        await db.sql(`DROP TRIGGER fault ON ${table}`);
        await db.sql('DROP FUNCTION fault');
      }
    });
  });
});
