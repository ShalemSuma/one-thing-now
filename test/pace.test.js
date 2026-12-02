import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PACE, paceMinutes, recordPace } from '../www/js/pace.js';
import { speedFactor } from '../www/js/plan.js';

const data = () => ({
  tasks: [{ id: 'T', steps: [{ id: 's1', text: 'Draft', est: 20, done: true, actual: 20 }] }],
  log: [{ taskId: 'T', text: 'Draft', est: 20, actual: 20, date: '2026-12-02', at: 111 }],
});

test('each answer turns the minutes shown into the minutes it took', () => {
  assert.deepEqual(PACE.map(p => p.key), ['less', 'planned', 'longer', 'much']);
  assert.equal(paceMinutes('planned', 20), 20);
  assert.equal(paceMinutes('less', 20), 12);
  assert.equal(paceMinutes('longer', 20), 30);
  assert.equal(paceMinutes('much', 20), 50);
  assert.equal(paceMinutes('nonsense', 20), null);
  assert.equal(paceMinutes('much', 400), 600); // capped
});

test('recordPace updates the log entry and its step without touching the original', () => {
  const d = data();
  const next = recordPace(d, 111, 'much', 20);
  assert.equal(next.log[0].actual, 50);
  assert.equal(next.tasks[0].steps[0].actual, 50);
  assert.equal(d.log[0].actual, 20);
  assert.equal(recordPace(d, 999, 'less', 20), d); // unknown entry (undone): no change
  assert.equal(recordPace(d, 111, 'bad', 20), d);
});

test('answers feed the pace factor', () => {
  let d = { tasks: [], log: [1, 2, 3].map(at => ({ taskId: 'x', text: 'x', est: 10, actual: 10, date: '2026-12-01', at })) };
  for (const at of [1, 2, 3]) d = recordPace(d, at, 'much', 10);
  assert.equal(speedFactor(d.log).f, 2.5);
});
