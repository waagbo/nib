import assert from "node:assert/strict";
import { test } from "node:test";
import { isDate, isOverdue } from "../../src/shared/dates.js";
import { placeAt } from "../../src/shared/order.js";

test("placing moves an id and the others make room", () => {
  assert.deepEqual(placeAt([1, 2, 3], 3, 0), [3, 1, 2]);
  assert.deepEqual(placeAt([1, 2, 3], 1, 1), [2, 1, 3]);
});

test("placing takes in a new id, and past the end means last", () => {
  assert.deepEqual(placeAt([1, 2], 9, 1), [1, 9, 2]);
  assert.deepEqual(placeAt([1, 2], 1, 99), [2, 1]);
});

test("only real calendar dates are dates", () => {
  assert.equal(isDate("2028-02-29"), true);
  for (const bad of ["2027-02-29", "2027-13-01", "2027-3-1", "0000-01-01", "tomorrow", ""]) {
    assert.equal(isDate(bad), false, bad);
  }
});

test("a card is overdue from the day after its due date", () => {
  const now = new Date(2027, 2, 1, 23, 59);
  assert.equal(isOverdue("2027-02-28", now), true);
  assert.equal(isOverdue("2027-03-01", now), false);
  assert.equal(isOverdue("2027-03-02", now), false);
});
