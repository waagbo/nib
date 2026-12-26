import { describe, expect, test } from 'vitest';
import { useApp } from './helpers.ts';

const { client, signedUp } = useApp();

/** Ada owns a Board. Bo is a User, but not yet a Member. */
async function adaAndBo() {
  const ada = await signedUp('Ada');
  const bo = await signedUp('Bo');
  const board = (await ada.request('POST', '/api/boards', { name: 'Team' })).body;
  const invite = (email: unknown, by = ada) => by.request('POST', `/api/boards/${board.id}/members`, { email });
  const members = async () => (await ada.request('GET', `/api/boards/${board.id}`)).body.members;
  return { ada, bo, board, invite, members };
}

describe('an invitation', () => {
  test('the Owner invites a User by email, without regard to letter case', async () => {
    const { ada, bo, board, invite, members } = await adaAndBo();
    expect(await invite(bo.user.email.toUpperCase())).toMatchObject({ status: 201, body: bo.user });
    expect(await members()).toEqual([ada.user, bo.user]);
    expect((await bo.request('GET', `/api/boards/${board.id}`)).status).toBe(200);
    expect((await bo.request('GET', '/api/boards')).body).toEqual([board]);
  });

  test('an email that no User has gets 404, and a second invitation of a Member gets 409', async () => {
    const { ada, bo, invite, members } = await adaAndBo();
    expect(await invite('nobody@example.com'))
      .toMatchObject({ status: 404, body: { error: 'no user with this email' } });
    await invite(bo.user.email);
    expect((await invite(bo.user.email)).status).toBe(409);
    expect((await invite(ada.user.email)).status).toBe(409);
    expect(await members()).toEqual([ada.user, bo.user]);
  });

  test('invitations of one User at the same time give one 201 and then 409', async () => {
    const { bo, invite, members } = await adaAndBo();
    const results = await Promise.all([1, 2, 3, 4, 5].map(() => invite(bo.user.email)));
    expect(results.map((r) => r.status).sort()).toEqual([201, 409, 409, 409, 409]);
    expect(await members()).toHaveLength(2);
  });

  test('refuses an email that is not an address or has more than 254 characters', async () => {
    const { invite } = await adaAndBo();
    const ofLength = (length: number) => `${'a'.repeat(length - '@example.com'.length)}@example.com`;
    expect((await invite(ofLength(254))).status).toBe(404);
    expect((await invite(ofLength(255))).status).toBe(400);
    for (const bad of ['', 'bo', 'a b@example.com', 'a\u0000@example.com', 5, undefined]) {
      expect((await invite(bad)).status, String(bad)).toBe(400);
    }
  });

  test('a Member who is not the Owner gets 403, and a User who is not a Member gets 404', async () => {
    const { bo, invite, members } = await adaAndBo();
    const eve = await signedUp('Eve');
    expect((await invite(eve.user.email, bo)).status).toBe(404);
    await invite(bo.user.email);
    expect((await invite(eve.user.email, bo)).status).toBe(403);
    // Also for an email that no User has: only the Owner learns which emails exist.
    expect((await invite('nobody@example.com', bo)).status).toBe(403);
    expect(await members()).toHaveLength(2);
  });

  test('a request without a session gets 401, also with an incorrect body', async () => {
    for (const body of [{ email: 'a@example.com' }, {}]) {
      expect((await client().request('POST', '/api/boards/1/members', body)).status).toBe(401);
    }
  });
});

/** Ada's Board with the Members Bo and Cy. */
async function team() {
  const setup = await adaAndBo();
  const cy = await signedUp('Cy');
  await setup.invite(setup.bo.user.email);
  await setup.invite(cy.user.email);
  const remove = (who: { user: { id: number } }, by = setup.ada) =>
    by.request('DELETE', `/api/boards/${setup.board.id}/members/${who.user.id}`);
  return { ...setup, cy, remove };
}

describe('a removal', () => {
  test('the Owner removes a Member, who then gets 404 for the Board', async () => {
    const { ada, bo, cy, board, remove, members } = await team();
    expect((await remove(bo)).status).toBe(204);
    expect(await members()).toEqual([ada.user, cy.user]);
    expect((await bo.request('GET', `/api/boards/${board.id}`)).status).toBe(404);
    expect((await bo.request('GET', '/api/boards')).body).toEqual([]);
  });

  test('a Member leaves, and the other Boards and Members stay', async () => {
    const { ada, bo, cy, remove, members } = await team();
    const other = (await ada.request('POST', '/api/boards', { name: 'Other' })).body;
    await ada.request('POST', `/api/boards/${other.id}/members`, { email: bo.user.email });
    expect((await remove(bo, bo)).status).toBe(204);
    expect(await members()).toEqual([ada.user, cy.user]);
    expect((await bo.request('GET', '/api/boards')).body).toEqual([other]);
  });

  test('a Member who is not the Owner cannot remove a different person', async () => {
    const { ada, bo, cy, remove, members } = await team();
    expect((await remove(cy, bo)).status).toBe(403);
    expect((await remove(ada, bo)).status).toBe(403);
    expect(await members()).toHaveLength(3);
  });

  test('the Owner cannot leave', async () => {
    const { ada, remove, members } = await team();
    expect((await remove(ada)).status).toBe(400);
    expect(await members()).toHaveLength(3);
  });

  test('the removal of a User who is not a Member gets 404', async () => {
    const { ada, bo, board, remove } = await team();
    await remove(bo);
    expect((await remove(bo)).status).toBe(404);
    for (const id of ['0', 'abc', '2147483647', '2147483648']) {
      expect((await ada.request('DELETE', `/api/boards/${board.id}/members/${id}`)).status, id).toBe(404);
    }
  });

  test('a User who is not a Member gets 404', async () => {
    const { ada, bo, remove, members } = await team();
    const eve = await signedUp('Eve');
    for (const target of [ada, bo, eve]) expect((await remove(target, eve)).status).toBe(404);
    expect(await members()).toHaveLength(3);
  });

  test('a request without a session gets 401', async () => {
    expect((await client().request('DELETE', '/api/boards/1/members/1')).status).toBe(401);
  });
});

/** The team's Board with a List that has one Card. */
async function teamWithCard() {
  const setup = await team();
  const list = (await setup.ada.request('POST', `/api/boards/${setup.board.id}/lists`, { name: 'To do' })).body;
  const addCard = (body: object) => setup.ada.request('POST', `/api/lists/${list.id}/cards`, { title: 'C', ...body });
  const card = (await addCard({})).body;
  const change = (body: object, by = setup.ada) => by.request('PATCH', `/api/cards/${card.id}`, body);
  const assignees = async () => (await setup.ada.request('GET', `/api/boards/${setup.board.id}`)).body.lists[0].cards
    .map((c: { assigneeId: number | null }) => c.assigneeId);
  return { ...setup, list, card, addCard, change, assignees };
}

describe('the Assignee of a Card', () => {
  test('a Member sets and clears the Assignee, and other changes keep it', async () => {
    const { bo, cy, card, change, assignees } = await teamWithCard();
    expect(card.assigneeId).toBeNull();
    expect(await change({ assigneeId: cy.user.id }, bo)).toMatchObject({ status: 200, body: { assigneeId: cy.user.id } });
    expect((await change({ title: 'New' })).body.assigneeId).toBe(cy.user.id);
    expect((await change({})).body.assigneeId).toBe(cy.user.id);
    expect(await assignees()).toEqual([cy.user.id]);
    expect((await change({ assigneeId: null })).body).toMatchObject({ title: 'New', assigneeId: null });
  });

  test('a Card is created with an Assignee, who can be the Owner', async () => {
    const { ada, addCard, assignees } = await teamWithCard();
    expect(await addCard({ assigneeId: ada.user.id })).toMatchObject({ status: 201, body: { assigneeId: ada.user.id } });
    expect((await addCard({ assigneeId: null })).status).toBe(201);
    expect(await assignees()).toEqual([null, ada.user.id, null]);
  });

  test('a User who is not a Member gets 400, and then nothing changes', async () => {
    const { list, addCard, change, assignees } = await teamWithCard();
    const eve = await signedUp('Eve');
    // Eve is not a Member, so the answer to their own requests is 404.
    expect((await change({ assigneeId: eve.user.id }, eve)).status).toBe(404);
    expect((await eve.request('POST', `/api/lists/${list.id}/cards`, { title: 'x', assigneeId: eve.user.id })).status)
      .toBe(404);
    for (const bad of [eve.user.id, 2147483647, 2147483648, 0, 1.5, '1', true]) {
      expect((await change({ title: 'x', assigneeId: bad })).status, String(bad)).toBe(400);
      expect((await addCard({ assigneeId: bad })).status, String(bad)).toBe(400);
    }
    expect(await assignees()).toEqual([null]);
    expect((await change({})).body.title).toBe('C');

    // The message tells whether the value or the membership was refused.
    const error = async (assigneeId: number) => (await change({ assigneeId })).body.error;
    for (const inRange of [1_000_000, 2147483647]) {
      expect(await error(inRange)).toBe('the assignee must be a member of the board');
    }
    for (const outOfRange of [0, 2147483648]) {
      expect(await error(outOfRange)).not.toBe('the assignee must be a member of the board');
    }
  });

  test.each(['is removed', 'leaves'])('when a Member %s, their Cards on this Board have no Assignee', async (how) => {
    const { ada, bo, cy, addCard, change, remove, assignees } = await teamWithCard();
    const other = (await ada.request('POST', '/api/boards', { name: 'Other' })).body;
    await ada.request('POST', `/api/boards/${other.id}/members`, { email: bo.user.email });
    const list = (await ada.request('POST', `/api/boards/${other.id}/lists`, { name: 'L' })).body;
    await ada.request('POST', `/api/lists/${list.id}/cards`, { title: 'O', assigneeId: bo.user.id });
    await change({ assigneeId: bo.user.id });
    await addCard({ assigneeId: cy.user.id });
    await addCard({ assigneeId: bo.user.id });

    expect((await remove(bo, how === 'leaves' ? bo : ada)).status).toBe(204);
    expect(await assignees()).toEqual([null, cy.user.id, null]);
    const elsewhere = (await ada.request('GET', `/api/boards/${other.id}`)).body;
    expect(elsewhere.lists[0].cards[0].assigneeId).toBe(bo.user.id);
  });

  test('a removal at the same time as a change leaves no Card with that Assignee', async () => {
    const { bo, addCard, change, remove, invite, assignees } = await teamWithCard();
    for (let round = 0; round < 10; round++) {
      await invite(bo.user.email);
      const [changed, created, removed] = await Promise.all([
        change({ assigneeId: bo.user.id }), addCard({ assigneeId: bo.user.id }), remove(bo),
      ]);
      expect(removed.status).toBe(204);
      expect([200, 400]).toContain(changed.status);
      expect([201, 400]).toContain(created.status);
      expect(await assignees()).not.toContain(bo.user.id);
    }
  });
});
