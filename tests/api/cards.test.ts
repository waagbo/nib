import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'vitest';
import { startServer, type RunningServer } from '../../src/server/server.js';
import { createTestDatabase } from '../database.js';
import { addCards, newBoard, positions, readBoard, titles } from './board.js';
import { client, signedUp, type Client } from './client.js';
import type { Card } from '../../src/shared/api.js';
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

const patch = (http: Client, id: string, body: unknown) => http.request('PATCH', `/api/cards/${id}`, body);
const remove = (http: Client, id: string) => http.request('DELETE', `/api/cards/${id}`);
const read = (http: Client, id: string) => http.get(`/api/cards/${id}`);

/** A board of Ada's with cards A, B, C on the first list, and Bob, who is a member if asked. */
async function setup(url = server.url, { withBob = false } = {}) {
  const owner = await signedUp(url, 'Ada');
  const bob = await signedUp(url, 'Bob');
  const board = await newBoard(owner);
  const members = `/api/boards/${board.id}/members`;
  if (withBob) expect((await owner.post(members, { email: bob.user.email })).status).toBe(201);
  const cards = await addCards(owner, board.lists[0]!.id, ['A', 'B', 'C']);
  const [a, b, c] = cards;
  const removeBob = () => owner.request('DELETE', `${members}/${bob.user.id}`);
  return { owner, bob, board, members, a: a!, b: b!, c: c!, removeBob };
}

describe('changing a card', () => {
  test('changes only the fields sent', async () => {
    const { owner, a } = await setup(server.url, { withBob: false });
    const all = { title: 'New', description: 'Text\nmore', dueDate: '2027-03-01', assigneeId: owner.user.id };
    const res = await patch(owner, a.id, all);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ...a, ...all });

    let expected: Card = { ...a, ...all };
    for (const change of [{ title: 'Other' }, { description: '' }, { dueDate: null }, { assigneeId: null }, {}]) {
      const each = await patch(owner, a.id, change);
      expected = { ...expected, ...change };
      expect([each.status, each.body]).toEqual([200, expected]);
    }
    expect((await read(owner, a.id)).body).toEqual(expected);
  });

  test('ignores fields that are not the card’s to change this way', async () => {
    const { owner, board, a } = await setup();
    const res = await patch(owner, a.id, { listId: board.lists[1]!.id, position: 2, id: randomUUID() });
    expect([res.status, res.body]).toEqual([200, a]);
  });

  test('two changes of different fields at once are both kept', async () => {
    const { owner, a } = await setup();
    await Promise.all([patch(owner, a.id, { title: 'T' }), patch(owner, a.id, { description: 'D' })]);
    expect((await read(owner, a.id)).body).toEqual({ ...a, title: 'T', description: 'D' });
  });

  test('trims the title and leaves the description as typed', async () => {
    const { owner, a } = await setup();
    const res = await patch(owner, a.id, { title: '  T  ', description: '  d\n' });
    expect([res.body.title, res.body.description]).toEqual(['T', '  d\n']);
  });

  test.each(['0001-01-01', '2000-02-29', '2028-02-29', '2027-12-31', '9999-12-31'])('takes the date %s', async (dueDate) => {
    const { owner, a } = await setup();
    expect((await patch(owner, a.id, { dueDate })).body.dueDate).toBe(dueDate);
    expect((await read(owner, a.id)).body.dueDate).toBe(dueDate);
  });

  test.each([
    ['title', ''],
    ['title', '   '],
    ['title', null],
    ['title', 7],
    ['title', 'a\0b'],
    ['description', null],
    ['description', 'a\0b'],
    ['dueDate', '0000-12-31'],
    ['dueDate', '10000-01-01'],
    ['dueDate', '2027-02-29'],
    ['dueDate', '2100-02-29'],
    ['dueDate', '2027-04-31'],
    ['dueDate', '2027-13-01'],
    ['dueDate', '2027-00-10'],
    ['dueDate', '2027-01-00'],
    ['dueDate', '2027-3-1'],
    ['dueDate', '2027-03-01T00:00:00Z'],
    ['dueDate', 'tomorrow'],
    ['dueDate', ''],
    ['assigneeId', 'nobody'],
    ['assigneeId', ''],
    ['assigneeId', 7],
  ])('refuses %s %j, changing nothing, also when other fields are fine', async (name, value) => {
    const { owner, a } = await setup();
    const other = name === 'title' ? { description: 'no' } : { title: 'no' };
    const res = await patch(owner, a.id, { ...other, [name]: value });
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: expect.any(String) });
    expect((await read(owner, a.id)).body).toEqual(a);
  });

  test('refuses someone who is not a member as assignee', async () => {
    const { owner, bob, a } = await setup();
    for (const assigneeId of [bob.user.id, randomUUID()]) {
      const res = await patch(owner, a.id, { assigneeId, title: 'no' });
      expect([res.status, res.body]).toEqual([409, { error: 'That user is not a member of this board.' }]);
    }
    expect((await read(owner, a.id)).body).toEqual(a);
  });

  test('a member can be assigned, and removing them unassigns the card', async () => {
    const { owner, bob, a, removeBob } = await setup(server.url, { withBob: true });
    expect((await patch(owner, a.id, { assigneeId: bob.user.id })).body.assigneeId).toBe(bob.user.id);
    await removeBob();
    expect((await read(owner, a.id)).body.assigneeId).toBeNull();
  });
});

describe('adding a card with its fields', () => {
  test('takes the same optional fields', async () => {
    const { owner, board } = await setup();
    const fields = { description: 'D', dueDate: '2027-03-01', assigneeId: owner.user.id };
    const res = await owner.post(`/api/lists/${board.lists[1]!.id}/cards`, { title: ' T ', ...fields });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ title: 'T', ...fields, position: 0 });
    expect((await read(owner, res.body.id)).body).toEqual(res.body);
  });

  test.each([
    [{ description: 7 }, 400],
    [{ dueDate: '2027-02-29' }, 400],
    [{ assigneeId: 'x' }, 400],
    [{ assigneeId: '00000000-0000-0000-0000-000000000000' }, 409],
  ])('refuses %j and adds nothing', async (fields, status) => {
    const { owner, board } = await setup();
    const res = await owner.post(`/api/lists/${board.lists[1]!.id}/cards`, { title: 'T', ...fields });
    expect(res.status).toBe(status);
    expect((await titles(owner, board.id))[1]).toEqual([]);
  });

  test('a retry finds the card, also when its assignee has been removed since', async () => {
    const { owner, bob, board, removeBob } = await setup(server.url, { withBob: true });
    const path = `/api/lists/${board.lists[1]!.id}/cards`;
    const body = { id: randomUUID(), title: 'T', assigneeId: bob.user.id };
    await owner.post(path, body);
    await removeBob();
    const again = await owner.post(path, body);
    expect([again.status, again.body.assigneeId]).toEqual([201, null]);
    expect((await titles(owner, board.id))[1]).toEqual(['T']);
  });
});

describe('deleting a card', () => {
  test('leaves positions without gaps, and a repeat does no harm', async () => {
    const { owner, board, b } = await setup();
    expect((await remove(owner, b.id)).status).toBe(204);
    expect(await titles(owner, board.id)).toEqual([['A', 'C'], []]);
    expect(await positions(owner, board.id)).toEqual([[0, 1], []]);
    expect((await read(owner, b.id)).status).toBe(404);
    const again = await remove(owner, b.id);
    expect([again.status, again.body]).toEqual([404, { error: 'Card not found.' }]);
    expect(await titles(owner, board.id)).toEqual([['A', 'C'], []]);
  });

  test('twice at once removes one card', async () => {
    const { owner, board, a } = await setup();
    const both = await Promise.all([remove(owner, a.id), remove(owner, a.id)]);
    expect(both.map((res) => res.status).sort()).toEqual([204, 404]);
    expect(await positions(owner, board.id)).toEqual([[0, 1], []]);
  });

  test('at the same time as moves and changes leaves positions without gaps', async () => {
    const { owner, board, a, b, c } = await setup();
    const [first, second] = board.lists;
    const results = await Promise.all([
      remove(owner, b.id),
      owner.post(`/api/cards/${a.id}/move`, { listId: second!.id, position: 0 }),
      owner.post(`/api/cards/${c.id}/move`, { listId: first!.id, position: 0 }),
      patch(owner, b.id, { title: 'Late' }),
    ]);
    expect(results.slice(0, 3).map((res) => res.status)).toEqual([204, 200, 200]);
    expect([200, 404]).toContain(results[3]!.status);
    expect(await titles(owner, board.id)).toEqual([['C'], ['A']]);
    expect(await positions(owner, board.id)).toEqual([[0], [0]]);
  });
});

describe('who may read, change and delete a card', () => {
  test('a member may', async () => {
    const { bob, a } = await setup(server.url, { withBob: true });
    expect((await read(bob, a.id)).body).toEqual(a);
    expect((await patch(bob, a.id, { title: 'Bob’s' })).status).toBe(200);
    expect((await remove(bob, a.id)).status).toBe(204);
  });

  test('a user who is not a member gets 404, and no session gets 401', async () => {
    const { owner, bob, a } = await setup();
    for (const [who, status] of [[bob, 404], [client(server.url), 401]] as const) {
      for (const res of [await read(who, a.id), await patch(who, a.id, { title: 'x' }), await patch(who, a.id, { title: '' }), await remove(who, a.id)]) {
        expect(res.status).toBe(status);
      }
    }
    expect((await read(owner, a.id)).body).toEqual(a);
  });

  test('a card that is not there, or no id at all, is 404', async () => {
    const { owner } = await setup();
    for (const id of [randomUUID(), 'nonsense']) {
      for (const res of [await read(owner, id), await patch(owner, id, { title: 'x' }), await remove(owner, id)]) {
        expect([res.status, res.body]).toEqual([404, { error: 'Card not found.' }]);
      }
    }
  });
});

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

describe('assigning while the member is removed', () => {
  /** Sends the two requests so that they get the board in this order. */
  async function inTurn<A, B>(boardId: string, first: () => Promise<A>, second: () => Promise<B>) {
    const holder = await db.session();
    try {
      await holder.query('BEGIN');
      await holder.query('SELECT 1 FROM boards WHERE id = $1 FOR UPDATE', [boardId]);
      const one = first();
      await waiting(1);
      const two = second();
      await waiting(2);
      await holder.query('COMMIT');
      return [await one, await two] as const;
    } finally {
      await holder.end();
    }
  }

  test.each(['change', 'new card'])('after the removal it is refused (%s)', async (kind) => {
    const { owner, bob, board, a, removeBob } = await setup(server.url, { withBob: true });
    const assign = () =>
      kind === 'change'
        ? patch(owner, a.id, { assigneeId: bob.user.id })
        : owner.post(`/api/lists/${board.lists[1]!.id}/cards`, { title: 'T', assigneeId: bob.user.id });
    const [removal, assigned] = await inTurn(board.id, removeBob, assign);
    expect([removal.status, assigned.status]).toEqual([204, 409]);
    const after = await readBoard(owner, board.id);
    expect(after.lists.flatMap((list) => list.cards.map((card) => card.assigneeId))).toEqual([null, null, null]);
  });

  test('before the removal it is taken back by it', async () => {
    const { owner, bob, board, a, removeBob } = await setup(server.url, { withBob: true });
    const [assigned, removal] = await inTurn(board.id, () => patch(owner, a.id, { assigneeId: bob.user.id }), removeBob);
    expect([assigned.status, removal.status]).toEqual([200, 204]);
    expect((await read(owner, a.id)).body.assigneeId).toBeNull();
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

  const cases = [
    {
      what: 'a change',
      send: (all: Awaited<ReturnType<typeof setup>>) => patch(all.owner, all.a.id, { title: 'New' }),
      query: 'UPDATE cards SET',
      event: 'UPDATE',
      after: ['New', 'B', 'C'],
      done: 200,
      again: 200,
    },
    {
      what: 'a deletion',
      send: (all: Awaited<ReturnType<typeof setup>>) => remove(all.owner, all.a.id),
      query: 'UPDATE cards SET position',
      event: 'DELETE',
      after: ['B', 'C'],
      done: 204,
      again: 404,
    },
  ];

  describe.each(cases)('during $what', ({ send, query, event, after, done, again }) => {
    const before = ['A', 'B', 'C'];
    const firstList = async (all: Awaited<ReturnType<typeof setup>>) => (await titles(all.owner, all.board.id))[0];

    test.each([query, 'COMMIT'])('a connection that drops before %s writes nothing', async (text) => {
      const all = await setup(behindProxy.url);
      proxy.cutBefore(text);
      const res = await send(all);
      expect(proxy.waitingToCut).toBe(false);
      expect([res.status, res.body]).toEqual([503, { error: expect.any(String) }]);
      await back(all.owner);
      expect(await firstList(all)).toEqual(before);
      expect((await send(all)).status).toBe(done);
    });

    test.each(['drop', 'silence'] as const)('a lost COMMIT reply (%s) makes a retry harmless', async (how) => {
      const all = await setup(behindProxy.url);
      proxy.loseReplyTo('COMMIT', how);
      const res = await send(all);
      expect(proxy.waitingToCut).toBe(false);
      expect(res.status).toBe(503);
      proxy.up();
      await back(all.owner);
      expect(await firstList(all)).toEqual(after);
      expect((await send(all)).status).toBe(again);
      expect(await firstList(all)).toEqual(after);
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
      expect(await firstList(all)).toEqual(before);
    });

    test('a database error answers 500 and writes nothing', async () => {
      const all = await setup(behindProxy.url);
      await db.sql(`CREATE FUNCTION fault() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'boom'; END $$`);
      // At commit, when the rest of the work is done.
      await db.sql(`CREATE CONSTRAINT TRIGGER fault AFTER ${event} ON cards
        DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION fault()`);
      try {
        const res = await send(all);
        expect([res.status, res.body]).toEqual([500, { error: 'Something went wrong on the server.' }]);
        expect(await firstList(all)).toEqual(before);
      } finally {
        await db.sql('DROP TRIGGER fault ON cards');
        await db.sql('DROP FUNCTION fault');
      }
    });
  });
});
