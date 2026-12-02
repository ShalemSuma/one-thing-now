import { test } from 'node:test';
import assert from 'node:assert/strict';
import { weekDays, recentWeeks } from '../www/js/progress.js';

const log = [
  { date: '2026-11-30', est: 30, actual: 45 }, // Mon this week
  { date: '2026-12-02', est: 20, actual: null },
  { date: '2026-12-02', est: 0, actual: null }, // whole task ticked from a list: counts as a step, no minutes
  { date: '2026-11-24', est: 60, actual: 60 }, // last week
  { date: '2026-10-01', est: 60, actual: 60 }, // too old
];
const NOW = new Date(2026, 11, 2); // Wed

test('this week runs Monday to Sunday with steps and minutes per day', () => {
  const w = weekDays(log, NOW);
  assert.equal(w.length, 7);
  assert.deepEqual(w.map(x => x.date), ['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06']);
  assert.deepEqual([w[0].steps, w[0].mins], [1, 45]);
  assert.deepEqual([w[2].steps, w[2].mins, w[2].today], [2, 20, true]);
  assert.equal(w[3].future, true);
});

test('recent weeks are totals, newest first', () => {
  const r = recentWeeks(log, NOW, 4);
  assert.deepEqual(r.map(x => x.start), ['2026-11-30', '2026-11-23', '2026-11-16', '2026-11-09']);
  assert.deepEqual([r[0].steps, r[0].mins], [3, 65]);
  assert.deepEqual([r[1].steps, r[1].mins], [1, 60]);
  assert.equal(r[3].steps, 0);
});
