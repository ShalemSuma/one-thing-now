import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reminderAt, wanted } from '../www/js/notify.js';
import { blank } from '../www/js/store.js';
import { newTask } from '../www/js/tasks.js';

test('reminder times', () => {
  assert.equal(reminderAt(newTask({ due: '2026-12-05', time: '17:00', remind: '1h' })).getHours(), 16);
  assert.equal(reminderAt(newTask({ due: '2026-12-05', remind: 'at' })).getHours(), 9);
  assert.equal(reminderAt(newTask({ due: '2026-12-05', remind: 'morning' })).getMinutes(), 30);
  assert.equal(reminderAt(newTask({ due: '2026-12-05', remind: '1d', time: '10:00' })).getDate(), 4);
  assert.equal(reminderAt(newTask({ due: '2026-12-05', remind: 'none' })), null);
  assert.equal(reminderAt(newTask({ remind: 'at' })), null);
});

test('wanted: reminders, an 8:30 card with the day\'s blocks, and a reminder as each block starts', () => {
  const big = { id: 's', text: 'Write intro', est: 90, done: false };
  const data = { ...blank(), holidays: '', tasks: [
    newTask({ id: 'a', title: 'Rent', due: '2026-12-20', remind: 'at', est: 10 }),
    newTask({ id: 'b', title: 'Old', due: '2026-11-01', remind: 'at', done: true }),
    newTask({ id: 'c', title: 'Essay', due: '2026-12-20', steps: [big, { ...big, id: 't', text: 'Edit' }] }),
  ] };
  const list = wanted(data, new Date(2026, 11, 1, 7)); // Tue 07:00
  assert.ok(list.some(n => n.title === 'Rent'));
  assert.ok(!list.some(n => n.title === 'Old'));
  const today = list.filter(n => n.schedule.at.getDate() === 1);
  const card = today.find(n => n.kind === 'morning');
  assert.equal(card.schedule.at.getHours() * 60 + card.schedule.at.getMinutes(), 8 * 60 + 30);
  assert.equal(card.title, 'Today: Rent');
  assert.equal(card.body, 'After breakfast: Rent, Essay · After lunch: Essay');
  const blocks = today.filter(n => n.kind === 'block');
  assert.deepEqual(blocks.map(n => [n.title, n.schedule.at.getHours()]), [['After breakfast → Rent', 9], ['After lunch → Essay', 13]]);
  assert.equal(blocks[0].body, 'Open: Rent · about 10 min');
  assert.equal(blocks[1].body, 'About 1.2 h planned in this block', 'Essay started in the breakfast block');
  const later = wanted(data, new Date(2026, 11, 1, 10)).filter(n => n.schedule.at.getDate() === 1);
  assert.deepEqual(later.map(n => n.title), ['After lunch → Essay']); // the card and 9:00 have passed
  assert.equal(new Set(list.map(n => n.id)).size, list.length);
});

test('no day notifications on a pause day', () => {
  const data = { ...blank(), holidays: '', days: { '2026-12-01': { mode: 'pause' } }, tasks: [newTask({ id: 'a', title: 'Rent', due: '2026-12-20', est: 10 })] };
  const days = wanted(data, new Date(2026, 11, 1, 7)).filter(n => n.kind);
  assert.ok(days.length > 0);
  assert.ok(!days.some(n => n.schedule.at.getDate() === 1));
});

test('morning-of reminders go into the one 8:30 card instead of separate 8:00 notifications', () => {
  const data = { ...blank(), holidays: '', tasks: [
    newTask({ id: 'a', title: 'Pay rent', due: '2026-12-01', remind: 'morning', est: 10 }),
    newTask({ id: 'b', title: 'Send form', due: '2026-12-01', remind: 'morning', est: 10 }),
    newTask({ id: 'c', title: 'Call bank', due: '2026-12-01', time: '15:00', remind: 'at', est: 10 }),
  ] };
  const list = wanted(data, new Date(2026, 11, 1, 7));
  assert.ok(!list.some(n => n.schedule.at.getHours() === 8 && n.schedule.at.getMinutes() === 0), 'no 8:00 notifications');
  const cards = list.filter(n => n.kind === 'morning' && n.schedule.at.getDate() === 1);
  assert.equal(cards.length, 1);
  assert.match(cards[0].body, /^Due today: Pay rent, Send form/);
  assert.ok(list.some(n => n.title === 'Call bank' && n.schedule.at.getHours() === 15), 'timed reminders stay');
});

test('a pause day still gets a card when something is due that day', () => {
  const data = { ...blank(), holidays: '', days: { '2026-12-01': { mode: 'pause' } }, tasks: [
    newTask({ id: 'a', title: 'Pay rent', due: '2026-12-01', remind: 'morning', est: 10 }),
  ] };
  const today = wanted(data, new Date(2026, 11, 1, 7)).filter(n => n.schedule.at.getDate() === 1);
  assert.deepEqual(today.map(n => [n.kind, n.title, n.body]), [['morning', 'Due today: Pay rent', 'Due today: Pay rent']]);
});

test('a reminder that would ring while paused rings when the pause ends', async () => {
  const { startPause } = await import('../www/js/pause.js');
  const base = { ...blank(), holidays: '', tasks: [newTask({ id: 'a', title: 'Call bank', due: '2026-12-01', time: '10:30', remind: 'at', est: 10 })] };
  const d = startPause(base, 60, new Date(2026, 11, 1, 10));
  const n = wanted(d, new Date(2026, 11, 1, 10, 5)).find(x => x.title === 'Call bank');
  assert.equal(n.schedule.at.getTime(), new Date(2026, 11, 1, 11).getTime());
  assert.ok(!wanted(d, new Date(2026, 11, 1, 10, 5)).some(x => x.schedule.at < new Date(2026, 11, 1, 11) && x.schedule.at.getDate() === 1), 'nothing at all rings while away');
});
