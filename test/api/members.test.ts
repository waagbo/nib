import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addMember, type Client, inTurn, makeBoard, signUp, startTestApp, titles, type TestApp } from './helpers.ts';

let app: TestApp;
beforeAll(async () => {
  app = await startTestApp();
});
afterAll(async () => app.stop());

async function setUp() {
  const ada = await signUp(app);
  const bo = await signUp(app, 'Bo');
  const board = await makeBoard(ada, { todo: ['a', 'b'], done: ['x'] });
  return { ada, bo, board, path: `/api/boards/${board.id}/members` };
}

const memberIds = async (client: Client, boardId: number) =>
  (await client.get(`/api/boards/${boardId}`)).body.members.map((m: any) => m.id);

describe('inviting', () => {
  it('makes the user a member at once, matching the email trimmed and ignoring case', async () => {
    const { ada, bo, board, path } = await setUp();
    const invited = await ada.post(path, { email: `  ${bo.user.email.toUpperCase()} ` });
    expect(invited.status).toBe(201);
    expect(invited.body).toEqual(bo.user);
    expect((await bo.get(`/api/boards/${board.id}`)).body.members).toEqual([ada.user, bo.user]);
    expect((await bo.get('/api/boards')).body.map((b: any) => b.id)).toEqual([board.id]);
  });

  it('answers 404 for an unknown email and 409 for a member, the owner too', async () => {
    const { ada, bo, board, path } = await setUp();
    expect((await ada.post(path, { email: 'nobody@example.com' })).status).toBe(404);
    expect((await ada.post(path, { email: '' })).status).toBe(404);
    expect((await ada.post(path, { email: ada.user.email })).status).toBe(409);
    expect((await ada.post(path, { email: bo.user.email })).status).toBe(201);
    expect((await ada.post(path, { email: bo.user.email })).status).toBe(409);
    expect(await memberIds(ada, board.id)).toEqual([ada.user.id, bo.user.id]);
  });

  it.each([{}, { email: null }, { email: 1 }, { email: 'a\0b@example.com' }])('answers 400 for %j', async (body) => {
    const { ada, path } = await setUp();
    expect((await ada.post(path, body)).status).toBe(400);
  });

  it('is for the owner only: 403 for a member, 404 for anyone else, whatever the email', async () => {
    const { ada, bo, board, path } = await setUp();
    const eve = await signUp(app, 'Eve');
    await addMember(ada, board.id, bo.user.email);
    for (const email of [eve.user.email, bo.user.email, 'nobody@example.com']) {
      expect((await bo.post(path, { email })).status).toBe(403);
      expect((await eve.post(path, { email })).status).toBe(404);
    }
    expect((await app.client().post(path, { email: eve.user.email })).status).toBe(401);
    expect(await memberIds(ada, board.id)).toEqual([ada.user.id, bo.user.id]);
  });
});

/** A board that Ada owns and Bo is a member of. */
async function shared() {
  const made = await setUp();
  await addMember(made.ada, made.board.id, made.bo.user.email);
  return made;
}

describe('removing and leaving', () => {
  it('lets the owner remove a member, who then has no access', async () => {
    const { ada, bo, board, path } = await shared();
    expect((await ada.delete(`${path}/${bo.user.id}`)).status).toBe(204);
    expect(await memberIds(ada, board.id)).toEqual([ada.user.id]);
    expect((await bo.get(`/api/boards/${board.id}`)).status).toBe(404);
    expect((await bo.get('/api/boards')).body).toEqual([]);
    expect((await bo.patch(`/api/cards/${board.cards.a}`, { title: 'x' })).status).toBe(404);
  });

  it('lets a member leave', async () => {
    const { ada, bo, board, path } = await shared();
    expect((await bo.delete(`${path}/${bo.user.id}`)).status).toBe(204);
    expect(await memberIds(ada, board.id)).toEqual([ada.user.id]);
    expect((await bo.delete(`${path}/${bo.user.id}`)).status).toBe(404);
  });

  it('keeps the owner: 400', async () => {
    const { ada, bo, board, path } = await shared();
    expect((await ada.delete(`${path}/${ada.user.id}`)).status).toBe(400);
    expect(await memberIds(ada, board.id)).toEqual([ada.user.id, bo.user.id]);
  });

  it('answers 403 to a member who removes another, 404 to a non-member and 401 without a session', async () => {
    const { ada, bo, board, path } = await shared();
    const cy = await signUp(app, 'Cy');
    const eve = await signUp(app, 'Eve');
    await addMember(ada, board.id, cy.user.email);
    for (const target of [ada.user.id, cy.user.id, eve.user.id]) {
      expect((await bo.delete(`${path}/${target}`)).status).toBe(403);
      expect((await eve.delete(`${path}/${target}`)).status).toBe(404);
      expect((await app.client().delete(`${path}/${target}`)).status).toBe(401);
    }
    expect(await memberIds(ada, board.id)).toEqual([ada.user.id, bo.user.id, cy.user.id]);
  });

  it.each(['999999', 'abc', '2147483648', 'a stranger'])('answers 404 for the target %s', async (target) => {
    const { ada, path } = await shared();
    const id = target === 'a stranger' ? (await signUp(app, 'Eve')).user.id : target;
    expect((await ada.delete(`${path}/${id}`)).status).toBe(404);
  });

  it('unassigns their cards on that board only', async () => {
    const { ada, bo, board, path } = await shared();
    const other = await makeBoard(ada, { todo: ['y'] });
    await addMember(ada, other.id, bo.user.email);
    await ada.patch(`/api/cards/${board.cards.a}`, { assigneeId: bo.user.id });
    await ada.patch(`/api/cards/${board.cards.x}`, { assigneeId: bo.user.id });
    await ada.patch(`/api/cards/${board.cards.b}`, { assigneeId: ada.user.id });
    await ada.patch(`/api/cards/${other.cards.y}`, { assigneeId: bo.user.id });

    await ada.delete(`${path}/${bo.user.id}`);

    expect(await assignees(ada, board.id)).toEqual({ a: null, b: ada.user.id, x: null });
    expect(await assignees(ada, other.id)).toEqual({ y: bo.user.id });
  });
});

/** Who has each card, by title. */
async function assignees(client: Client, boardId: number) {
  const { body } = await client.get(`/api/boards/${boardId}`);
  return Object.fromEntries(body.lists.flatMap((l: any) => l.cards).map((c: any) => [c.title, c.assigneeId]));
}

describe('assigning a card', () => {
  it('takes a member for a new and for an existing card, and null clears it', async () => {
    const { ada, bo, board } = await shared();
    const added = await bo.post(`/api/lists/${board.lists.done}/cards`, { title: 'new', assigneeId: ada.user.id });
    expect(added.status).toBe(201);
    expect(added.body.assigneeId).toBe(ada.user.id);

    const patch = (body: unknown) => ada.patch(`/api/cards/${board.cards.a}`, body);
    expect((await patch({ assigneeId: bo.user.id })).body).toMatchObject({ title: 'a', assigneeId: bo.user.id });
    // A change to something else keeps it.
    expect((await patch({ title: 'A' })).body.assigneeId).toBe(bo.user.id);
    expect((await patch({ assigneeId: null })).body.assigneeId).toBeNull();
    expect(await assignees(ada, board.id)).toEqual({ A: null, b: null, x: null, new: ada.user.id });
  });

  it.each(['a stranger', 999999, 2147483648, 0, -1, 1.5, '1', ''])('answers 400 for %j, and saves nothing', async (value) => {
    const { ada, board } = await shared();
    const assigneeId = value === 'a stranger' ? (await signUp(app, 'Eve')).user.id : value;
    expect((await ada.patch(`/api/cards/${board.cards.a}`, { title: 'new', assigneeId })).status).toBe(400);
    expect((await ada.post(`/api/lists/${board.lists.done}/cards`, { title: 'new', assigneeId })).status).toBe(400);
    expect(await assignees(ada, board.id)).toEqual({ a: null, b: null, x: null });
  });
});

describe('a change that waited for a removal', () => {
  it.each(['change', 'new card'])('refuses to give a %s to the user who was removed', async (what) => {
    const { ada, bo, board, path } = await shared();
    const [removal, assignment] = await inTurn(
      app,
      board.id,
      () => ada.delete(`${path}/${bo.user.id}`),
      () =>
        what === 'change'
          ? ada.patch(`/api/cards/${board.cards.a}`, { assigneeId: bo.user.id })
          : ada.post(`/api/lists/${board.lists.todo}/cards`, { title: 'new', assigneeId: bo.user.id }),
    );
    expect([removal.status, assignment.status]).toEqual([204, 400]);
    expect(await assignees(ada, board.id)).toEqual({ a: null, b: null, x: null });
  });

  it('unassigns a card that was given to them just before', async () => {
    const { ada, bo, board, path } = await shared();
    const [assignment, removal] = await inTurn(
      app,
      board.id,
      () => ada.patch(`/api/cards/${board.cards.a}`, { assigneeId: bo.user.id }),
      () => ada.delete(`${path}/${bo.user.id}`),
    );
    expect([assignment.status, removal.status]).toEqual([200, 204]);
    expect(await assignees(ada, board.id)).toEqual({ a: null, b: null, x: null });
  });

  type Ids = { board: Awaited<ReturnType<typeof makeBoard>> };
  type Sent = [method: string, path: string, body?: unknown];
  it.each<[string, (ids: Ids) => Sent]>([
    ['change a card', ({ board }: Ids) => ['PATCH', `/api/cards/${board.cards.a}`, { title: 'late' }]],
    ['move a card', ({ board }: Ids) => ['POST', `/api/cards/${board.cards.a}/move`, { listId: board.lists.done, position: 0 }]],
    ['add a card', ({ board }: Ids) => ['POST', `/api/lists/${board.lists.todo}/cards`, { title: 'late' }]],
    ['add a list', ({ board }: Ids) => ['POST', `/api/boards/${board.id}/lists`, { name: 'late' }]],
    ['delete a list', ({ board }: Ids) => ['DELETE', `/api/lists/${board.lists.todo}`]],
    ['rename a list', ({ board }) => ['PATCH', `/api/lists/${board.lists.todo}`, { name: 'late' }]],
    ['reorder a list', ({ board }) => ['PATCH', `/api/lists/${board.lists.done}`, { position: 0 }]],
    ['delete a card', ({ board }) => ['DELETE', `/api/cards/${board.cards.a}`]],
  ])('does not let the removed user %s', async (_what, request) => {
    const { ada, bo, board, path } = await shared();
    const [method, url, body] = request({ board });
    const [removal, late] = await inTurn(
      app,
      board.id,
      () => ada.delete(`${path}/${bo.user.id}`),
      () => bo.request(method, url, body),
    );
    expect([removal.status, late.status]).toEqual([204, 404]);
    expect(await titles(ada, board.id)).toEqual({ todo: ['a', 'b'], done: ['x'] });
  });
});
