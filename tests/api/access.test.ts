import { describe, expect, it } from 'vitest';
import { layout, makeBoard, request, signup, useApp, type Person } from './setup.js';

useApp();

/** Every request that concerns one board. */
function requests(boardId: number, listId: number, cardId: number, userId: number) {
  return [
    ['GET', `/api/boards/${boardId}`],
    ['PATCH', `/api/boards/${boardId}`, { name: 'Taken' }],
    ['DELETE', `/api/boards/${boardId}`],
    ['POST', `/api/boards/${boardId}/members`, { email: 'x@example.com' }],
    ['DELETE', `/api/boards/${boardId}/members/${userId}`],
    ['POST', `/api/boards/${boardId}/lists`, { name: 'Taken' }],
    ['PATCH', `/api/lists/${listId}`, { name: 'Taken' }],
    ['DELETE', `/api/lists/${listId}`],
    ['POST', `/api/lists/${listId}/cards`, { title: 'Taken' }],
    ['PATCH', `/api/cards/${cardId}`, { title: 'Taken' }],
    ['POST', `/api/cards/${cardId}/move`, { listId, position: 0 }],
    ['DELETE', `/api/cards/${cardId}`],
  ] as const;
}

async function setup() {
  const owner = await signup('Owner');
  const member = await signup('Member');
  const stranger = await signup('Stranger');
  const board = await makeBoard(owner, { 'To do': ['Secret'] });
  await owner.post(`/api/boards/${board.id}/members`, { email: member.email });
  return { owner, member, stranger, board };
}

const send = (person: Person | null, [method, url, body]: readonly [any, string, unknown?]) =>
  request(method, url, { cookie: person?.cookie, body });

describe('access', () => {
  it('answers 401 without a login', async () => {
    const { board, member } = await setup();
    const all = [
      ...requests(board.id, board.ids['To do'], board.ids.Secret, member.id),
      ['GET', '/api/me'],
      ['GET', '/api/boards'],
      ['POST', '/api/boards', { name: 'x' }],
    ] as const;
    for (const each of all) expect((await send(null, each)).status, each.join(' ')).toBe(401);
  });

  it('hides a board from everyone else, as if it did not exist', async () => {
    const { owner, member, stranger, board } = await setup();
    for (const each of requests(board.id, board.ids['To do'], board.ids.Secret, member.id)) {
      const response = await send(stranger, each);
      expect(response, each.join(' ')).toMatchObject({ status: 404, body: { error: 'Not found' } });
    }
    for (const each of requests(999999, 999999, 999999, member.id)) {
      expect(await send(stranger, each)).toMatchObject({ status: 404, body: { error: 'Not found' } });
    }
    expect((await stranger.get('/api/boards')).body).toEqual([]);
    expect(await layout(owner, board.id)).toEqual({ 'To do': ['Secret'] });
  });

  it('answers 404 to an id that cannot be one', async () => {
    const { owner } = await setup();
    for (const id of ['abc', '-1', '1.5', '99999999999999999999']) {
      expect((await owner.get(`/api/boards/${id}`)).status, id).toBe(404);
    }
  });

  it('leaves the board itself and its members to the owner', async () => {
    const { owner, member, stranger, board } = await setup();
    const forbidden = [
      ['PATCH', `/api/boards/${board.id}`, { name: 'Mine' }],
      ['DELETE', `/api/boards/${board.id}`],
      ['POST', `/api/boards/${board.id}/members`, { email: stranger.email }],
      ['DELETE', `/api/boards/${board.id}/members/${owner.id}`],
    ] as const;
    for (const each of forbidden) expect((await send(member, each)).status, each.join(' ')).toBe(403);
  });

  it('lets a member do everything with lists and cards', async () => {
    const { member, board } = await setup();
    const list = await member.post(`/api/boards/${board.id}/lists`, { name: 'Doing' });
    const card = await member.post(`/api/lists/${list.body.id}/cards`, { title: 'Mine' });
    expect((await member.patch(`/api/lists/${list.body.id}`, { name: 'Now', position: 0 })).status).toBe(200);
    expect((await member.patch(`/api/cards/${card.body.id}`, { title: 'Still mine' })).status).toBe(200);
    expect((await member.post(`/api/cards/${card.body.id}/move`, { listId: board.ids['To do'], position: 0 })).status).toBe(200);
    expect((await member.delete(`/api/cards/${card.body.id}`)).status).toBe(204);
    expect((await member.delete(`/api/lists/${list.body.id}`)).status).toBe(204);
  });
});
