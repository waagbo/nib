import { describe, expect, it } from 'vitest';
import { isPassed } from '../../src/web/due.js';

describe('a due date is marked passed', () => {
  // new Date(y, m, d, h, min) is the viewer's local time.
  it('not on the day itself, even late in the evening', () => {
    expect(isPassed('2027-03-01', new Date(2027, 2, 1, 23, 59))).toBe(false);
  });
  it('from the first minute of the day after', () => {
    expect(isPassed('2027-03-01', new Date(2027, 2, 2, 0, 0))).toBe(true);
  });
  it('not before the day', () => {
    expect(isPassed('2027-03-01', new Date(2027, 1, 28, 12))).toBe(false);
  });
  it('across a year', () => {
    expect(isPassed('2026-12-31', new Date(2027, 0, 1))).toBe(true);
  });
  it('never when there is none', () => {
    expect(isPassed(null, new Date())).toBe(false);
  });
});
