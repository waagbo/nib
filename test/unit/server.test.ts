import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hashPassword, verifyPassword } from '../../src/server/auth.js';
import { placeAt } from '../../src/server/order.js';
import * as check from '../../src/server/validate.js';

test('placing puts the id there and the others make room', () => {
  assert.deepEqual(placeAt([1, 2, 3], 3, 0), [3, 1, 2]);
  assert.deepEqual(placeAt([1, 2, 3], 1, 1), [2, 1, 3]);
  assert.deepEqual(placeAt([1, 2], 9, 1), [1, 9, 2]);
  assert.deepEqual(placeAt([1, 2, 3], 1, 50), [2, 3, 1]);
});

test('a due date must be a real day', () => {
  assert.equal(check.dueDate('2028-02-29'), '2028-02-29');
  assert.equal(check.dueDate(null), null);
  for (const value of ['2027-02-29', '2027-13-01', '2027-3-1', '0000-01-01', 'soon', '', 20270301]) {
    assert.throws(() => check.dueDate(value), { status: 400 }, String(value));
  }
});

test('text is trimmed, limited and required', () => {
  assert.equal(check.requiredText('  Plan  ', 'name', 10), 'Plan');
  for (const value of [undefined, '   ', 5, 'x'.repeat(11), 'a\0b']) {
    assert.throws(() => check.requiredText(value, 'name', 10), { status: 400 });
  }
});

test('emails are lower-cased and passwords have a minimum length', () => {
  assert.equal(check.email(' Ada@Example.COM '), 'ada@example.com');
  assert.throws(() => check.email('ada'), { status: 400 });
  assert.throws(() => check.newPassword('1234567'), { status: 400 });
  assert.equal(check.newPassword(' 234567 '), ' 234567 ');
});

test('positions and ids are whole numbers in range', () => {
  assert.equal(check.position(0), 0);
  for (const value of [-1, 1.5, '1', null]) assert.throws(() => check.position(value), { status: 400 });
  for (const value of [0, 2 ** 31, '1']) assert.throws(() => check.id(value, 'listId'), { status: 400 });
});

test('a password is stored salted and hashed, and checks out only when right', async () => {
  const [first, second] = await Promise.all([hashPassword('correct horse'), hashPassword('correct horse')]);
  assert.notEqual(first, second);
  assert.ok(!first.includes('correct horse'));
  assert.equal(await verifyPassword('correct horse', first), true);
  assert.equal(await verifyPassword('wrong horse', first), false);
});
