import { test } from 'node:test';
import assert from 'node:assert/strict';
import { firstStale, letGo, settle, smaller, STALE_DAYS } from '../www/js/stale.js';
import { newTask, reopenTask } from '../www/js/tasks.js';

const TODAY = new Date(2026, 11, 10);
const d = tasks => ({ tasks, log: [] });

test('a task more than 3 days past its date is offered once', () => {
  assert.equal(STALE_DAYS, 3);
  const ts = [
    newTask({ id: 'recent', due: '2026-12-08' }),
    newTask({ id: 'old', due: '2026-12-01' }),
    newTask({ id: 'older', due: '2026-11-20', nudged: true }),
    newTask({ id: 'done', due: '2026-11-01', done: true }),
  ];
  assert.equal(firstStale(ts, TODAY).id, 'old');
  assert.equal(firstStale([ts[0]], TODAY), null);
});

test('let it go closes the task quietly: no log entry, marked dropped, reopen clears it', () => {
  const data = d([newTask({ id: 'a', due: '2026-12-01' })]);
  const next = letGo(data, 'a', 5);
  assert.deepEqual([next.tasks[0].done, next.tasks[0].dropped, next.tasks[0].doneAt], [true, true, 5]);
  assert.equal(next.log.length, 0);
  assert.equal(data.tasks[0].done, false);
  assert.equal(reopenTask(next, 'a').tasks[0].dropped, false);
});

test('settle gives a new date and stops asking; smaller adds a two-minute first step', () => {
  const data = d([newTask({ id: 'a', due: '2026-12-01', steps: [{ id: 's', text: 'Write intro', est: 30, done: false, actual: null }] })]);
  const moved = settle(data, 'a', '2026-12-12');
  assert.deepEqual([moved.tasks[0].due, moved.tasks[0].nudged], ['2026-12-12', true]);
  assert.equal(settle(data, 'a').tasks[0].due, '2026-12-01');
  const s = smaller(data, 'a');
  assert.equal(s.tasks[0].steps.length, 2);
  assert.equal(s.tasks[0].steps[0].est, 2);
  assert.match(s.tasks[0].steps[0].text, /Write intro/);
  assert.equal(s.tasks[0].nudged, true);
  const bare = smaller(d([newTask({ id: 'b', title: 'Call bank' })]), 'b');
  assert.equal(bare.tasks[0].steps.length, 2);
});
