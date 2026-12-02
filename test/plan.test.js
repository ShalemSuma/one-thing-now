import { test } from 'node:test';
import assert from 'node:assert/strict';
import { iso, parseD } from '../www/js/dates.js';
import { speedFactor, plan, rank, openSteps, isOpen, nextUndated } from '../www/js/plan.js';

const now = parseD('2026-12-01');
const data = (tasks, log = []) => ({ tasks, log, holidays: '', settings: { workMin: 180, lifeMin: 90 } });
const task = (o) => ({ id: 'a', title: 'Report', kind: 'work', due: '2026-12-11', stakes: 2, steps: [{ id: 's', text: 'Open', est: 300, done: false }], ...o });

test('speedFactor needs 3 samples then uses clamped median', () => {
  assert.deepEqual(speedFactor([{ est: 10, actual: 20 }]), { f: 1, n: 1 });
  const log = [10, 20, 30].map(a => ({ est: 10, actual: a }));
  assert.equal(speedFactor(log).f, 2);
  assert.equal(speedFactor([{ est: 1, actual: 50 }, { est: 1, actual: 50 }, { est: 1, actual: 50 }]).f, 3);
});

test('work plan counts business days backwards with buffer', () => {
  const p = plan(task(), data([]), now);
  assert.equal(iso(p.target), '2026-12-09');
  assert.equal(iso(p.startBy), '2026-12-08');
  assert.equal(p.slack, 5);
  assert.equal(p.status, 'go');
});

test('life plan counts every day', () => {
  const p = plan(task({ kind: 'life' }), data([]), now);
  assert.equal(iso(p.startBy), '2026-12-06');
});

test('overdue is late', () => {
  assert.equal(plan(task({ due: '2026-11-30' }), data([]), now).status, 'late');
});

test('pace factor stretches the plan', () => {
  const slow = [1, 2, 3].map(() => ({ est: 10, actual: 30 }));
  assert.ok(plan(task(), data([], slow), now).need > plan(task(), data([]), now).need);
});

test('rank puts high stakes ahead of slightly earlier low stakes; skips undated and done', () => {
  const t1 = task({ id: '1', due: '2026-12-10', stakes: 1, steps: [] });
  const t2 = task({ id: '2', due: '2026-12-11', stakes: 3, steps: [] });
  const t3 = task({ id: '3', due: '', steps: [] });
  const t4 = task({ id: '4', done: true, steps: [] });
  assert.deepEqual(rank(data([t1, t2, t3, t4]), now).map(x => x.t.id), ['2', '1']);
});

test('task without steps is its own single step', () => {
  assert.equal(openSteps({ id: 'x', title: 'Call bank', steps: [] })[0].text, 'Call bank');
  assert.ok(!isOpen({ id: 'x', title: 'y', done: true, steps: [] }));
});

test('nextUndated prefers a started task, then higher stakes, then the oldest', () => {
  const step = done => ({ id: 's' + Math.random(), text: 'x', est: 10, done });
  const fresh = task({ id: 'fresh', due: '', stakes: 3, created: 1, steps: [step(false)] });
  const started = task({ id: 'started', due: '', stakes: 1, created: 5, steps: [step(true), step(false)] });
  const old = task({ id: 'old', due: '', stakes: 1, created: 0, steps: [step(false)] });
  const dated = task({ id: 'dated', due: '2026-12-10' });
  assert.equal(nextUndated(data([fresh, old, started, dated])).id, 'started');
  assert.equal(nextUndated(data([old, fresh])).id, 'fresh');
  assert.equal(nextUndated(data([task({ id: 'b', due: '', stakes: 1, created: 9 }), old])).id, 'old');
  assert.equal(nextUndated(data([dated])), null);
});
