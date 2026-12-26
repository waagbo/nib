import { connect } from 'node:net';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { startServer, type RunningServer } from '../../src/server/server.js';
import { createTestDatabase } from '../database.js';
import { addCards, newBoard, titles } from './board.js';
import { client, signedUp } from './client.js';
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

const signup = (change: object) =>
  client(server.url).post('/api/signup', { name: 'Ada', email: 'ada@example.com', password: 'correct horse', ...change });

describe('shortest and longest', () => {
  test('the shortest email, a@b, and a name of one character are enough', async () => {
    const res = await signup({ name: 'A', email: 'a@b' });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ name: 'A', email: 'a@b' });
  });

  test('a board name, list name and card title of one character are enough', async () => {
    const http = await signedUp(server.url);
    const board = await http.post('/api/boards', { name: 'a' });
    const list = await http.post(`/api/boards/${board.body.id}/lists`, { name: 'b' });
    const card = await http.post(`/api/lists/${list.body.id}/cards`, { title: 'c' });
    expect([board.status, list.status, card.status]).toEqual([201, 201, 201]);
  });

  test('an email may have 254 characters and no more', async () => {
    const email = (length: number) => `${'x'.repeat(length - '@example.com'.length)}@example.com`;
    expect((await signup({ email: email(254) })).status).toBe(201);
    for (const length of [255, 8_000]) {
      const res = await signup({ email: email(length) });
      expect([res.status, res.body]).toEqual([400, { error: 'That email is too long.' }]);
    }
  });
});

describe('a session', () => {
  test('is stored to end in 30 days, works just before that and not after', async () => {
    const http = await signedUp(server.url);
    const { rows } = await db.sql(
      `SELECT extract(epoch FROM max(expires_at) - now())::float AS seconds FROM sessions`,
    );
    expect(rows[0].seconds).toBeGreaterThan(30 * 86_400 - 30);
    expect(rows[0].seconds).toBeLessThanOrEqual(30 * 86_400);

    await db.sql(`UPDATE sessions SET expires_at = now() + interval '5 seconds'`);
    expect((await http.get('/api/me')).status).toBe(200);
    await db.sql(`UPDATE sessions SET expires_at = now() - interval '1 millisecond'`);
    expect((await http.get('/api/me')).status).toBe(401);
  });
});

describe('a move', () => {
  async function setup() {
    const http = await signedUp(server.url);
    const board = await newBoard(http, ['To do', 'Done']);
    const [todo, done] = board.lists;
    const [a] = await addCards(http, todo!.id, ['A', 'B']);
    await addCards(http, done!.id, ['X', 'Y']);
    const move = (body: object) => http.post(`/api/cards/${a!.id}/move`, body);
    return { http, board, todo: todo!, done: done!, move };
  }

  test('to the position equal to the number of cards there places it last', async () => {
    const { http, board, done, move } = await setup();
    const res = await move({ listId: done.id, position: 2 });
    expect(res.body.position).toBe(2);
    expect(await titles(http, board.id)).toEqual([['B'], ['X', 'Y', 'A']]);
  });

  test.each([
    ['nonsense', 404],
    ['', 404],
    [7, 400],
    [null, 400],
    [{ id: 'x' }, 400],
    [undefined, 400],
  ])('with the list id %j answers %i and moves nothing', async (listId, status) => {
    const { http, board, move } = await setup();
    const res = await move({ listId, position: 0 });
    expect(res.status).toBe(status);
    expect(res.body).toEqual({ error: expect.any(String) });
    expect(await titles(http, board.id)).toEqual([['A', 'B'], ['X', 'Y']]);
  });
});

describe('the 5 seconds a request may spend on the database', () => {
  test.each([
    [4.6, 201],
    [5.4, 503],
  ])('a change that takes %s seconds answers %i', async (seconds, status) => {
    const http = await signedUp(server.url);
    const { lists } = await newBoard(http, ['To do']);
    await db.sql(`CREATE OR REPLACE FUNCTION slow() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN PERFORM pg_sleep(${seconds}); RETURN NEW; END $$`);
    await db.sql('CREATE TRIGGER slow BEFORE INSERT ON cards FOR EACH ROW EXECUTE FUNCTION slow()');
    try {
      expect((await http.post(`/api/lists/${lists[0]!.id}/cards`, { title: 'x' })).status).toBe(status);
    } finally {
      await db.sql('DROP TRIGGER slow ON cards');
    }
  });
});

describe('a path that cannot be read', () => {
  test.each(['/api/%', '/api/boards/%zz'])('%s answers { error } with the usual headers', async (path) => {
    const res = await client(server.url).get(path);
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'That address cannot be read.' });
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('content-security-policy')).toContain("default-src 'self'");
  });
});

/** Sends a sign-up whose body arrives in two halves, the second after `pauseMs`, or never. */
function trickle(email: string, pauseMs?: number) {
  const body = JSON.stringify({ name: 'Ada', email, password: 'correct horse' });
  const { hostname, port } = new URL(server.url);
  const started = Date.now();
  return new Promise<{ answer: string; ms: number }>((resolve, reject) => {
    const socket = connect(Number(port), hostname);
    let answer = '';
    let timer: NodeJS.Timeout | undefined;
    socket.on('data', (chunk) => (answer += chunk));
    socket.on('error', reject);
    socket.on('close', () => {
      clearTimeout(timer);
      resolve({ answer, ms: Date.now() - started });
    });
    socket.write(
      `POST /api/signup HTTP/1.1\r\nHost: x\r\nConnection: close\r\nContent-Type: application/json\r\nContent-Length: ${body.length}\r\n\r\n${body.slice(0, 10)}`,
    );
    if (pauseMs !== undefined) timer = setTimeout(() => socket.write(body.slice(10)), pauseMs);
  });
}

describe('the 10 seconds a request may take to arrive', () => {
  test('a body that is complete just before is accepted', async () => {
    const { answer } = await trickle('slow@example.com', 9_000);
    expect(answer).toMatch(/^HTTP\/1\.1 201 /);
  });

  test('a body that never completes is answered with an error and the connection closed', async () => {
    const { answer, ms } = await trickle('never@example.com');
    expect(answer).toMatch(/^HTTP\/1\.1 408 /);
    expect(JSON.parse(answer.split('\r\n\r\n')[1]!)).toEqual({ error: 'The request took too long to arrive.' });
    expect(ms).toBeGreaterThan(9_900);
    expect(ms).toBeLessThan(12_000);
  });
});

describe('preparing the tables', () => {
  /** Holds the lock that preparing the tables waits for, and counts who is waiting. */
  async function heldUp() {
    const fresh = await createTestDatabase();
    const holder = new pg.Client({ connectionString: fresh.url });
    await holder.connect();
    await holder.query('BEGIN');
    await holder.query(`SELECT pg_advisory_xact_lock(hashtext('taskboard migrations'))`);
    const started = await startServer({ databaseUrl: fresh.url, port: 0 });
    return {
      server: started,
      /** An attempt that is given up on leaves its query waiting, so this counts the attempts. */
      attempts: async () =>
        (
          await fresh.sql(
            `SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname = current_database() AND wait_event = 'advisory'`,
          )
        ).rows[0].n as number,
      release: () => holder.query('COMMIT'),
      async close() {
        await holder.end();
        await started.close();
        await fresh.drop();
      },
    };
  }
  const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

  test.concurrent('an attempt may take just under 30 seconds', async () => {
    const held = await heldUp();
    try {
      await sleep(28_500);
      expect(await held.attempts()).toBe(1);
      await held.release();
      await held.server.ready;
    } finally {
      await held.close();
    }
  }, 60_000);

  test.concurrent('an attempt that takes longer is given up and made again', async () => {
    const held = await heldUp();
    try {
      await sleep(32_000);
      expect(await held.attempts()).toBe(2);
      await held.release();
      await held.server.ready;
    } finally {
      await held.close();
    }
  }, 60_000);

  test('a connection that does not close afterwards does not hold the start up', async () => {
    const fresh = await createTestDatabase();
    const proxy = await databaseProxy(fresh.url);
    proxy.ignoreGoodbyes();
    const started = await startServer({ databaseUrl: proxy.url, port: 0 });
    try {
      await started.ready;
      expect((await client(started.url).get('/api/me')).status).toBe(401);
    } finally {
      await started.close();
      await proxy.close();
      await fresh.drop();
    }
  }, 15_000);
});
