import { describe, expect, it } from 'vitest';
import { layout, makeBoard, signup, useApp } from './setup.js';

useApp();

describe('boards', () => {
  it('are created empty, renamed, listed and deleted', async () => {
    const owner = await signup();
    const created = await owner.post('/api/boards', { name: ' Project ' });
    expect(created).toMatchObject({ status: 201, body: { name: 'Project', ownerId: owner.id } });
    const { id } = created.body;
    expect((await owner.get(`/api/boards/${id}`)).body).toEqual({
      ...created.body,
      members: [{ id: owner.id, name: 'Ada', email: owner.email }],
      lists: [],
    });
    expect((await owner.patch(`/api/boards/${id}`, { name: 'Launch' })).body.name).toBe('Launch');
    expect((await owner.get('/api/boards')).body).toEqual([{ id, name: 'Launch', ownerId: owner.id }]);
    expect((await owner.delete(`/api/boards/${id}`)).status).toBe(204);
    expect((await owner.get('/api/boards')).body).toEqual([]);
  });

  it('refuses a name that is empty or too long', async () => {
    const owner = await signup();
    expect((await owner.post('/api/boards', { name: '' })).status).toBe(400);
    expect((await owner.post('/api/boards', { name: 'x'.repeat(101) })).status).toBe(400);
    expect((await owner.post('/api/boards', { name: '😀'.repeat(100) })).status).toBe(201);
  });
});

describe('members', () => {
  it('are invited by email, at once and in any capitals', async () => {
    const owner = await signup();
    const bo = await signup('Bo');
    const board = await makeBoard(owner);
    const invite = (email: string) => owner.post(`/api/boards/${board.id}/members`, { email });
    expect(await invite(bo.email.toUpperCase())).toMatchObject({
      status: 201,
      body: { id: bo.id, name: 'Bo', email: bo.email },
    });
    expect((await bo.get('/api/boards')).body).toHaveLength(1);
    expect((await invite(bo.email)).status).toBe(409);
    expect(await invite('nobody@example.com')).toMatchObject({
      status: 400,
      body: { error: 'No account uses nobody@example.com. Ask them to sign up first' },
    });
  });

  it('lose their cards on that board only when they leave or are removed', async () => {
    const owner = await signup();
    const bo = await signup('Bo');
    const cy = await signup('Cy');
    const first = await makeBoard(owner, { 'To do': ['One', 'Two'] });
    const second = await makeBoard(owner, { 'To do': ['Three'] });
    for (const board of [first, second]) {
      for (const person of [bo, cy]) {
        await owner.post(`/api/boards/${board.id}/members`, { email: person.email });
      }
    }
    await owner.patch(`/api/cards/${first.ids.One}`, { assigneeId: bo.id });
    await owner.patch(`/api/cards/${first.ids.Two}`, { assigneeId: cy.id });
    await owner.patch(`/api/cards/${second.ids.Three}`, { assigneeId: bo.id });
    const assignees = async (boardId: number) =>
      (await owner.get(`/api/boards/${boardId}`)).body.lists[0].cards.map((c: any) => c.assigneeId);

    expect((await bo.delete(`/api/boards/${first.id}/members/${bo.id}`)).status).toBe(204);
    expect(await assignees(first.id)).toEqual([null, cy.id]);
    expect(await assignees(second.id)).toEqual([bo.id]);
    expect((await bo.get(`/api/boards/${first.id}`)).status).toBe(404);

    expect((await owner.delete(`/api/boards/${first.id}/members/${cy.id}`)).status).toBe(204);
    expect(await assignees(first.id)).toEqual([null, null]);
    expect((await owner.delete(`/api/boards/${first.id}/members/${cy.id}`)).status).toBe(404);
  });

  it('cannot include an owner who leaves', async () => {
    const owner = await signup();
    const board = await makeBoard(owner);
    expect((await owner.delete(`/api/boards/${board.id}/members/${owner.id}`)).status).toBe(400);
  });
});

describe('lists', () => {
  it('are placed last, moved, renamed and deleted with their cards', async () => {
    const owner = await signup();
    const board = await makeBoard(owner, { A: ['a'], B: [], C: [] });
    const move = (name: string, position: number) =>
      owner.patch(`/api/lists/${board.ids[name]}`, { position });
    const names = async () => Object.keys(await layout(owner, board.id));

    expect((await move('C', 0)).body).toEqual({ id: board.ids.C, name: 'C', position: 0 });
    expect(await names()).toEqual(['C', 'A', 'B']);
    expect((await move('C', 99)).body.position).toBe(2);
    expect(await names()).toEqual(['A', 'B', 'C']);
    expect((await move('C', -1)).status).toBe(400);
    await owner.patch(`/api/lists/${board.ids.B}`, { name: 'Doing' });
    expect((await owner.delete(`/api/lists/${board.ids.A}`)).status).toBe(204);
    expect(await names()).toEqual(['Doing', 'C']);
    expect((await owner.patch(`/api/cards/${board.ids.a}`, {})).status).toBe(404);
  });
});

describe('cards', () => {
  it('are placed last, with every field', async () => {
    const owner = await signup();
    const board = await makeBoard(owner, { 'To do': ['One'] });
    const fields = { title: 'Two', description: 'Text', dueDate: '2027-03-01', assigneeId: owner.id };
    const response = await owner.post(`/api/lists/${board.ids['To do']}/cards`, fields);
    expect(response).toMatchObject({ status: 201 });
    expect(response.body).toEqual({ ...fields, id: expect.any(Number), listId: board.ids['To do'], position: 1 });
  });

  it('change only the fields that were sent', async () => {
    const owner = await signup();
    const board = await makeBoard(owner, { 'To do': ['One'] });
    const url = `/api/cards/${board.ids.One}`;
    await owner.patch(url, { description: 'Kept', dueDate: '2027-03-01' });
    const renamed = await owner.patch(url, { title: 'Renamed' });
    expect(renamed.body).toMatchObject({ title: 'Renamed', description: 'Kept', dueDate: '2027-03-01' });
    expect((await owner.patch(url, { dueDate: null })).body.dueDate).toBeNull();
  });

  it('refuse bad values', async () => {
    const owner = await signup();
    const stranger = await signup('Stranger');
    const board = await makeBoard(owner, { 'To do': ['One'] });
    const bad = [
      { title: ' ' },
      { title: 'x'.repeat(201) },
      { title: 5 },
      { description: 'x'.repeat(10_001) },
      { description: null },
      { dueDate: '2027-02-29' },
      { dueDate: '2027-3-1' },
      { dueDate: '0000-01-01' },
      { assigneeId: stranger.id },
      { assigneeId: 'me' },
    ];
    for (const fields of bad) {
      const response = await owner.patch(`/api/cards/${board.ids.One}`, fields);
      expect(response.status, JSON.stringify(fields).slice(0, 60)).toBe(400);
    }
    const create = await owner.post(`/api/lists/${board.ids['To do']}/cards`, { description: 'no title' });
    expect(create.status).toBe(400);
    const atLimit = { title: 'x'.repeat(200), description: 'x'.repeat(10_000), dueDate: '2028-02-29' };
    expect((await owner.patch(`/api/cards/${board.ids.One}`, atLimit)).status).toBe(200);
  });

  it('move within and between lists, and the others make room', async () => {
    const owner = await signup();
    const board = await makeBoard(owner, { A: ['1', '2', '3'], B: ['4'] });
    const move = (card: string, list: string, position: number) =>
      owner.post(`/api/cards/${board.ids[card]}/move`, { listId: board.ids[list], position });

    await move('3', 'A', 0);
    expect(await layout(owner, board.id)).toEqual({ A: ['3', '1', '2'], B: ['4'] });
    await move('1', 'B', 0);
    expect(await layout(owner, board.id)).toEqual({ A: ['3', '2'], B: ['1', '4'] });
    expect((await move('3', 'B', 99)).body).toMatchObject({ listId: board.ids.B, position: 2 });
    expect(await layout(owner, board.id)).toEqual({ A: ['2'], B: ['1', '4', '3'] });
  });

  it('cannot move to another board', async () => {
    const owner = await signup();
    const board = await makeBoard(owner, { A: ['1'] });
    const other = await makeBoard(owner, { B: [] });
    const response = await owner.post(`/api/cards/${board.ids['1']}/move`, {
      listId: other.ids.B,
      position: 0,
    });
    expect(response.status).toBe(404);
    expect(await layout(owner, board.id)).toEqual({ A: ['1'] });
  });
});

describe('two people at once', () => {
  it('keeps positions in order when changes arrive together', async () => {
    const owner = await signup();
    const board = await makeBoard(owner, { A: [], B: [] });
    const titles = Array.from({ length: 12 }, (_, i) => `c${i}`);
    const created = await Promise.all(
      titles.map((title) => owner.post(`/api/lists/${board.ids.A}/cards`, { title })),
    );
    await Promise.all(
      created.map((card, i) =>
        i % 3 === 0
          ? owner.delete(`/api/cards/${card.body.id}`)
          : owner.post(`/api/cards/${card.body.id}/move`, { listId: board.ids[i % 2 ? 'A' : 'B'], position: 0 }),
      ),
    );
    const result = await layout(owner, board.id);
    expect([...result.A, ...result.B].sort()).toEqual(titles.filter((_, i) => i % 3).sort());
  });

  it('never leaves a removed member assigned', async () => {
    const owner = await signup();
    const bo = await signup('Bo');
    const board = await makeBoard(owner, { A: ['1', '2', '3', '4'] });
    await owner.post(`/api/boards/${board.id}/members`, { email: bo.email });
    const assign = (card: string) => owner.patch(`/api/cards/${board.ids[card]}`, { assigneeId: bo.id });
    await Promise.all([
      assign('1'),
      assign('2'),
      owner.delete(`/api/boards/${board.id}/members/${bo.id}`),
      assign('3'),
      assign('4'),
    ]);
    const { body } = await owner.get(`/api/boards/${board.id}`);
    expect(body.lists[0].cards.map((c: any) => c.assigneeId)).toEqual([null, null, null, null]);
  });
});
