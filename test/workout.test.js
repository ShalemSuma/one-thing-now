import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseItem, setsFor, setLabel, hasPlan } from '../www/js/workout.js';
import { cleanHabits, dueNow, breakFor, logHabit, currentSet, habitNotifications } from '../www/js/habits.js';

const at = (d, h, m = 0) => new Date(2026, 11, d, h, m); // Dec 2026: the 7th is a Monday, the 10th a Thursday, the 6th a Sunday
const item = (id, text) => ({ id, text, done: false });
const LISTS = [
  { id: 'A', name: 'Day A', type: 'check', body: '', items: [item('a1', 'Bulgarian split squat (per leg) ×2'), item('a2', 'Feet-elevated push-up / Incline DB press x1'), item('a3', 'Suitcase hold ×1-2')] },
  { id: 'B', name: 'Day B', type: 'check', body: '', items: [item('b1', 'One-arm DB row ×3')] },
];
const PLAN = ['', 'A', 'B', '', 'A', 'B', '']; // Sunday first: Mon A, Tue B, Thu A, Fri B
const habit = (extra = {}) => cleanHabits([{ id: 'set', name: 'Do a set', type: 'every', time: '09:00', until: '21:00', every: 60, plan: PLAN, ...extra }])[0];
const data = (log = [], h = habit()) => ({ habits: [h], habitLog: log, checklists: LISTS, days: {} });

test('parseItem reads the number of sets, alternatives and optional sets', () => {
  assert.deepEqual(parseItem('Bulgarian split squat (per leg) ×3'), { names: ['Bulgarian split squat (per leg)'], sets: 3, most: 3 });
  assert.deepEqual(parseItem('Push-up / Incline DB press x 2'), { names: ['Push-up', 'Incline DB press'], sets: 2, most: 2 });
  assert.deepEqual(parseItem('Suitcase hold ×1–2'), { names: ['Suitcase hold'], sets: 1, most: 2 });
  assert.deepEqual(parseItem('Box jump'), { names: ['Box jump'], sets: 1, most: 1 }, 'no count: one set; "x" inside a word is not a count');
  assert.equal(parseItem('Plank ×99').sets, 20, 'capped');
});

test('a habit keeps a list per weekday; unknown shapes are dropped', () => {
  assert.deepEqual(habit().plan, PLAN);
  assert.equal(hasPlan(habit()), true);
  assert.equal(cleanHabits([{ name: 'x', plan: 'nope' }])[0].plan, undefined);
  assert.equal(cleanHabits([{ name: 'x', plan: ['', '', '', '', '', '', ''] }])[0].plan, undefined, 'all empty: no plan');
  assert.equal(hasPlan(cleanHabits([{ name: 'x' }])[0]), false);
});

test("the day's sets in order, switching alternatives each time that day comes round", () => {
  const mon = setsFor(data(), habit(), '2026-12-07');
  assert.deepEqual(mon.map(s => [s.name, s.set, s.of, s.optional]), [
    ['Bulgarian split squat (per leg)', 1, 2, false], ['Bulgarian split squat (per leg)', 2, 2, false],
    ['Feet-elevated push-up', 1, 1, false], ['Suitcase hold', 1, 2, false], ['Suitcase hold', 2, 2, true],
  ]);
  assert.equal(setsFor(data(), habit(), '2026-12-10')[2].name, 'Incline DB press', 'Thursday gets the other one');
  assert.equal(setsFor(data(), habit(), '2026-12-14')[2].name, 'Feet-elevated push-up', 'next Monday switches back');
  assert.deepEqual(setsFor(data(), habit(), '2026-12-06'), [], 'Sunday has no list');
  assert.deepEqual(setsFor({ ...data(), checklists: [] }, habit(), '2026-12-07'), [], 'a deleted list: nothing');
  assert.equal(setLabel(mon[0]), 'Set 1 of 2');
  assert.equal(setLabel(mon[4]), 'Set 2 of 2 · optional');
});

test('each Done moves to the next set; Skip keeps it; the habit rests when the sets are done or there is no list', () => {
  assert.equal(currentSet(data(), habit(), '2026-12-07').set, 1);
  const one = logHabit(data(), 'set', true, at(7, 9, 5));
  assert.deepEqual([currentSet(one, habit(), '2026-12-07').name, currentSet(one, habit(), '2026-12-07').set], ['Bulgarian split squat (per leg)', 2]);
  const skipped = logHabit(one, 'set', false, at(7, 10, 5));
  assert.equal(currentSet(skipped, habit(), '2026-12-07').set, 2);
  assert.deepEqual(dueNow(data(), at(6, 12)), [], 'Sunday: nothing to do');
  const tue = logHabit(data(), 'set', true, at(8, 9, 5)); // Day B has 3 sets
  const allDone = logHabit(logHabit(tue, 'set', true, at(8, 10, 5)), 'set', true, at(8, 11, 5));
  assert.equal(currentSet(allDone, habit(), '2026-12-08'), null);
  assert.deepEqual(dueNow(allDone, at(8, 12)), [], 'all sets done for today');
  assert.deepEqual(dueNow(data(), at(7, 12)).map(h => h.id), ['set']);
  const brk = habit({ type: 'break', perDay: 20 });
  assert.equal(breakFor(data([], brk), 30, at(6, 12)), null, 'between-task habits follow the plan too');
});

test("the reminder names the set it will be, going on from what is done, and stops when the sets run out", () => {
  const d = logHabit(data(), 'set', true, at(7, 9, 5));
  const today = habitNotifications(d, at(7, 9, 30)).filter(n => n.schedule.at.getDate() === 7);
  assert.deepEqual(today.map(n => [n.schedule.at.getHours(), n.title, n.body]), [[10, 'Bulgarian split squat (per leg)', 'Set 2 of 2']],
    'only the next one: the one after it is set once this is answered');
  const sunday = habitNotifications(data(), at(6, 8)).filter(n => n.schedule.at.getDate() === 6);
  assert.deepEqual(sunday, []);
});

test('an unanswered reminder is not followed by another for the same set; answering it sets up the next', () => {
  const d = logHabit(data(), 'set', true, at(7, 9, 5)); // 10:00 rang, nothing tapped
  const later = habitNotifications(d, at(7, 10, 30)).filter(n => n.schedule.at.getDate() === 7);
  assert.deepEqual(later, [], 'the 11:00 one would only repeat Set 2 of 2');
  const answered = logHabit(d, 'set', true, at(7, 10, 40));
  assert.deepEqual(habitNotifications(answered, at(7, 10, 40)).filter(n => n.schedule.at.getDate() === 7).map(n => [n.schedule.at.getHours(), n.title]),
    [[11, 'Feet-elevated push-up']]);
});
