import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startTestApp, type TestApp, type Visitor } from './harness.js';

let app: TestApp;
beforeAll(async () => { app = await startTestApp(); });
afterAll(async () => { await app.stop(); });

async function boardWithMember() {
  const owner = await app.signedUp('Olga');
  const member = await app.signedUp('Mia');
  const stranger = await app.signedUp('Sam');
  const board = (await owner.visitor.post('/api/boards', { name: 'Release' })).body;
  await owner.visitor.post(`/api/boards/${board.id}/members`, { email: member.user.email });
  return { owner, member, stranger, board };
}
const get = async (visitor: Visitor, id: number) => (await visitor.get(`/api/boards/${id}`)).body;

describe('boards', () => {
  it('creates a board that its maker owns and sees', async () => {
    const { visitor, user } = await app.signedUp();
    const created = await visitor.post('/api/boards', { name: ' Release ' });
    expect(created).toMatchObject({ status: 201 });
    expect(created.body).toEqual({ id: expect.any(Number), name: 'Release', ownerId: user.id });
    expect((await visitor.get('/api/boards')).body).toEqual([created.body]);
    expect(await get(visitor, created.body.id)).toEqual({ ...created.body, members: [user], lists: [] });
  });

  it.each(['', '  ', 'a'.repeat(101)])('rejects the name %j', async (name) => {
    const { visitor } = await app.signedUp();
    expect((await visitor.post('/api/boards', { name })).status).toBe(400);
  });

  it('can be renamed by any member', async () => {
    const { member, board } = await boardWithMember();
    const answer = await member.visitor.patch(`/api/boards/${board.id}`, { name: 'Next' });
    expect(answer).toMatchObject({ status: 200, body: { ...board, name: 'Next' } });
  });

  it('can be deleted by the owner only', async () => {
    const { owner, member, board } = await boardWithMember();
    expect((await member.visitor.delete(`/api/boards/${board.id}`)).status).toBe(403);
    expect((await owner.visitor.delete(`/api/boards/${board.id}`)).status).toBe(204);
    expect((await member.visitor.get(`/api/boards/${board.id}`)).status).toBe(404);
    expect((await owner.visitor.get('/api/boards')).body).toEqual([]);
  });

  it('does not exist for someone who is not a member', async () => {
    const { stranger, board, member } = await boardWithMember();
    const s = stranger.visitor;
    const answers = [
      await s.get(`/api/boards/${board.id}`),
      await s.patch(`/api/boards/${board.id}`, { name: 'Mine' }),
      await s.delete(`/api/boards/${board.id}`),
      await s.post(`/api/boards/${board.id}/members`, { email: stranger.user.email }),
      await s.delete(`/api/boards/${board.id}/members/${member.user.id}`),
    ];
    expect(answers.map((answer) => answer.status)).toEqual([404, 404, 404, 404, 404]);
    expect((await s.get('/api/boards')).body).toEqual([]);
  });

  it.each(['999999', 'abc', '1.5', '-1', '99999999999'])('answers 404 for the board %s', async (id) => {
    const { visitor } = await app.signedUp();
    expect((await visitor.get(`/api/boards/${id}`)).status).toBe(404);
  });

  it('needs a login', async () => {
    const visitor = app.visitor();
    for (const answer of [
      await visitor.get('/api/boards'),
      await visitor.post('/api/boards', { name: 'x' }),
      await visitor.get('/api/boards/1'),
      await visitor.post('/api/boards', '{broken'),
      await visitor.post('/api/logout'),
    ]) expect(answer.status).toBe(401);
  });
});

describe('members', () => {
  it('lets the owner invite by email, in any case', async () => {
    const owner = await app.signedUp('Olga');
    const friend = await app.signedUp('Finn');
    const board = (await owner.visitor.post('/api/boards', { name: 'b' })).body;
    const answer = await owner.visitor.post(`/api/boards/${board.id}/members`, { email: ` ${friend.user.email.toUpperCase()}` });
    expect(answer).toMatchObject({ status: 201, body: friend.user });
    expect((await get(friend.visitor, board.id)).members).toEqual([owner.user, friend.user]);
  });

  it('says so when the email has no account', async () => {
    const { owner, board } = await boardWithMember();
    const answer = await owner.visitor.post(`/api/boards/${board.id}/members`, { email: 'nobody@example.com' });
    expect(answer).toMatchObject({ status: 400, body: { error: 'Nobody has signed up with that email' } });
  });

  it('answers 409 for someone who is already a member', async () => {
    const { owner, member, board } = await boardWithMember();
    for (const email of [member.user.email, owner.user.email]) {
      expect((await owner.visitor.post(`/api/boards/${board.id}/members`, { email })).status).toBe(409);
    }
  });

  it('refuses a member who invites or removes others', async () => {
    const { owner, member, stranger, board } = await boardWithMember();
    const path = `/api/boards/${board.id}/members`;
    expect((await member.visitor.post(path, { email: stranger.user.email })).status).toBe(403);
    expect((await member.visitor.delete(`${path}/${owner.user.id}`)).status).toBe(403);
    expect((await member.visitor.delete(`${path}/${stranger.user.id}`)).status).toBe(403);
  });

  it.each(['owner', 'member'] as const)('lets a member go when the %s asks', async (who) => {
    const people = await boardWithMember();
    const answer = await people[who].visitor.delete(`/api/boards/${people.board.id}/members/${people.member.user.id}`);
    expect(answer.status).toBe(204);
    expect((await people.member.visitor.get(`/api/boards/${people.board.id}`)).status).toBe(404);
  });

  it('keeps the owner on the board', async () => {
    const { owner, board } = await boardWithMember();
    const answer = await owner.visitor.delete(`/api/boards/${board.id}/members/${owner.user.id}`);
    expect(answer).toMatchObject({ status: 409, body: { error: expect.any(String) } });
  });

  it('answers 404 for removing someone who is not a member', async () => {
    const { owner, stranger, board } = await boardWithMember();
    expect((await owner.visitor.delete(`/api/boards/${board.id}/members/${stranger.user.id}`)).status).toBe(404);
  });
});
