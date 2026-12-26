import { describe, expect, it } from 'vitest';
import { newEmail, request, scene, signUp, useApp } from './helpers.ts';

useApp();

describe('who may do what', () => {
  const routes = (s: Awaited<ReturnType<typeof scene>>) =>
    [
      ['GET', `/api/boards/${s.board.id}`],
      ['PATCH', `/api/boards/${s.board.id}`, { name: 'x' }],
      ['DELETE', `/api/boards/${s.board.id}`],
      ['POST', `/api/boards/${s.board.id}/members`, { email: s.stranger.email }],
      ['DELETE', `/api/boards/${s.board.id}/members/${s.member.id}`],
      ['POST', `/api/boards/${s.board.id}/lists`, { name: 'x' }],
      ['PATCH', `/api/lists/${s.todo.id}`, { name: 'x' }],
      ['DELETE', `/api/lists/${s.todo.id}`],
      ['POST', `/api/lists/${s.todo.id}/cards`, { title: 'x' }],
      ['PATCH', `/api/cards/${s.card.id}`, { title: 'x' }],
      ['POST', `/api/cards/${s.card.id}/move`, { listId: s.done.id, position: 0 }],
      ['DELETE', `/api/cards/${s.card.id}`],
    ] as [string, string, object?][];

  it('asks for a login everywhere', async () => {
    const s = await scene();
    for (const [method, url, body] of [...routes(s), ['GET', '/api/boards'], ['POST', '/api/boards', { name: 'x' }]] as const) {
      expect((await request(method, url, body)).status, `${method} ${url}`).toBe(401);
    }
  });

  it('shows a stranger nothing, as if it did not exist', async () => {
    const s = await scene();
    for (const [method, url, body] of routes(s)) {
      const response = await s.stranger.call(method, url, body);
      expect(response, `${method} ${url}`).toMatchObject({ status: 404, body: { error: 'Not found' } });
    }
    expect((await s.stranger.call('GET', '/api/boards')).body).toEqual([]);
  });

  it('keeps the board and its members for the owner', async () => {
    const s = await scene();
    for (const [method, url, body] of routes(s).slice(1, 4)) {
      expect((await s.member.call(method, url, body)).status, `${method} ${url}`).toBe(403);
    }
    const removeOwner = await s.member.call('DELETE', `/api/boards/${s.board.id}/members/${s.owner.id}`);
    expect(removeOwner.status).toBe(403);
  });

  it('lets a member do everything with lists and cards', async () => {
    const s = await scene();
    for (const [method, url, body] of routes(s).slice(5)) {
      if (method === 'DELETE') continue;
      expect((await s.member.call(method, url, body)).status, `${method} ${url}`).toBeLessThan(300);
    }
    expect((await s.member.call('DELETE', `/api/cards/${s.card.id}`)).status).toBe(204);
    expect((await s.member.call('DELETE', `/api/lists/${s.todo.id}`)).status).toBe(204);
  });

  it.each(['abc', '0', '-1', '1.5', '99999999999'])('does not find the id %s', async (id) => {
    const person = await signUp();
    expect((await person.call('GET', `/api/boards/${id}`)).status).toBe(404);
  });
});

describe('boards', () => {
  it('creates, lists, renames and deletes', async () => {
    const owner = await signUp();
    const created = await owner.call('POST', '/api/boards', { name: ' Plans ' });
    expect(created).toMatchObject({ status: 201, body: { name: 'Plans', ownerId: owner.id } });
    const url = `/api/boards/${created.body.id}`;
    expect((await owner.call('GET', url)).body).toMatchObject({ lists: [], members: [{ id: owner.id }] });
    expect((await owner.call('PATCH', url, { name: 'Ideas' })).body.name).toBe('Ideas');
    expect((await owner.call('GET', '/api/boards')).body).toEqual([{ ...created.body, name: 'Ideas' }]);
    expect((await owner.call('DELETE', url)).status).toBe(204);
    expect((await owner.call('GET', url)).status).toBe(404);
  });

  it('counts an emoji as one character of a name', async () => {
    const owner = await signUp();
    expect((await owner.call('POST', '/api/boards', { name: '🎈'.repeat(100) })).status).toBe(201);
    expect((await owner.call('POST', '/api/boards', { name: '🎈'.repeat(101) })).status).toBe(400);
  });
});

describe('members', () => {
  it('invites at once, by an email in any case', async () => {
    const owner = await signUp();
    const friend = await signUp('Friend');
    const board = (await owner.call('POST', '/api/boards', { name: 'B' })).body;
    const url = `/api/boards/${board.id}/members`;
    const invited = await owner.call('POST', url, { email: friend.email.toUpperCase() });
    expect(invited).toMatchObject({ status: 201, body: { id: friend.id, name: 'Friend', email: friend.email } });
    expect((await friend.call('GET', `/api/boards/${board.id}`)).body.members).toHaveLength(2);
    expect((await owner.call('POST', url, { email: friend.email })).status).toBe(409);
    const nobody = await owner.call('POST', url, { email: newEmail() });
    expect(nobody).toMatchObject({ status: 400, body: { error: expect.stringContaining('No account') } });
  });

  it.each(['removed', 'leaving'])('takes the cards from a member who is %s', async (how) => {
    const s = await scene();
    await s.owner.call('PATCH', `/api/cards/${s.card.id}`, { assigneeId: s.member.id });
    // On another board the same person stays assigned.
    const other = (await s.owner.call('POST', '/api/boards', { name: 'Other' })).body;
    await s.owner.call('POST', `/api/boards/${other.id}/members`, { email: s.member.email });
    const list = (await s.owner.call('POST', `/api/boards/${other.id}/lists`, { name: 'L' })).body;
    await s.owner.call('POST', `/api/lists/${list.id}/cards`, { title: 'Kept', assigneeId: s.member.id });

    const who = how === 'removed' ? s.owner : s.member;
    const response = await who.call('DELETE', `/api/boards/${s.board.id}/members/${s.member.id}`);
    expect(response.status).toBe(204);
    expect((await s.member.call('GET', `/api/boards/${s.board.id}`)).status).toBe(404);
    const board = (await s.owner.call('GET', `/api/boards/${s.board.id}`)).body;
    expect(board.lists[0].cards[0].assigneeId).toBeNull();
    const kept = (await s.owner.call('GET', `/api/boards/${other.id}`)).body;
    expect(kept.lists[0].cards[0].assigneeId).toBe(s.member.id);
  });

  it('keeps the owner on the board', async () => {
    const s = await scene();
    expect((await s.owner.call('DELETE', `/api/boards/${s.board.id}/members/${s.owner.id}`)).status).toBe(400);
    expect((await s.owner.call('DELETE', `/api/boards/${s.board.id}/members/${s.stranger.id}`)).status).toBe(404);
  });
});
