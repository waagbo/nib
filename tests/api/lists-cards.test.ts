import { describe, expect, it } from 'vitest';
import { layout, scene, useApp } from './helpers.ts';

useApp();

/** A scene with cards A, B, C in "To do" and D in "Done". */
async function cards() {
  const s = await scene();
  await s.owner.call('PATCH', `/api/cards/${s.card.id}`, { title: 'A' });
  const add = async (list: number, title: string) =>
    (await s.owner.call('POST', `/api/lists/${list}/cards`, { title })).body;
  const b = await add(s.todo.id, 'B');
  const c = await add(s.todo.id, 'C');
  const d = await add(s.done.id, 'D');
  const move = (id: number, listId: number, position: number) =>
    s.owner.call('POST', `/api/cards/${id}/move`, { listId, position });
  return { ...s, a: s.card, b, c, d, move };
}

describe('lists', () => {
  it('adds last, renames and reorders', async () => {
    const s = await scene();
    const doing = await s.owner.call('POST', `/api/boards/${s.board.id}/lists`, { name: 'Doing' });
    expect(doing).toMatchObject({ status: 201, body: { name: 'Doing', position: 2 } });
    const moved = await s.owner.call('PATCH', `/api/lists/${doing.body.id}`, { position: 1 });
    expect(moved.body).toEqual({ id: doing.body.id, name: 'Doing', position: 1 });
    await s.owner.call('PATCH', `/api/lists/${s.todo.id}`, { name: 'Next', position: 99 });
    expect(await layout(s.owner, s.board.id)).toEqual([['Doing'], ['Done'], ['Next', 'First']]);
  });

  it('deletes with its cards and closes the gap', async () => {
    const s = await scene();
    expect((await s.owner.call('DELETE', `/api/lists/${s.todo.id}`)).status).toBe(204);
    expect(await layout(s.owner, s.board.id)).toEqual([['Done']]);
    expect((await s.owner.call('PATCH', `/api/cards/${s.card.id}`, { title: 'x' })).status).toBe(404);
  });

  it.each([{}, { position: -1 }, { position: 0.5 }, { position: '0' }, { name: '' }])('refuses %j', async (body) => {
    const s = await scene();
    expect((await s.owner.call('PATCH', `/api/lists/${s.todo.id}`, body)).status).toBe(400);
  });
});

describe('cards', () => {
  it('adds last, with all its fields', async () => {
    const s = await scene();
    const fields = { title: 'Second', description: 'Line\nline', dueDate: '2028-02-29', assigneeId: s.member.id };
    const created = await s.member.call('POST', `/api/lists/${s.todo.id}/cards`, fields);
    expect(created).toMatchObject({ status: 201, body: { ...fields, listId: s.todo.id, position: 1 } });
    const board = (await s.owner.call('GET', `/api/boards/${s.board.id}`)).body;
    expect(board.lists[0].cards[1]).toEqual(created.body);
  });

  it('changes only the fields that are sent', async () => {
    const s = await scene();
    const url = `/api/cards/${s.card.id}`;
    await s.owner.call('PATCH', url, { description: 'Text', dueDate: '2027-03-01' });
    const after = await s.member.call('PATCH', url, { title: 'New' });
    expect(after.body).toMatchObject({ title: 'New', description: 'Text', dueDate: '2027-03-01' });
    const cleared = await s.member.call('PATCH', url, { description: '', dueDate: null });
    expect(cleared.body).toMatchObject({ title: 'New', description: '', dueDate: null });
  });

  it.each([
    { title: ' ' },
    { title: 'a'.repeat(201) },
    { description: 'a'.repeat(10_001) },
    { dueDate: '2027-02-29' },
    { dueDate: '1 March' },
    { dueDate: '0000-01-01' },
    { assigneeId: 'me' },
  ])('refuses %o', async (body) => {
    const s = await scene();
    expect((await s.owner.call('PATCH', `/api/cards/${s.card.id}`, body)).status).toBe(400);
  });

  it('takes the longest title and description', async () => {
    const s = await scene();
    const body = { title: 'a'.repeat(200), description: '🎈'.repeat(10_000) };
    expect((await s.owner.call('PATCH', `/api/cards/${s.card.id}`, body)).status).toBe(200);
  });

  it('assigns only a member', async () => {
    const s = await scene();
    const response = await s.owner.call('PATCH', `/api/cards/${s.card.id}`, { assigneeId: s.stranger.id });
    expect(response.status).toBe(400);
  });

  it.each([
    ['down its list', 'a', 'todo', 2, [['B', 'C', 'A'], ['D']]],
    ['up its list', 'c', 'todo', 0, [['C', 'A', 'B'], ['D']]],
    ['to another list', 'b', 'done', 0, [['A', 'C'], ['B', 'D']]],
    ['past the end', 'a', 'done', 50, [['B', 'C'], ['D', 'A']]],
  ] as const)('moves a card %s', async (_, card, list, position, expected) => {
    const s = await cards();
    const response = await s.move(s[card].id, s[list].id, position);
    expect(response.status).toBe(200);
    expect(response.body.listId).toBe(s[list].id);
    const after = await layout(s.owner, s.board.id);
    expect(after.map((row: string[]) => row.slice(1))).toEqual(expected);
  });

  it('cannot move to another board', async () => {
    const s = await scene();
    const other = (await s.owner.call('POST', '/api/boards', { name: 'Other' })).body;
    const list = (await s.owner.call('POST', `/api/boards/${other.id}/lists`, { name: 'L' })).body;
    const response = await s.owner.call('POST', `/api/cards/${s.card.id}/move`, { listId: list.id, position: 0 });
    expect(response.status).toBe(404);
  });

  it('deletes and closes the gap', async () => {
    const s = await cards();
    expect((await s.owner.call('DELETE', `/api/cards/${s.b.id}`)).status).toBe(204);
    expect((await layout(s.owner, s.board.id))[0]).toEqual(['To do', 'A', 'C']);
    expect((await s.owner.call('DELETE', `/api/cards/${s.b.id}`)).status).toBe(404);
  });
});

describe('two at once', () => {
  it('keeps positions in order when cards move and arrive together', async () => {
    const s = await cards();
    const responses = await Promise.all([
      s.move(s.a.id, s.done.id, 0),
      s.move(s.b.id, s.done.id, 0),
      s.move(s.c.id, s.done.id, 1),
      s.move(s.d.id, s.todo.id, 0),
      s.member.call('POST', `/api/lists/${s.done.id}/cards`, { title: 'E' }),
      s.member.call('POST', `/api/lists/${s.done.id}/cards`, { title: 'F' }),
    ]);
    expect(responses.every((r) => r.status < 300)).toBe(true);
    // layout() checks that positions run 0, 1, 2 …
    expect((await layout(s.owner, s.board.id)).flat()).toHaveLength(2 + 6);
  });

  it('never leaves a removed member assigned', async () => {
    const s = await scene();
    await Promise.all([
      s.owner.call('DELETE', `/api/boards/${s.board.id}/members/${s.member.id}`),
      ...Array.from({ length: 5 }, () => s.owner.call('PATCH', `/api/cards/${s.card.id}`, { assigneeId: s.member.id })),
    ]);
    const board = (await s.owner.call('GET', `/api/boards/${s.board.id}`)).body;
    expect(board.lists[0].cards[0].assigneeId).toBeNull();
  });

  it('answers 404 for what was deleted while waiting', async () => {
    const s = await scene();
    const [first, second] = await Promise.all([
      s.owner.call('DELETE', `/api/cards/${s.card.id}`),
      s.member.call('DELETE', `/api/cards/${s.card.id}`),
    ]);
    expect([first.status, second.status].sort()).toEqual([204, 404]);
  });
});
