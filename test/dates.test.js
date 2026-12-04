import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseD, holidaySet, isBusinessDay, isIsoDate } from '../www/js/dates.js';

const hs = holidaySet('2026-12-25 Christmas\nnot a date\n2027-01-15 Pongal');

test('holidaySet ignores junk lines', () => { assert.deepEqual([...hs], ['2026-12-25', '2027-01-15']); });
test('isIsoDate', () => { assert.ok(isIsoDate('2026-12-01')); assert.ok(!isIsoDate('12/01/2026')); assert.ok(!isIsoDate(null)); });
test('business days skip weekends and holidays', () => {
  assert.ok(isBusinessDay(parseD('2026-12-24'), hs));
  assert.ok(!isBusinessDay(parseD('2026-12-25'), hs));
  assert.ok(!isBusinessDay(parseD('2026-12-26'), hs));
});
