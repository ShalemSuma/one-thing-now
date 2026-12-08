import { test } from 'node:test';
import assert from 'node:assert/strict';
import { workTotals, habitTotals, foldOld, cleanTotals } from '../www/js/stats.js';
import { normalize } from '../www/js/store.js';
import { completeStep } from '../www/js/tasks.js';
import { newTask } from '../www/js/tasks.js';

// Wednesday 9 Dec 2026, midday. The week runs Mon 7 → Sun 13.
const NOW = new Date(2026, 11, 9, 12, 0);
const at = (y, m, d, h = 10) => new Date(y, m, d, h).getTime();
const step = (date, mins, o = {}) => ({ taskId: 't', text: 's', est: mins, actual: null, date, at: new Date(`${date}T10:00`).getTime(), ...o });
const tick = (habitId, date, done = true) => ({ habitId, date, at: new Date(`${date}T10:00`).getTime(), done });

test('work is counted for this week, month, year and all time', () => {
  const data = { tasks: [], log: [
    step('2026-12-08', 30, { end: true }), step('2026-12-02', 20), step('2026-03-01', 10, { actual: 15, end: true }), step('2025-06-01', 60),
  ] };
  const w = workTotals(data, NOW);
  assert.deepEqual(w.week, { tasks: 1, steps: 1, mins: 30 });
  assert.deepEqual(w.month, { tasks: 1, steps: 2, mins: 50 });
  assert.deepEqual(w.year, { tasks: 2, steps: 3, mins: 65 });
  assert.deepEqual(w.all, { tasks: 2, steps: 4, mins: 125 });
  assert.equal(w.since, '2025-06-01');
});

test('a finished task counts once, whether the log says so or only the task does', () => {
  const doneAt = at(2026, 11, 8);
  const data = { tasks: [
    { id: 'a', done: true, doneAt }, // older entry without the end mark: matched by time
    { id: 'b', done: true, doneAt: at(2026, 11, 7) }, // finished by an edit, no log entry
    { id: 'c', done: true, dropped: true, doneAt: at(2026, 11, 7) }, // let go: not finished
  ], log: [{ taskId: 'a', text: 'x', est: 5, date: '2026-12-08', at: doneAt }] };
  assert.equal(workTotals(data, NOW).week.tasks, 2);
});

test('finishing the last step marks the log entry as the end of the task', () => {
  const t = newTask({ id: 't', title: 'Two', steps: [{ id: 's1', text: 'a', est: 5 }, { id: 's2', text: 'b', est: 5 }] });
  let d = { tasks: [t], log: [], active: null, holidays: '' };
  d = completeStep(d, 't', 's1', 5, at(2026, 11, 8));
  d = completeStep(d, 't', 's2', 5, at(2026, 11, 8, 11));
  assert.deepEqual(d.log.map(l => !!l.end), [false, true]);
});

test('each habit counts its Dones (not skips) per period, by habit day', () => {
  const data = { habits: [{ id: 'h1', name: 'Vitamins', type: 'time' }, { id: 'h2', name: 'Water', type: 'every' }], habitLog: [
    tick('h1', '2026-12-07'), tick('h1', '2026-12-08', false), tick('h1', '2026-11-30'), tick('h1', '2026-01-04'),
    tick('h2', '2026-12-09'), tick('h2', '2026-12-09'), tick('gone', '2026-12-09'),
  ] };
  const [v, w] = habitTotals(data, NOW);
  assert.deepEqual([v.name, v.week, v.month, v.year, v.all], ['Vitamins', 1, 1, 3, 3]);
  assert.deepEqual([w.name, w.week, w.month, w.year, w.all], ['Water', 2, 2, 2, 2]);
  assert.equal(habitTotals(data, NOW).length, 2); // a deleted habit has no row
});

test('entries past the log limits are folded into month totals, so the counts stay the same', () => {
  const data = { tasks: [], habits: [{ id: 'h1', name: 'Stretch', type: 'time' }],
    log: [step('2025-05-02', 10, { end: true }), step('2025-05-03', 20), step('2026-12-08', 30, { end: true })],
    habitLog: [tick('h1', '2025-05-02'), tick('h1', '2025-05-03', false), tick('h1', '2026-12-08')] };
  const folded = foldOld(data, 1, 1);
  assert.equal(folded.log.length, 1);
  assert.equal(folded.habitLog.length, 1);
  assert.deepEqual(folded.totals.months['2025-05'], { steps: 2, mins: 30, ends: 1, habits: { h1: 1 } });
  assert.deepEqual(workTotals(folded, NOW), workTotals(data, NOW));
  assert.deepEqual(habitTotals(folded, NOW), habitTotals(data, NOW));
  assert.equal(foldOld(folded, 1, 1), folded); // nothing more to fold
  assert.equal(data.log.length, 3); // the original is untouched
});

test('a task finished before the folded entries is not counted twice', () => {
  const doneAt = new Date('2025-05-02T10:00').getTime();
  const data = { tasks: [{ id: 't', done: true, doneAt }], log: [step('2025-05-02', 10), step('2026-12-08', 5)] };
  const folded = foldOld(data, 1, 5000);
  assert.equal(folded.totals.months['2025-05'].ends, 1);
  assert.equal(workTotals(folded, NOW).all.tasks, 1);
});

test('saved totals are checked; junk is dropped', () => {
  const t = cleanTotals({ upTo: 'x', months: { '2025-05': { steps: 3, mins: -4, ends: 1.6, habits: { h1: 2, h2: 'x' } }, bad: { steps: 1 }, '2025-06': null } });
  assert.deepEqual(t, { upTo: 0, since: '', months: { '2025-05': { steps: 3, mins: 0, ends: 2, habits: { h1: 2 } } } });
  assert.deepEqual(cleanTotals(null), { upTo: 0, since: '', months: {} });
  assert.equal(cleanTotals({ since: '2025-05-02' }).since, '2025-05-02');
});

test('loading folds anything past the limits instead of dropping it', () => {
  const log = Array.from({ length: 2003 }, (_, i) => step('2026-01-01', 1, { text: `s${i}` }));
  const d = normalize({ tasks: [], log });
  assert.equal(d.log.length, 2000);
  assert.equal(d.totals.months['2026-01'].steps, 3);
  assert.equal(workTotals(d, NOW).year.steps, 2003);
});
