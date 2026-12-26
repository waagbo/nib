import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formatDate, initials, isOverdue, moveCard, today } from '../../src/client/logic.ts';
import type { ListWithCards } from '../../src/shared/types.ts';

const card = (id: number, listId: number, position: number) => ({
  id, listId, position, title: `Card ${id}`, description: '', dueDate: null, assigneeId: null,
});
const lists: ListWithCards[] = [
  { id: 1, name: 'To do', position: 0, cards: [card(1, 1, 0), card(2, 1, 1), card(3, 1, 2)] },
  { id: 2, name: 'Done', position: 1, cards: [] },
];
const ids = (result: ListWithCards[]) => result.map((list) => list.cards.map((c) => c.id));

test('a due date has passed only after its day', () => {
  assert.equal(isOverdue('2027-03-01', '2027-03-02'), true);
  assert.equal(isOverdue('2027-03-01', '2027-03-01'), false);
  assert.equal(isOverdue('2027-03-01', '2027-02-28'), false);
});

test('today is the local date', () => {
  assert.equal(today(new Date(2027, 0, 5, 23, 59)), '2027-01-05');
});

test('the year shows only when it is not this year', () => {
  assert.equal(formatDate('2027-03-01', '2027-01-01'), '1 Mar');
  assert.equal(formatDate('2028-03-01', '2027-01-01'), '1 Mar 2028');
});

test('initials come from the first and last word', () => {
  assert.equal(initials('ada king lovelace'), 'AL');
  assert.equal(initials(' Ada '), 'A');
});

test('a card moves within its list', () => {
  assert.deepEqual(ids(moveCard(lists, 1, 1, 2)), [[2, 3, 1], []]);
  assert.deepEqual(ids(moveCard(lists, 3, 1, 0)), [[3, 1, 2], []]);
});

test('a card moves to an empty list, and takes its new list and position', () => {
  const result = moveCard(lists, 2, 2, 0);
  assert.deepEqual(ids(result), [[1, 3], [2]]);
  assert.deepEqual([result[1]!.cards[0]!.listId, result[0]!.cards[1]!.position], [2, 1]);
});

test('moving an unknown card, or to an unknown list, changes nothing', () => {
  assert.equal(moveCard(lists, 99, 2, 0), lists);
  assert.equal(moveCard(lists, 1, 99, 0), lists);
});
