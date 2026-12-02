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

test('wanted: reminders, an 8:30 card with the day\'s blocks, and a reminder as each block starts', () => {
  const big = { id: 's', text: 'Write intro', est: 90, done: false };
  const data = { ...blank(), holidays: '', tasks: [
    newTask({ id: 'a', title: 'Rent', due: '2026-12-20', remind: 'at', est: 10 }),
    newTask({ id: 'b', title: 'Old', due: '2026-11-01', remind: 'at', done: true }),
    newTask({ id: 'c', title: 'Essay', kind: 'life', due: '2026-12-20', steps: [big, { ...big, id: 't', text: 'Edit' }] }),
  ] };
  const list = wanted(data, new Date(2026, 11, 1, 7)); // Tue 07:00
  assert.ok(list.some(n => n.title === 'Rent'));
  assert.ok(!list.some(n => n.title === 'Old'));
  const today = list.filter(n => n.schedule.at.getDate() === 1);
  const card = today.find(n => n.kind === 'morning');
  assert.equal(card.schedule.at.getHours() * 60 + card.schedule.at.getMinutes(), 8 * 60 + 30);
  assert.equal(card.title, 'Today: Rent');
  assert.equal(card.body, 'After breakfast: Rent · After dinner: Essay');
  const blocks = today.filter(n => n.kind === 'block');
  assert.deepEqual(blocks.map(n => [n.title, n.schedule.at.getHours()]), [['After breakfast → Rent', 9], ['After dinner → Essay', 20]]);
  assert.equal(blocks[0].body, 'Open: Rent · about 10 min');
  assert.equal(blocks[1].body, 'Open: Write intro · about 90 min');
  const later = wanted(data, new Date(2026, 11, 1, 10)).filter(n => n.schedule.at.getDate() === 1);
  assert.deepEqual(later.map(n => n.title), ['After dinner → Essay']); // the card and 9:00 have passed
  assert.equal(new Set(list.map(n => n.id)).size, list.length);
});

test('no day notifications on a pause day', () => {
  const data = { ...blank(), holidays: '', days: { '2026-12-01': { mode: 'pause' } }, tasks: [newTask({ id: 'a', title: 'Rent', due: '2026-12-20', est: 10 })] };
  const days = wanted(data, new Date(2026, 11, 1, 7)).filter(n => n.kind);
  assert.ok(days.length > 0);
  assert.ok(!days.some(n => n.schedule.at.getDate() === 1));
});
