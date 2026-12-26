import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startTestApp, type TestApp, type Visitor } from './harness.js';

let app: TestApp;
beforeAll(async () => { app = await startTestApp(); });
afterAll(async () => { await app.stop(); });

async function board() {
  const owner = await app.signedUp('Olga');
  const member = await app.signedUp('Mia');
  const board = (await owner.visitor.post('/api/boards', { name: 'b' })).body;
  await owner.visitor.post(`/api/boards/${board.id}/members`, { email: member.user.email });
  const v = owner.visitor;
  const addList = async (name: string) => (await v.post(`/api/boards/${board.id}/lists`, { name })).body;
  const addCard = async (listId: number, title: string) => (await v.post(`/api/lists/${listId}/cards`, { title })).body;
  return { owner, member, board, v, addList, addCard };
}
type Seen = { name: string; position: number; cards: { title: string; position: number; assigneeId: number | null }[] };
const lists = async (v: Visitor, boardId: number): Promise<Seen[]> => (await v.get(`/api/boards/${boardId}`)).body.lists;
/** The board as "list: card card". */
const layout = async (v: Visitor, boardId: number) =>
  (await lists(v, boardId)).map((list) => `${list.name}: ${list.cards.map((card) => card.title).join(' ')}`.trim());

describe('lists', () => {
  it('are added last, renamed and reordered', async () => {
    const { v, board: b, addList } = await board();
    const todo = await addList('To do');
    expect(todo).toEqual({ id: expect.any(Number), name: 'To do', position: 0 });
    await addList('Doing');
    const done = await addList('Done');
    expect(done.position).toBe(2);

    expect(await v.patch(`/api/lists/${done.id}`, { position: 0 })).toMatchObject({ status: 200, body: { position: 0 } });
    expect(await v.patch(`/api/lists/${todo.id}`, { name: 'Later', position: 99 })).toMatchObject({
      status: 200,
      body: { name: 'Later', position: 2 },
    });
    expect((await lists(v, b.id)).map((list) => [list.name, list.position])).toEqual([['Done', 0], ['Doing', 1], ['Later', 2]]);
  });

  it('are deleted with their cards, and the others close up', async () => {
    const { v, board: b, addList, addCard } = await board();
    const a = await addList('A');
    await addList('B');
    const card = await addCard(a.id, 'x');
    expect((await v.delete(`/api/lists/${a.id}`)).status).toBe(204);
    expect((await lists(v, b.id)).map((list) => [list.name, list.position])).toEqual([['B', 0]]);
    expect((await v.patch(`/api/cards/${card.id}`, { title: 'y' })).status).toBe(404);
  });

  it.each([{}, { name: '' }, { name: 'a'.repeat(101) }, { position: -1 }, { position: 1.5 }, { position: '1' }])(
    'reject the change %j',
    async (change) => {
      const { v, addList } = await board();
      const list = await addList('A');
      expect((await v.patch(`/api/lists/${list.id}`, change)).status).toBe(400);
    },
  );
});

describe('cards', () => {
  it('are added last with only a title', async () => {
    const { addList, addCard } = await board();
    const list = await addList('A');
    await addCard(list.id, 'first');
    expect(await addCard(list.id, 'second')).toEqual({
      id: expect.any(Number), listId: list.id, title: 'second', description: '', dueDate: null, assigneeId: null, position: 1,
    });
  });

  it('can be added with every field', async () => {
    const { v, member, addList } = await board();
    const list = await addList('A');
    const fields = { title: 't', description: ' d\n', dueDate: '2027-03-01', assigneeId: member.user.id };
    expect(await v.post(`/api/lists/${list.id}/cards`, fields)).toMatchObject({ status: 201, body: fields });
  });

  it('change only in the fields that are sent', async () => {
    const { v, member, addList, addCard } = await board();
    const card = await addCard((await addList('A')).id, 'old');
    await member.visitor.patch(`/api/cards/${card.id}`, { description: 'from Mia', assigneeId: member.user.id });
    const answer = await v.patch(`/api/cards/${card.id}`, { title: 'new', dueDate: '2028-02-29' });
    expect(answer.body).toEqual({ ...card, title: 'new', description: 'from Mia', dueDate: '2028-02-29', assigneeId: member.user.id });
    expect((await v.patch(`/api/cards/${card.id}`, { dueDate: null, assigneeId: null })).body).toMatchObject({ dueDate: null, assigneeId: null });
  });

  it('take the longest title and description', async () => {
    const { v, addList, addCard } = await board();
    const card = await addCard((await addList('A')).id, 'x');
    const change = { title: 'é'.repeat(200), description: '\u{1F600}'.repeat(10_000) };
    expect((await v.patch(`/api/cards/${card.id}`, change)).body).toMatchObject(change);
  });

  it.each([
    {}, { title: ' ' }, { title: 'a'.repeat(201) }, { title: null }, { description: 'a'.repeat(10_001) }, { description: null },
    { dueDate: '2027-02-29' }, { dueDate: '01.03.2027' }, { dueDate: '0000-01-01' }, { dueDate: '' },
    { assigneeId: 999_999 }, { assigneeId: '1' }, { assigneeId: 1.5 }, { assigneeId: 1e30 }, { assigneeId: -1e30 },
  ])('reject the change %j', async (change) => {
    const { v, addList, addCard } = await board();
    const card = await addCard((await addList('A')).id, 'x');
    expect(await v.patch(`/api/cards/${card.id}`, change)).toMatchObject({ status: 400, body: { error: expect.any(String) } });
  });

  it('cannot be assigned to someone outside the board', async () => {
    const { v, addList, addCard } = await board();
    const card = await addCard((await addList('A')).id, 'x');
    const stranger = await app.signedUp('Sam');
    expect((await v.patch(`/api/cards/${card.id}`, { assigneeId: stranger.user.id })).status).toBe(400);
  });

  it('become unassigned when their member is removed or leaves', async () => {
    for (const who of ['owner', 'member'] as const) {
      const people = await board();
      const list = await people.addList('A');
      await people.v.post(`/api/lists/${list.id}/cards`, { title: 'x', assigneeId: people.member.user.id });
      await people[who].visitor.delete(`/api/boards/${people.board.id}/members/${people.member.user.id}`);
      expect((await lists(people.v, people.board.id))[0]!.cards[0]!.assigneeId).toBeNull();
    }
  });

  it('move within a list and to another, and the others make room', async () => {
    const { v, board: b, addList, addCard } = await board();
    const a = await addList('A');
    const c = await addList('B');
    const [one] = [await addCard(a.id, '1'), await addCard(a.id, '2'), await addCard(a.id, '3')];
    await addCard(c.id, '4');

    expect(await v.post(`/api/cards/${one.id}/move`, { listId: a.id, position: 1 })).toMatchObject({ status: 200, body: { position: 1 } });
    expect(await layout(v, b.id)).toEqual(['A: 2 1 3', 'B: 4']);
    await v.post(`/api/cards/${one.id}/move`, { listId: c.id, position: 0 });
    expect(await layout(v, b.id)).toEqual(['A: 2 3', 'B: 1 4']);
    expect((await v.post(`/api/cards/${one.id}/move`, { listId: a.id, position: 1000 })).body).toMatchObject({ listId: a.id, position: 2 });
    expect(await layout(v, b.id)).toEqual(['A: 2 3 1', 'B: 4']);
    for (const list of await lists(v, b.id)) expect(list.cards.map((card) => card.position)).toEqual(list.cards.map((_, i) => i));
  });

  it('cannot move to another board', async () => {
    const { v, addList, addCard } = await board();
    const card = await addCard((await addList('A')).id, 'x');
    const other = await board();
    const theirs = await other.addList('theirs');
    expect((await v.post(`/api/cards/${card.id}/move`, { listId: theirs.id, position: 0 })).status).toBe(400);
  });

  it.each([
    [{}], [{ position: 0 }], [{ listId: 'x', position: 0 }], [{ listId: 999_999, position: 0 }], [{ listId: 'own' }], [{ listId: 'own', position: -1 }],
  ])('reject the move %j', async (move: { listId?: unknown; position?: number }) => {
    const { v, addList, addCard } = await board();
    const list = await addList('A');
    const card = await addCard(list.id, 'x');
    const body = move.listId === 'own' ? { ...move, listId: list.id } : move;
    expect((await v.post(`/api/cards/${card.id}/move`, body)).status).toBe(400);
  });

  it('are deleted, and the others close up', async () => {
    const { v, board: b, addList, addCard } = await board();
    const list = await addList('A');
    await addCard(list.id, '1');
    const two = await addCard(list.id, '2');
    await addCard(list.id, '3');
    expect((await v.delete(`/api/cards/${two.id}`)).status).toBe(204);
    expect((await lists(v, b.id))[0]!.cards.map((card) => [card.title, card.position])).toEqual([['1', 0], ['3', 1]]);
    expect((await v.patch(`/api/cards/${two.id}`, { title: 'back' })).status).toBe(404);
  });
});

describe('who is not a member', () => {
  it('gets 404 for every list and card', async () => {
    const { v, board: b, addList, addCard } = await board();
    const list = await addList('A');
    const card = await addCard(list.id, 'x');
    const s = (await app.signedUp('Sam')).visitor;
    const answers = [
      await s.post(`/api/boards/${b.id}/lists`, { name: 'n' }),
      await s.patch(`/api/lists/${list.id}`, { name: 'n' }),
      await s.delete(`/api/lists/${list.id}`),
      await s.post(`/api/lists/${list.id}/cards`, { title: 't' }),
      await s.patch(`/api/cards/${card.id}`, {}),
      await s.post(`/api/cards/${card.id}/move`, { listId: list.id, position: 0 }),
      await s.delete(`/api/cards/${card.id}`),
    ];
    expect(answers.map((answer) => answer.status)).toEqual(Array(7).fill(404));
    expect(await layout(v, b.id)).toEqual(['A: x']);
  });
});

describe('changes at the same time', () => {
  it('keeps every card and gives each its own position', async () => {
    const { v, member, board: b, addList, addCard } = await board();
    const a = await addList('A');
    const c = await addList('B');
    const cards = [];
    for (let i = 0; i < 6; i++) cards.push(await addCard(a.id, `${i}`));
    const answers = await Promise.all([
      ...cards.slice(0, 5).map((card, i) => (i % 2 ? v : member.visitor).post(`/api/cards/${card.id}/move`, { listId: i < 3 ? c.id : a.id, position: 0 })),
      ...[6, 7, 8].map((i) => member.visitor.post(`/api/lists/${c.id}/cards`, { title: `${i}` })),
      v.delete(`/api/cards/${cards[5].id}`),
    ]);
    expect(answers.filter((answer) => answer.status >= 400)).toEqual([]);
    const seen = await lists(v, b.id);
    expect(seen.flatMap((list) => list.cards.map((card) => card.title)).sort()).toEqual(['0', '1', '2', '3', '4', '6', '7', '8']);
    for (const list of seen) expect(list.cards.map((card) => card.position)).toEqual(list.cards.map((_, i) => i));
  });

  it('never leaves a card assigned to a member who is being removed', async () => {
    const { v, member, board: b, addList, addCard } = await board();
    const list = await addList('A');
    const cards = [await addCard(list.id, '1'), await addCard(list.id, '2'), await addCard(list.id, '3')];
    const answers = await Promise.all([
      ...cards.map((card) => v.patch(`/api/cards/${card.id}`, { assigneeId: member.user.id })),
      v.delete(`/api/boards/${b.id}/members/${member.user.id}`),
    ]);
    expect(answers.filter((answer) => answer.status >= 500)).toEqual([]);
    expect((await lists(v, b.id))[0]!.cards.map((card) => card.assigneeId)).toEqual([null, null, null]);
  });

  it('answers 404, not an error, when the board is deleted under a change', async () => {
    const { v, member, board: b, addList } = await board();
    const list = await addList('A');
    const answers = await Promise.all([
      v.delete(`/api/boards/${b.id}`),
      ...[1, 2, 3].map(() => member.visitor.post(`/api/lists/${list.id}/cards`, { title: 't' })),
    ]);
    expect(answers.filter((answer) => ![201, 204, 404].includes(answer.status))).toEqual([]);
  });
});
