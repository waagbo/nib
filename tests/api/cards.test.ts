import { describe, expect, test } from 'vitest';
import type { BoardContents, Card } from '../../src/shared/types.js';
import { useApp } from './harness.js';
import { sendWhileBoardHeld } from './held-board.js';

const { signUp, database } = useApp();

/** Ada's board with Grace on it, and a list holding cards A, B and C. */
async function setUp() {
  const ada = await signUp('Ada');
  const grace = await signUp('Grace');
  const board = (await ada.post('/api/boards', { name: 'Release' })).body;
  await ada.post(`/api/boards/${board.id}/members`, { email: grace.user.email });
  const list = (await ada.post(`/api/boards/${board.id}/lists`, { name: 'To do' })).body;
  const addCard = async (title: string): Promise<Card> =>
    (await ada.post(`/api/lists/${list.id}/cards`, { title })).body;
  const a = await addCard('A');
  const b = await addCard('B');
  const c = await addCard('C');
  const cards = async () => ((await ada.get(`/api/boards/${board.id}`)).body as BoardContents).lists[0]!.cards;
  return { ada, grace, board, list, a, b, c, cards };
}

const allFields = (assigneeId: number) => ({
  title: 'Write notes',
  description: 'For the release.\nIn two parts.',
  dueDate: '2027-03-01',
  assigneeId,
});

describe('editing a card', () => {
  test('changes every field', async () => {
    const { ada, grace, a, cards } = await setUp();

    const response = await ada.patch(`/api/cards/${a.id}`, allFields(grace.user.id));

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ ...a, ...allFields(grace.user.id) });
    expect((await cards())[0]).toEqual(response.body);
  });

  test('changes only the fields given', async () => {
    const { ada, grace, a } = await setUp();
    await ada.patch(`/api/cards/${a.id}`, allFields(grace.user.id));

    const response = await grace.patch(`/api/cards/${a.id}`, { title: '  Publish notes ' });

    expect(response.body).toEqual({ ...a, ...allFields(grace.user.id), title: 'Publish notes' });
  });

  test('clears the description, due date and assignee', async () => {
    const { ada, grace, a } = await setUp();
    await ada.patch(`/api/cards/${a.id}`, allFields(grace.user.id));

    const response = await ada.patch(`/api/cards/${a.id}`, { description: '', dueDate: null, assigneeId: null });

    expect(response.body).toEqual({ ...a, title: 'Write notes' });
  });

  test.each(['0001-01-01', '9999-12-31'])('takes the due date %s', async (dueDate) => {
    const { ada, a } = await setUp();

    expect(await ada.patch(`/api/cards/${a.id}`, { dueDate })).toMatchObject({ status: 200, body: { dueDate } });
  });

  test('with nothing to change answers with the card as it is', async () => {
    const { ada, a } = await setUp();

    expect(await ada.patch(`/api/cards/${a.id}`, {})).toMatchObject({ status: 200, body: a });
  });

  test.each([
    ['a blank title', { title: '  ' }],
    ['no title at all', { title: null }],
    ['a NUL in the description', { description: 'a\u0000b' }],
    ['no description at all', { description: null }],
    ['a date that does not exist', { dueDate: '2027-02-29' }],
    ['the year 0', { dueDate: '0000-01-01' }],
    ['a year of five digits', { dueDate: '10000-01-01' }],
    ['a date with a time', { dueDate: '2027-03-01T10:00:00Z' }],
    ['an empty date', { dueDate: '' }],
    ['an assignee as text', { assigneeId: '1' }],
    ['an assignee of 0', { assigneeId: 0 }],
    ['an assignee past the largest id', { assigneeId: 2 ** 31 }],
  ])('with %s is refused and changes nothing', async (_, body) => {
    const { ada, a, cards } = await setUp();

    const response = await ada.patch(`/api/cards/${a.id}`, { description: 'New', ...body });

    expect(response.status).toBe(400);
    expect((await cards())[0]).toEqual(a);
  });

  test('to assign someone who is not a member is refused and changes nothing', async () => {
    const { ada, a, cards } = await setUp();
    const stranger = await signUp();

    for (const assigneeId of [stranger.user.id, 999999, 2 ** 31 - 1]) {
      const response = await ada.patch(`/api/cards/${a.id}`, { title: 'New', assigneeId });

      expect(response).toMatchObject({ status: 400, body: { error: 'the assignee must be a member of the board' } });
    }
    expect((await cards())[0]).toEqual(a);
  });
});

describe('adding a card', () => {
  test('takes every field', async () => {
    const { ada, grace, list, cards } = await setUp();

    const response = await ada.post(`/api/lists/${list.id}/cards`, allFields(grace.user.id));

    expect(response.status).toBe(201);
    expect(response.body).toEqual({ id: expect.any(Number), listId: list.id, position: 3, ...allFields(grace.user.id) });
    expect((await cards())[3]).toEqual(response.body);
  });

  test('assigned to someone who is not a member is refused and adds nothing', async () => {
    const { ada, list, cards } = await setUp();
    const stranger = await signUp();

    const response = await ada.post(`/api/lists/${list.id}/cards`, { title: 'D', assigneeId: stranger.user.id });

    expect(response).toMatchObject({ status: 400, body: { error: 'the assignee must be a member of the board' } });
    expect(await cards()).toHaveLength(3);
  });
});

test.each(['add', 'edit'])('a card can not be assigned by %s to someone removed at the same moment', async (how) => {
  const { ada, grace, board, list, a, cards } = await setUp();
  const send = () =>
    how === 'add'
      ? ada.post(`/api/lists/${list.id}/cards`, { title: 'D', assigneeId: grace.user.id })
      : ada.patch(`/api/cards/${a.id}`, { assigneeId: grace.user.id });

  const response = await sendWhileBoardHeld(
    database(),
    board.id,
    send,
    (tx) => tx`delete from members where board_id = ${board.id} and user_id = ${grace.user.id}`,
  );

  expect(response.status).toBe(400);
  expect((await cards()).map((card) => card.assigneeId)).toEqual([null, null, null]);
});

describe('deleting a card', () => {
  test('answers 204 and renumbers the others from 0', async () => {
    const { grace, b, cards } = await setUp();

    const response = await grace.delete(`/api/cards/${b.id}`);

    expect(response).toMatchObject({ status: 204, body: undefined });
    expect((await cards()).map((card) => [card.title, card.position])).toEqual([['A', 0], ['C', 1]]);
    expect((await grace.delete(`/api/cards/${b.id}`)).status).toBe(404);
  });

  test('many at once leaves positions from 0', async () => {
    const { ada, a, c, cards } = await setUp();

    await Promise.all([a, c].map((card) => ada.delete(`/api/cards/${card.id}`)));

    expect((await cards()).map((card) => [card.title, card.position])).toEqual([['B', 0]]);
  });
});

test.each(['edit', 'delete'])('a member removed while they %s a card, after access was first checked, changes nothing', async (how) => {
  const { grace, board, a, cards } = await setUp();
  const send = () =>
    how === 'edit' ? grace.patch(`/api/cards/${a.id}`, { title: 'Late' }) : grace.delete(`/api/cards/${a.id}`);

  const response = await sendWhileBoardHeld(
    database(),
    board.id,
    send,
    (tx) => tx`delete from members where board_id = ${board.id} and user_id = ${grace.user.id}`,
  );

  expect(response.status).toBe(404);
  expect((await cards())[0]).toEqual(a);
});
