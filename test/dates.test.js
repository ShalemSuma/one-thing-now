import { test } from 'node:test';
import assert from 'node:assert/strict';
import { iso, parseD, holidaySet, countDays, stepBack, isBusinessDay, isIsoDate } from '../www/js/dates.js';

const hs = holidaySet('2026-12-25 Christmas\nnot a date\n2027-01-15 Pongal');

test('holidaySet ignores junk lines', () => { assert.deepEqual([...hs], ['2026-12-25', '2027-01-15']); });
test('isIsoDate', () => { assert.ok(isIsoDate('2026-12-01')); assert.ok(!isIsoDate('12/01/2026')); assert.ok(!isIsoDate(null)); });
test('business days skip weekends and holidays', () => {
  assert.ok(isBusinessDay(parseD('2026-12-24'), hs));
  assert.ok(!isBusinessDay(parseD('2026-12-25'), hs));
  assert.ok(!isBusinessDay(parseD('2026-12-26'), hs));
});
test('countDays work vs life', () => {
  const a = parseD('2026-12-21'), b = parseD('2026-12-27');
  assert.equal(countDays(a, b, 'work', hs), 4);
  assert.equal(countDays(a, b, 'life', hs), 7);
});
test('stepBack over a holiday weekend', () => {
  assert.equal(iso(stepBack(parseD('2026-12-28'), 1, 'work', hs)), '2026-12-24');
  assert.equal(iso(stepBack(parseD('2026-12-28'), 1, 'life', hs)), '2026-12-27');
});
