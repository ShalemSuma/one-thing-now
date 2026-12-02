import { test } from 'node:test';
import assert from 'node:assert/strict';
import { agenda } from '../www/js/agenda.js';
import { schedule } from '../www/js/schedule.js';

let n = 0;
const steps = (...m) => m.map(x => ({ id: `s${n++}`, text: `step ${n}`, est: x, done: false }));
const task = o => ({ list: 'Work', kind: 'work', stakes: 2, due: '2026-12-20', time: '', done: false, created: n++, steps: [], ...o });
const data = (tasks, extra = {}) => ({ tasks, log: [], holidays: '', days: {}, settings: {}, ...extra });

test("the day's blocks get the planned tasks in plan order, each block up to its size", () => {
  const d = data([
    task({ id: 'A', title: 'Report', due: '2026-12-03', steps: steps(60, 90) }), // 150: breakfast 120 + 30 of lunch
    task({ id: 'B', title: 'Slides', steps: steps(60) }),
    task({ id: 'C', title: 'Kant', kind: 'life', list: 'Personal', steps: steps(30) }),
  ]);
  const now = new Date(2026, 11, 2, 7);
  const a = agenda(d, schedule(d, now), now, now);
  assert.deepEqual(a.map(b => [b.name, b.items.map(i => [i.id, Math.round(i.mins)])]), [
    ['After breakfast', [['A', 120]]],
    ['After lunch', [['A', 30], ['B', 60]]],
    ['After dinner', [['C', 30]]],
  ]);
});

test('today skips closed blocks and fills the open one with what is left of it', () => {
  const d = data([task({ id: 'A', title: 'Report', steps: steps(60) })]);
  const now = new Date(2026, 11, 2, 14);
  const a = agenda(d, schedule(d, now), now, now);
  assert.deepEqual(a.map(b => b.name), ['After lunch']);
  assert.equal(a[0].items[0].id, 'A');
});

test('a later day, and a pause day with nothing', () => {
  const d = data([task({ id: 'A', title: 'Report', steps: steps(60, 60, 60, 60, 60, 60) })]);
  const now = new Date(2026, 11, 2, 7);
  const thu = agenda(d, schedule(d, now), new Date(2026, 11, 3), now);
  assert.deepEqual(thu.map(b => [b.name, Math.round(b.items[0].mins)]), [['After breakfast', 60]]);
  const paused = { ...d, days: { '2026-12-02': { mode: 'pause' } } };
  assert.deepEqual(agenda(paused, schedule(paused, now), now, now), []);
});
