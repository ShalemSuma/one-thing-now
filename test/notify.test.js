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

test('wanted includes future reminders and start-by nudges only', () => {
  const data = { ...blank(), holidays: '', tasks: [newTask({ id: 'a', title: 'Rent', due: '2026-12-20', remind: 'at' }), newTask({ id: 'b', title: 'Old', due: '2026-11-01', remind: 'at' })] };
  const list = wanted(data, new Date(2026, 11, 1, 10));
  assert.ok(list.some(n => n.title === 'Rent'));
  assert.ok(list.some(n => n.title === 'Start today: Rent'));
  assert.ok(!list.some(n => n.title === 'Old'));
  assert.equal(new Set(list.map(n => n.id)).size, list.length);
});
