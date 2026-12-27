import { afterAll, afterEach, beforeAll, describe, expect, test } from 'vitest';
import { startServer, type RunningServer } from '../../src/server/server.js';
import { createTestDatabase } from '../database.js';
import { newBoard, readBoard } from './board.js';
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

/** A board of Ada's, and Bob, who is not on it yet. */
async function setup() {
  const owner = await signedUp(server.url, 'Ada');
  const bob = await signedUp(server.url, 'Bob');
  const board = await newBoard(owner);
  const members = `/api/boards/${board.id}/members`;
  return { owner, bob, board, members };
}

const names = async (http: Parameters<typeof readBoard>[0], boardId: string) =>
  (await readBoard(http, boardId)).members.map((member) => member.name);

describe('inviting', () => {
  test('by email, ignoring case and surrounding spaces, adds the user at once', async () => {
    const { owner, bob, board, members } = await setup();
    const res = await owner.post(members, { email: ` ${bob.user.email.toUpperCase()} ` });
    expect(res.status).toBe(201);
    expect(res.body).toEqual(bob.user);
    expect((await readBoard(bob, board.id)).members).toEqual([owner.user, bob.user]);
    expect((await bob.get('/api/boards')).body).toEqual([{ id: board.id, name: 'Work', ownerId: owner.user.id }]);
  });

  test('an email nobody has answers "no user with that email"', async () => {
    const { owner, board, members } = await setup();
    const res = await owner.post(members, { email: 'nobody@example.com' });
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'No user with that email.' });
    expect(await names(owner, board.id)).toEqual(['Ada']);
  });

  test('takes an email of 254 characters and refuses one of 255', async () => {
    const { owner, members } = await setup();
    const address = (length: number) => `${'a'.repeat(length - '@long.example'.length)}@long.example`;
    await signedUp(server.url, 'Long', address(254));
    expect((await owner.post(members, { email: address(254) })).status).toBe(201);
    const res = await owner.post(members, { email: address(255) });
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'That email is too long.' });
  });

  test.each([{}, { email: ' ' }, { email: 7 }, { email: 'a\u0000@b.se' }])('refuses the body %j', async (body) => {
    const { owner, board, members } = await setup();
    const res = await owner.post(members, body);
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'Enter an email address.' });
    expect(await names(owner, board.id)).toEqual(['Ada']);
  });

  test('a current member, the owner too, answers 409 and adds nothing', async () => {
    const { owner, bob, board, members } = await setup();
    await owner.post(members, { email: bob.user.email });
    for (const email of [bob.user.email.toLowerCase(), owner.user.email]) {
      const res = await owner.post(members, { email });
      expect(res.status).toBe(409);
      expect(res.body).toEqual({ error: 'That user is already a member.' });
    }
    expect(await names(owner, board.id)).toEqual(['Ada', 'Bob']);
  });

  test('the same user twice at once adds them once', async () => {
    const { owner, bob, board, members } = await setup();
    const invite = () => owner.post(members, { email: bob.user.email });
    const both = await Promise.all([invite(), invite()]);
    expect(both.map((res) => res.status).sort()).toEqual([201, 409]);
    expect(await names(owner, board.id)).toEqual(['Ada', 'Bob']);
  });
});

describe('removing a member', () => {
  async function withBob() {
    const all = await setup();
    await all.owner.post(all.members, { email: all.bob.user.email });
    return { ...all, removeBob: () => all.owner.request('DELETE', `${all.members}/${all.bob.user.id}`) };
  }

  test('takes the board and everything on it away from them, and nothing off the board', async () => {
    const { bob, owner, board, removeBob } = await withBob();
    const list = board.lists[0]!.id;
    const card = (await bob.post(`/api/lists/${list}/cards`, { title: 'By Bob' })).body;
    const res = await removeBob();
    expect(res.status).toBe(204);
    expect(await names(owner, board.id)).toEqual(['Ada']);
    expect((await readBoard(owner, board.id)).lists[0]!.cards).toEqual([card]);
    expect((await bob.get('/api/boards')).body).toEqual([]);
    for (const [method, path, body] of [
      ['GET', `/api/boards/${board.id}`],
      ['POST', `/api/boards/${board.id}/lists`, { name: 'x' }],
      ['POST', `/api/lists/${list}/cards`, { title: 'x' }],
      ['POST', `/api/cards/${card.id}/move`, { listId: list, position: 0 }],
    ] as const) {
      expect([path, (await bob.request(method, path, body)).status]).toEqual([path, 404]);
    }
  });

  test('unassigns their cards on that board only', async () => {
    const { bob, owner, board, removeBob } = await withBob();
    const other = await newBoard(owner);
    await owner.post(`/api/boards/${other.id}/members`, { email: bob.user.email });
    for (const each of [board, other]) {
      await owner.post(`/api/lists/${each.lists[0]!.id}/cards`, { title: 'Assigned' });
    }
    // The API cannot assign a card yet.
    await db.sql(`UPDATE cards SET assignee_id = '${bob.user.id}'`);
    await removeBob();
    expect((await readBoard(owner, board.id)).lists[0]!.cards[0]!.assigneeId).toBeNull();
    expect((await readBoard(owner, other.id)).lists[0]!.cards[0]!.assigneeId).toBe(bob.user.id);
  });

  test('who is not a member answers 404, and so does a second removal at once', async () => {
    const { bob, owner, members, removeBob } = await withBob();
    const eve = await signedUp(server.url, 'Eve');
    for (const id of [eve.user.id, '00000000-0000-0000-0000-000000000000', 'nonsense']) {
      const res = await owner.request('DELETE', `${members}/${id}`);
      expect([res.status, res.body]).toEqual([404, { error: 'That user is not a member of this board.' }]);
    }
    const both = await Promise.all([removeBob(), removeBob()]);
    expect(both.map((res) => res.status).sort()).toEqual([204, 404]);
    expect((await bob.get('/api/boards')).body).toEqual([]);
  });

  test.each(['as it is', 'in capitals'])('the owner cannot be removed, with the id %s', async (how) => {
    const { owner, board, members } = await withBob();
    const id = how === 'in capitals' ? owner.user.id.toUpperCase() : owner.user.id;
    const res = await owner.request('DELETE', `${members}/${id}`);
    expect([res.status, res.body]).toEqual([409, { error: 'The owner cannot be removed.' }]);
    expect(await names(owner, board.id)).toEqual(['Ada', 'Bob']);
  });
});

describe('a change sent while the removal happens', () => {
  test.each(['list', 'card', 'move'])('gets 404 and changes nothing (%s)', async (kind) => {
    const { owner, bob, board, members } = await setup();
    await owner.post(members, { email: bob.user.email });
    const list = board.lists[0]!.id;
    const card = (await owner.post(`/api/lists/${list}/cards`, { title: 'Here' })).body;
    const before = await readBoard(owner, board.id);
    const [path, body] = {
      list: [`/api/boards/${board.id}/lists`, { name: 'Late' }],
      card: [`/api/lists/${list}/cards`, { title: 'Late' }],
      move: [`/api/cards/${card.id}/move`, { listId: board.lists[1]!.id, position: 0 }],
    }[kind] as [string, unknown];

    const holder = await db.session();
    try {
      await holder.query('BEGIN');
      await holder.query('SELECT 1 FROM boards WHERE id = $1 FOR UPDATE', [board.id]);
      // The removal is first in line for the board, the change second.
      const removal = owner.request('DELETE', `${members}/${bob.user.id}`);
      await waiting(1);
      const change = bob.post(path, body);
      await waiting(2);
      await holder.query('COMMIT');
      expect((await removal).status).toBe(204);
      expect((await change).status).toBe(404);
    } finally {
      await holder.end();
    }
    const after = await readBoard(owner, board.id);
    expect(after.lists).toEqual(before.lists);
  });
});

describe('a board read while the removal happens', () => {
  test('shows nothing that was added after the removal', async () => {
    const { owner, bob, board, members } = await setup();
    await owner.post(members, { email: bob.user.email });
    const holder = await db.session();
    try {
      // Holds the read after its membership check, before it gets to the lists.
      await holder.query('BEGIN');
      await holder.query('LOCK TABLE lists IN ACCESS EXCLUSIVE MODE');
      const read = bob.get(`/api/boards/${board.id}`);
      await waiting(1);
      // The API would wait for the same lock, so the removal and what follows it are done here.
      await holder.query('DELETE FROM board_members WHERE board_id = $1 AND user_id = $2', [board.id, bob.user.id]);
      await holder.query(`INSERT INTO lists (board_id, name, position) VALUES ($1, 'Secret', 2)`, [board.id]);
      await holder.query('COMMIT');
      const res = await read;
      expect(res.status).toBe(200);
      expect(res.body.lists.map((list: { name: string }) => list.name)).toEqual(['To do', 'Done']);
      expect(res.body.members).toHaveLength(2);
    } finally {
      await holder.end();
    }
    expect((await bob.get(`/api/boards/${board.id}`)).status).toBe(404);
  });
});

describe('who may invite and remove', () => {
  test('a member adds lists and cards and moves cards, and gets 403 on both', async () => {
    const { owner, bob, board, members } = await setup();
    await owner.post(members, { email: bob.user.email });
    const eve = await signedUp(server.url, 'Eve');
    const list = await bob.post(`/api/boards/${board.id}/lists`, { name: 'Bob’s' });
    const card = await bob.post(`/api/lists/${list.body.id}/cards`, { title: 'x' });
    const moved = await bob.post(`/api/cards/${card.body.id}/move`, { listId: board.lists[0]!.id, position: 0 });
    expect([list.status, card.status, moved.status]).toEqual([201, 201, 200]);

    for (const res of [
      await bob.post(members, { email: eve.user.email }),
      // Refused before the body is looked at.
      await bob.post(members, {}),
      await bob.request('DELETE', `${members}/${owner.user.id}`),
      await bob.request('DELETE', `${members}/${bob.user.id}`),
    ]) {
      expect([res.status, res.body]).toEqual([403, { error: 'Only the owner of the board can do that.' }]);
    }
    expect(await names(owner, board.id)).toEqual(['Ada', 'Bob']);
  });

  test('a user who is not a member gets 404 on both, and no session gets 401', async () => {
    const { owner, bob, board, members } = await setup();
    for (const [who, status] of [[bob, 404], [client(server.url), 401]] as const) {
      for (const res of [
        await who.post(members, { email: bob.user.email }),
        await who.post(members, {}),
        await who.request('DELETE', `${members}/${owner.user.id}`),
      ]) {
        expect(res.status).toBe(status);
      }
    }
    expect(await names(owner, board.id)).toEqual(['Ada']);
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

  async function arrange(withBob: boolean) {
    const owner = await signedUp(behindProxy.url, 'Ada');
    const bob = await signedUp(behindProxy.url, 'Bob');
    const board = await newBoard(owner);
    const members = `/api/boards/${board.id}/members`;
    const invite = () => owner.post(members, { email: bob.user.email });
    if (withBob) await invite();
    const remove = () => owner.request('DELETE', `${members}/${bob.user.id}`);
    return { owner, board, invite, remove };
  }

  const back = (http: Client) =>
    expect.poll(async () => (await http.get('/api/me')).status, { timeout: 15_000, interval: 200 }).toBe(200);

  const cases = [
    { what: 'an invite', withBob: false, send: 'invite', query: 'INSERT INTO board_members', before: ['Ada'], after: ['Ada', 'Bob'], done: 201, again: 409 },
    { what: 'a removal', withBob: true, send: 'remove', query: 'UPDATE cards SET assignee_id', before: ['Ada', 'Bob'], after: ['Ada'], done: 204, again: 404 },
  ] as const;

  describe.each(cases)('during $what', ({ withBob, send, query, before, after, done, again }) => {
    test.each([query, 'COMMIT'])('a connection that drops before %s writes nothing', async (text) => {
      const all = await arrange(withBob);
      proxy.cutBefore(text);
      const res = await all[send]();
      expect(proxy.waitingToCut).toBe(false);
      expect([res.status, res.body]).toEqual([503, { error: expect.any(String) }]);
      await back(all.owner);
      expect(await names(all.owner, all.board.id)).toEqual(before);
      expect((await all[send]()).status).toBe(done);
    });

    test.each(['drop', 'silence'] as const)('a lost COMMIT reply (%s) makes a retry harmless', async (how) => {
      const all = await arrange(withBob);
      proxy.loseReplyTo('COMMIT', how);
      const res = await all[send]();
      expect(proxy.waitingToCut).toBe(false);
      expect(res.status).toBe(503);
      proxy.up();
      await back(all.owner);
      expect(await names(all.owner, all.board.id)).toEqual(after);
      expect((await all[send]()).status).toBe(again);
      expect(await names(all.owner, all.board.id)).toEqual(after);
    });

    test('a database that never answers gets an error after 5 seconds', async () => {
      const all = await arrange(withBob);
      proxy.silent();
      const started = Date.now();
      const res = await all[send]();
      expect(Date.now() - started).toBeLessThan(7_000);
      expect([res.status, res.body]).toEqual([503, { error: expect.any(String) }]);
      proxy.up();
      await back(all.owner);
      expect(await names(all.owner, all.board.id)).toEqual(before);
    });

    test('a database error answers 500 and writes nothing', async () => {
      const all = await arrange(withBob);
      const event = send === 'invite' ? 'INSERT' : 'DELETE';
      await db.sql(`CREATE FUNCTION fault() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'boom'; END $$`);
      // At commit, when the rest of the work is done.
      await db.sql(`CREATE CONSTRAINT TRIGGER fault AFTER ${event} ON board_members
        DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION fault()`);
      try {
        const res = await all[send]();
        expect([res.status, res.body]).toEqual([500, { error: 'Something went wrong on the server.' }]);
        expect(await names(all.owner, all.board.id)).toEqual(before);
      } finally {
        await db.sql('DROP TRIGGER fault ON board_members');
        await db.sql('DROP FUNCTION fault');
      }
    });
  });
});
