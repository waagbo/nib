import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { boardWith, signedUp, startApp, titlesOn, type Visitor } from './helpers.js';

let app: Awaited<ReturnType<typeof startApp>>;
beforeAll(async () => {
  app = await startApp();
});
afterAll(() => app.close());

/** Ada's board with these cards in “To do”, shared with Grace. */
async function setup(titles = ['a']) {
  const ada = await signedUp(app.url);
  const grace = await signedUp(app.url, 'Grace');
  const board = await boardWith(ada, { 'To do': titles, Done: [] });
  expect((await ada.send('POST', `/api/boards/${board.id}/members`, { email: grace.email })).status).toBe(201);
  return { ada, grace, board, card: board.cards[titles[0]!]!, list: board.lists[0]! };
}

async function cardOn(member: Visitor, boardId: number, cardId: number) {
  const { body } = await member.send('GET', `/api/boards/${boardId}`);
  return body.lists.flatMap((list: { cards: { id: number }[] }) => list.cards).find((card: { id: number }) => card.id === cardId);
}

describe('editing a card', () => {
  it('changes every field, and clears it again', async () => {
    const { ada, grace, board, card, list } = await setup();
    const fields = { title: 'Write', description: ' two\nlines ', dueDate: '2027-03-01', assigneeId: grace.id };
    const changed = { id: card, listId: list, position: 0, ...fields };
    expect(await grace.send('PATCH', `/api/cards/${card}`, { ...fields, title: ' Write ' })).toMatchObject({
      status: 200,
      body: changed,
    });
    expect(await cardOn(ada, board.id, card)).toEqual(changed);

    const cleared = { description: '', dueDate: null, assigneeId: null };
    expect(await ada.send('PATCH', `/api/cards/${card}`, cleared)).toMatchObject({ status: 200, body: cleared });
    expect(await cardOn(ada, board.id, card)).toEqual({ ...changed, ...cleared });
  });

  it('leaves the fields that are not sent', async () => {
    const { ada, board, card } = await setup();
    await ada.send('PATCH', `/api/cards/${card}`, { description: 'd', dueDate: '2027-03-01', assigneeId: ada.id });
    const before = await cardOn(ada, board.id, card);
    expect((await ada.send('PATCH', `/api/cards/${card}`, { title: 'new' })).body).toEqual({ ...before, title: 'new' });
    expect((await ada.send('PATCH', `/api/cards/${card}`, {})).body).toEqual({ ...before, title: 'new' });
  });

  it.each([
    ['a title of 200 characters', { title: '😀'.repeat(200) }],
    ['a description of 10,000 characters', { description: '😀'.repeat(10_000) }],
    ['the first date', { dueDate: '0001-01-01' }],
    ['the last date', { dueDate: '9999-12-31' }],
    ['a leap day', { dueDate: '2028-02-29' }],
  ])('takes %s', async (_, change) => {
    const { ada, board, card } = await setup();
    expect((await ada.send('PATCH', `/api/cards/${card}`, change)).status).toBe(200);
    expect(await cardOn(ada, board.id, card)).toMatchObject(change);
  });

  const refused: [string, object][] = [
    ['a blank title', { title: ' ' }],
    ['a title of 201 characters', { title: 't'.repeat(201) }],
    ['a title that is null', { title: null }],
    ['a description of 10,001 characters', { description: 'd'.repeat(10_001) }],
    ['a description with a NUL', { description: 'a\0b' }],
    ['a description that is null', { description: null }],
    ['a day that is not in the calendar', { dueDate: '2027-02-29' }],
    ['a month that is not in the calendar', { dueDate: '2027-13-01' }],
    ['the year 0', { dueDate: '0000-12-31' }],
    ['the year 10000', { dueDate: '10000-01-01' }],
    ['a date with a time', { dueDate: '2027-03-01T00:00:00Z' }],
    ['an empty date', { dueDate: '' }],
    ['the assignee id 0', { assigneeId: 0 }],
    ['an assignee that is text', { assigneeId: '1' }],
    ['an assignee id that no user can have', { assigneeId: 2147483648 }],
    ['an assignee who is no user', { assigneeId: 2147483647 }],
  ];

  it.each(refused)('refuses %s, and changes nothing', async (_, change) => {
    const { ada, board, card } = await setup();
    const before = await cardOn(ada, board.id, card);
    const answer = await ada.send('PATCH', `/api/cards/${card}`, { title: 'other', ...change });
    expect(answer).toMatchObject({ status: 400, body: { error: expect.any(String) } });
    expect(await cardOn(ada, board.id, card)).toEqual(before);
  });

  it('refuses a user who is not a member as the assignee', async () => {
    const { ada, board, card } = await setup();
    const eve = await signedUp(app.url, 'Eve');
    const answer = await ada.send('PATCH', `/api/cards/${card}`, { assigneeId: eve.id });
    expect(answer).toMatchObject({ status: 400, body: { error: 'The assignee is not a member of this board' } });
    expect(await cardOn(ada, board.id, card)).toMatchObject({ assigneeId: null });
  });
});

describe('adding a card with the other fields', () => {
  it('saves them', async () => {
    const { ada, grace, board, list } = await setup([]);
    const fields = { title: 'b', description: 'd', dueDate: '2027-03-01', assigneeId: grace.id };
    const answer = await ada.send('POST', `/api/lists/${list}/cards`, fields);
    expect(answer).toMatchObject({ status: 201, body: { ...fields, position: 0 } });
    expect(await cardOn(ada, board.id, answer.body.id)).toEqual(answer.body);
  });

  it('takes null for no date and no assignee', async () => {
    const { ada, list } = await setup([]);
    const fields = { title: 'b', dueDate: null, assigneeId: null };
    expect(await ada.send('POST', `/api/lists/${list}/cards`, fields)).toMatchObject({ status: 201, body: fields });
  });

  it.each([
    ['a description of 10,001 characters', () => ({ description: 'd'.repeat(10_001) })],
    ['a date that is not in the calendar', () => ({ dueDate: '2027-04-31' })],
    ['a stranger as assignee', (stranger: number) => ({ assigneeId: stranger })],
  ])('refuses %s, and adds nothing', async (_, fields) => {
    const { ada, board, list } = await setup([]);
    const eve = await signedUp(app.url, 'Eve');
    const answer = await ada.send('POST', `/api/lists/${list}/cards`, { title: 'b', ...fields(eve.id) });
    expect(answer.status).toBe(400);
    expect(await titlesOn(ada, board.id)).toEqual([[], []]);
  });
});

describe('deleting a card', () => {
  it('removes it and closes the gap', async () => {
    const { ada, grace, board } = await setup(['a', 'b', 'c']);
    expect(await grace.send('DELETE', `/api/cards/${board.cards.b}`)).toMatchObject({ status: 204, body: undefined });
    expect(await titlesOn(ada, board.id)).toEqual([['a', 'c'], []]);
  });

  it('gets 404 for a card that is gone, also for an edit', async () => {
    const { ada, card } = await setup();
    await ada.send('DELETE', `/api/cards/${card}`);
    for (const id of [card, 2147483647, 2147483648, 'abc']) {
      expect((await ada.send('DELETE', `/api/cards/${id}`)).status).toBe(404);
      expect((await ada.send('PATCH', `/api/cards/${id}`, { title: 'x' })).status).toBe(404);
    }
  });

  it('leaves no gaps when many cards are deleted and added at once', async () => {
    const titles = Array.from({ length: 8 }, (_, i) => `c${i}`);
    const { ada, board, list } = await setup(titles);
    await Promise.all([
      ...titles.slice(0, 4).map((title) => ada.send('DELETE', `/api/cards/${board.cards[title]}`)),
      ...[1, 2, 3].map((i) => ada.send('POST', `/api/lists/${list}/cards`, { title: `n${i}` })),
    ]);
    expect((await titlesOn(ada, board.id))[0]).toHaveLength(7);
  });
});

describe('a card of a board the user is not on', () => {
  it('gets 404 for a stranger and for a removed member, and stays', async () => {
    const { ada, grace, board, card } = await setup();
    const eve = await signedUp(app.url, 'Eve');
    await ada.send('DELETE', `/api/boards/${board.id}/members/${grace.id}`);
    for (const each of [eve, grace]) {
      expect((await each.send('PATCH', `/api/cards/${card}`, { title: 'x' })).status).toBe(404);
      expect((await each.send('DELETE', `/api/cards/${card}`)).status).toBe(404);
    }
    expect(await titlesOn(ada, board.id)).toEqual([['a'], []]);
  });
});

describe('the cards of a member who is gone', () => {
  it.each(['removed', 'left'])('are unassigned on that board when they are %s', async (how) => {
    const { ada, grace, board, card } = await setup(['a', 'b']);
    const other = await boardWith(grace, { Own: ['mine'] });
    await ada.send('PATCH', `/api/cards/${card}`, { assigneeId: grace.id });
    await ada.send('PATCH', `/api/cards/${board.cards.b}`, { assigneeId: ada.id });
    await grace.send('PATCH', `/api/cards/${other.cards.mine}`, { assigneeId: grace.id });

    const by = how === 'left' ? grace : ada;
    expect((await by.send('DELETE', `/api/boards/${board.id}/members/${grace.id}`)).status).toBe(204);

    expect(await cardOn(ada, board.id, card)).toMatchObject({ assigneeId: null });
    expect(await cardOn(ada, board.id, board.cards.b!)).toMatchObject({ assigneeId: ada.id });
    expect(await cardOn(grace, other.id, other.cards.mine!)).toMatchObject({ assigneeId: grace.id });
  });

  it('are never left assigned by an assignment made at the same time', async () => {
    const titles = Array.from({ length: 10 }, (_, i) => `c${i}`);
    const { ada, grace, board } = await setup(titles);
    const assign = (title: string) => ada.send('PATCH', `/api/cards/${board.cards[title]}`, { assigneeId: grace.id });
    await Promise.all([
      ...titles.slice(0, 5).map(assign),
      ada.send('DELETE', `/api/boards/${board.id}/members/${grace.id}`),
      ...titles.slice(5).map(assign),
    ]);
    for (const title of titles) {
      expect(await cardOn(ada, board.id, board.cards[title]!)).toMatchObject({ assigneeId: null });
    }
  });
});
