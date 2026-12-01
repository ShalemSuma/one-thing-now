import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nextDue, advance } from '../www/js/recur.js';

test('repeat rules', () => {
  assert.equal(nextDue('2026-12-01', 'daily'), '2026-12-02');
  assert.equal(nextDue('2026-12-01', 'weekly'), '2026-12-08');
  assert.equal(nextDue('2026-01-31', 'monthly'), '2026-02-28');
  assert.equal(nextDue('2028-02-29', 'yearly'), '2029-02-28');
  assert.equal(nextDue('2026-12-24', 'weekdays', '2026-12-25 Xmas'), '2026-12-28');
  assert.equal(nextDue('2026-12-01', 'none'), null);
});

test('advance resets steps and moves due', () => {
  const t = { id: 'a', due: '2026-12-01', repeat: 'daily', done: true, steps: [{ id: 's', done: true, actual: 4 }] };
  const n = advance(t, '');
  assert.equal(n.due, '2026-12-02');
  assert.equal(n.done, false);
  assert.equal(n.steps[0].done, false);
  assert.equal(t.steps[0].done, true, 'original untouched');
  assert.equal(advance({ ...t, repeat: 'none' }, ''), null);
});
