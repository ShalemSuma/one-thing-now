import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reminderAt, wanted } from '../www/js/notify.js';
import { blank } from '../www/js/store.js';
import { newTask } from '../www/js/tasks.js';

test('reminder times', () => {
  assert.equal(reminderAt(newTask({ due: '2026-12-05', time: '17:00', remind: '1h' })).getHours(), 16);
  assert.equal(reminderAt(newTask({ due: '2026-12-05', remind: 'at' })).getHours(), 9);
  assert.equal(reminderAt(newTask({ due: '2026-12-05', remind: 'morning' })).getHours(), 8);
  assert.equal(reminderAt(newTask({ due: '2026-12-05', remind: '1d', time: '10:00' })).getDate(), 4);
  assert.equal(reminderAt(newTask({ due: '2026-12-05', remind: 'none' })), null);
  assert.equal(reminderAt(newTask({ remind: 'at' })), null);
});

test('wanted: future reminders plus one 9:00 morning card per planned day, not one nudge per task', () => {
  const big = { id: 's', text: 'Write intro', est: 90, done: false };
  const data = { ...blank(), holidays: '', tasks: [
    newTask({ id: 'a', title: 'Rent', due: '2026-12-20', remind: 'at', est: 10 }),
    newTask({ id: 'b', title: 'Old', due: '2026-11-01', remind: 'at', done: true }),
    newTask({ id: 'c', title: 'Essay', kind: 'life', due: '2026-12-20', steps: [big, { ...big, id: 't', text: 'Edit' }] }),
  ] };
  const list = wanted(data, new Date(2026, 11, 1, 7)); // Tue 07:00: today's card is still ahead
  assert.ok(list.some(n => n.title === 'Rent'));
  assert.ok(!list.some(n => n.title === 'Old'));
  assert.ok(!list.some(n => /^Start today/.test(n.title)));
  const cards = list.filter(n => n.kind === 'morning');
  assert.equal(cards[0].schedule.at.getTime(), new Date(2026, 11, 1, 9).getTime());
  assert.equal(cards[0].title, 'Today: Rent');
  assert.match(cards[0].body, /First step: Rent · about 10 min · 2 things planned/);
  assert.equal(new Set(cards.map(n => n.schedule.at.toDateString())).size, cards.length); // one per day
  assert.ok(!wanted(data, new Date(2026, 11, 1, 10)).some(n => n.kind === 'morning' && n.schedule.at.getDate() === 1)); // 09:00 passed
  assert.equal(new Set(list.map(n => n.id)).size, list.length);
});

test('no morning card on a pause day', () => {
  const data = { ...blank(), holidays: '', days: { '2026-12-01': { mode: 'pause' } }, tasks: [newTask({ id: 'a', title: 'Rent', due: '2026-12-20', est: 10 })] };
  const cards = wanted(data, new Date(2026, 11, 1, 7)).filter(n => n.kind === 'morning');
  assert.ok(cards.length > 0);
  assert.ok(!cards.some(n => n.schedule.at.getDate() === 1));
});
