import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { query, testDatabaseUrl } from '../database.js';
import { boardWith, newAddress, signedUp, startApp, titlesOn } from './helpers.js';

let app: Awaited<ReturnType<typeof startApp>>;
beforeAll(async () => {
  app = await startApp();
});
afterAll(() => app.close());

const times = <T>(count: number, work: (index: number) => T) => Array.from({ length: count }, (_, index) => work(index));
const statuses = async (answers: Promise<{ status: number }>[]) => (await Promise.all(answers)).map((a) => a.status).sort();
const full = (error: string) => ({ status: 409, body: { error } });

describe('the cap on boards', () => {
  it('lets a user own 50, also when the last ones are asked for at once', async () => {
    const [ada, grace] = [await signedUp(app.url), await signedUp(app.url)];
    const create = () => ada.send('POST', '/api/boards', { name: 'Work' });
    // A board of someone else does not count.
    const theirs = await boardWith(grace);
    expect((await grace.send('POST', `/api/boards/${theirs.id}/members`, { email: ada.email })).status).toBe(201);
    const made = await Promise.all(times(49, create));
    expect(made.map((each) => each.status)).toEqual(times(49, () => 201));

    expect(await statuses(times(8, create))).toEqual([201, ...times(7, () => 409)]);
    expect(await create()).toMatchObject(full('You can own at most 50 boards.'));
    expect((await ada.send('GET', '/api/boards')).body).toHaveLength(51);

    expect((await ada.send('DELETE', `/api/boards/${made[0]!.body.id}`)).status).toBe(204);
    expect((await create()).status).toBe(201);
  });
});

describe('the cap on lists', () => {
  it('lets a board have 50, also when the last ones are asked for at once', async () => {
    const ada = await signedUp(app.url);
    const board = await boardWith(ada);
    const add = (id = board.id) => ada.send('POST', `/api/boards/${id}/lists`, { name: 'List' });
    const made = await Promise.all(times(49, () => add()));
    expect(made.map((each) => each.status)).toEqual(times(49, () => 201));

    expect(await statuses(times(8, () => add()))).toEqual([201, ...times(7, () => 409)]);
    expect(await add()).toMatchObject(full('A board can have at most 50 lists.'));
    expect((await add((await boardWith(ada)).id)).status).toBe(201);

    expect((await ada.send('DELETE', `/api/lists/${made[0]!.body.id}`)).status).toBe(204);
    expect((await add()).status).toBe(201);
  });
});

describe('the cap on cards', () => {
  it('lets a board have 1,000 over all its lists, also when the last ones are asked for at once', async () => {
    const ada = await signedUp(app.url);
    const board = await boardWith(ada, { 'To do': [], Done: [] });
    const [todo, done] = board.lists as [number, number];
    // Past the server, which would take a long time to be asked 999 times.
    await query(
      testDatabaseUrl,
      `INSERT INTO cards (list_id, title, position)
       SELECT CASE WHEN n < 600 THEN $1::int ELSE $2::int END, 'c', CASE WHEN n < 600 THEN n ELSE n - 600 END
       FROM generate_series(0, 998) n`,
      [todo, done],
    );
    const add = (list: number) => ada.send('POST', `/api/lists/${list}/cards`, { title: 'last' });

    expect(await statuses(times(8, (i) => add(i % 2 ? todo : done)))).toEqual([201, ...times(7, () => 409)]);
    expect(await add(todo)).toMatchObject(full('A board can have at most 1,000 cards.'));
    expect((await titlesOn(ada, board.id)).flat()).toHaveLength(1000);
    expect((await add((await boardWith(ada, { Other: [] })).lists[0]!)).status).toBe(201);

    // A full board can still be worked on.
    const [first] = (await ada.send('GET', `/api/boards/${board.id}`)).body.lists[0].cards;
    expect((await ada.send('POST', `/api/cards/${first.id}/move`, { listId: done, position: 0 })).status).toBe(200);
    expect((await ada.send('DELETE', `/api/cards/${first.id}`)).status).toBe(204);
    expect((await add(todo)).status).toBe(201);
  });
});

describe('the cap on members', () => {
  it('lets a board have 50, the owner included, also when the last ones are added at once', async () => {
    const ada = await signedUp(app.url);
    const board = await boardWith(ada);
    const users = await Promise.all(times(56, () => signedUp(app.url)));
    // The owner's address changes, or the limit on member additions an hour would come first.
    const add = (user: (typeof users)[number]) =>
      ada.send('POST', `/api/boards/${board.id}/members`, { email: user.email }, { 'x-forwarded-for': newAddress() });
    const made = await Promise.all(users.slice(0, 48).map(add));
    expect(made.map((each) => each.status)).toEqual(times(48, () => 201));

    expect(await statuses(users.slice(48).map(add))).toEqual([201, ...times(7, () => 409)]);
    const members = (await ada.send('GET', `/api/boards/${board.id}`)).body.members as { id: number }[];
    expect(members).toHaveLength(50);
    const outsider = users.find((user) => !members.some((member) => member.id === user.id))!;
    expect(await add(outsider)).toMatchObject(full('A board can have at most 50 members.'));
    expect(await add(users[0]!)).toMatchObject(full('That user is already a member'));

    expect((await ada.send('DELETE', `/api/boards/${board.id}/members/${users[0]!.id}`)).status).toBe(204);
    expect((await add(outsider)).status).toBe(201);
  });
});
