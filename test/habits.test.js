import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanHabits, habitDay, dueNow, breakFor, logHabit, unlog, doneOn, weekOf, habitNotifications, SUGGESTED } from '../www/js/habits.js';

const at = (d, h, m = 0) => new Date(2026, 11, d, h, m); // Dec 2026; the 2nd is a Wednesday
const H = cleanHabits([
  { id: 'vit', name: 'Vitamins', type: 'time', time: '08:30', min: 0 },
  { id: 'cre', name: 'Creatine', type: 'time', time: '21:00', min: 0 },
  { id: 'str', name: 'Stretch', type: 'time', time: '23:00', min: 30, days: [1, 2, 3, 4, 5] },
  { id: 'set', name: 'Do a set', type: 'break', min: 2, after: 15, perDay: 2 },
]);
const data = (log = [], days = {}) => ({ habits: H, habitLog: log, days });

test('cleanHabits keeps valid habits and fixes the rest', () => {
  const c = cleanHabits([{ name: '  Read ', type: 'time', time: '7:00', min: -3, days: [9, 1, 1] }, { type: 'break' }, null, 'x']);
  assert.equal(c.length, 2);
  assert.deepEqual([c[0].name, c[0].time, c[0].min, c[0].days], ['Read', '09:00', 0, [1]]);
  assert.deepEqual([c[1].name, c[1].after, c[1].perDay, c[1].days], ['Habit', 15, 3, [0, 1, 2, 3, 4, 5, 6]]);
  assert.ok(c[0].id && c[1].id && c[0].id !== c[1].id);
  assert.deepEqual(cleanHabits(undefined), []);
  assert.ok(SUGGESTED.length >= 4);
});

test('a habit day runs from 3:00 to 3:00, so the 23:00 stretch is still today at 1 am', () => {
  assert.equal(habitDay(at(2, 1)), '2026-12-01');
  assert.equal(habitDay(at(2, 3)), '2026-12-02');
});

test('time habits are due from their time until the day turns, until done or skipped', () => {
  assert.deepEqual(dueNow(data(), at(2, 8)).map(h => h.id), []);
  assert.deepEqual(dueNow(data(), at(2, 9)).map(h => h.id), ['vit']);
  assert.deepEqual(dueNow(data(), at(2, 23, 30)).map(h => h.id), ['vit', 'cre', 'str']);
  assert.deepEqual(dueNow(data(), at(3, 1)).map(h => h.id), ['vit', 'cre', 'str']); // still Wednesday's
  const d = logHabit(logHabit(data(), 'vit', true, at(2, 9)), 'cre', false, at(2, 21));
  assert.deepEqual(dueNow(d, at(2, 23, 30)).map(h => h.id), ['str']);
  assert.deepEqual(dueNow(data(), at(5, 23, 30)).map(h => h.id), ['vit', 'cre']); // Saturday: no stretch
});

test('between-task habits follow steps long enough, up to their daily limit, never on a pause day', () => {
  assert.equal(breakFor(data(), 10, at(2, 10)), null);
  assert.equal(breakFor(data(), 15, at(2, 10)).id, 'set');
  const twice = [1, 2].reduce(d => logHabit(d, 'set', true, at(2, 11)), data());
  assert.equal(breakFor(twice, 30, at(2, 12)), null);
  assert.equal(breakFor(logHabit(data(), 'set', false, at(2, 11)), 30, at(2, 12)).id, 'set'); // a skip does not use one up
  assert.equal(breakFor(data([], { '2026-12-02': { mode: 'pause' } }), 30, at(2, 12)), null);
});

test('log, undo, and the week as done counts', () => {
  const d = logHabit(logHabit(data(), 'vit', true, at(1, 9)), 'vit', true, at(2, 9));
  assert.equal(doneOn(d, 'vit', '2026-12-02'), 1);
  assert.equal(unlog(d, 'vit', '2026-12-02').habitLog.length, 1);
  assert.equal(data().habitLog.length, 0);
  assert.deepEqual(weekOf(d, 'vit', at(2, 12)), [0, 1, 1, 0, 0, 0, 0]); // Mon..Sun
});

test('notifications for time habits on their days, with a Done action', () => {
  const list = habitNotifications(data(), at(2, 22));
  const wed = list.filter(n => n.schedule.at.getDate() === 2);
  assert.deepEqual(wed.map(n => n.title), ['Stretch']); // 8:30 and 21:00 have passed
  assert.equal(wed[0].actionTypeId, 'HABIT');
  assert.deepEqual(wed[0].extra, { habitId: 'str', date: '2026-12-02' });
  assert.equal(wed[0].body, '30 min');
  assert.ok(!list.some(n => n.title === 'Stretch' && n.schedule.at.getDay() === 6));
  assert.equal(list.find(n => n.title === 'Vitamins').body, 'Tap Done when it is done');
  const done = logHabit(data(), 'str', true, at(2, 21));
  assert.ok(!habitNotifications(done, at(2, 22)).some(n => n.schedule.at.getDate() === 2));
});
