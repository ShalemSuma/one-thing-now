import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reminderAt, wanted } from '../www/js/notify.js';
import { blank } from '../www/js/store.js';
import { newTask } from '../www/js/tasks.js';

// The 8:30 card is off unless switched on in Settings; these tests switch it on.
const cardOn = () => ({ ...blank(), settings: { ...blank().settings, morningCard: true } });

test('reminder times', () => {
  assert.equal(reminderAt(newTask({ due: '2026-12-05', time: '17:00', remind: '1h' })).getHours(), 16);
  assert.equal(reminderAt(newTask({ due: '2026-12-05', remind: 'at' })).getHours(), 9);
  assert.equal(reminderAt(newTask({ due: '2026-12-05', remind: 'morning' })).getMinutes(), 30);
  assert.equal(reminderAt(newTask({ due: '2026-12-05', remind: '1d', time: '10:00' })).getDate(), 4);
  assert.equal(reminderAt(newTask({ due: '2026-12-05', remind: 'none' })), null);
  assert.equal(reminderAt(newTask({ remind: 'at' })), null);
});

test('wanted: reminders, and an 8:30 card that opens the Morning screen; nothing as each block starts', () => {
  const big = { id: 's', text: 'Write intro', est: 90, done: false };
  const data = { ...cardOn(), holidays: '', tasks: [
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
  assert.equal(card.title, 'Nothing due today');
  assert.equal(card.body, 'Next: Rent (Sun 20 Dec). Tap to plan your day.');
  assert.deepEqual(card.extra, { open: 'morning' });
  assert.ok(!list.some(n => n.kind === 'block'), 'no reminder as each block starts');
  assert.equal(new Set(list.map(n => n.id)).size, list.length);
});

test('no day notifications on a pause day', () => {
  const data = { ...cardOn(), holidays: '', days: { '2026-12-01': { mode: 'pause' } }, tasks: [newTask({ id: 'a', title: 'Rent', due: '2026-12-20', est: 10 })] };
  const days = wanted(data, new Date(2026, 11, 1, 7)).filter(n => n.kind);
  assert.ok(days.length > 0);
  assert.ok(!days.some(n => n.schedule.at.getDate() === 1));
});

test('the 8:30 card names what is due today, and morning-of reminders go into it instead of separate notifications', () => {
  const data = { ...cardOn(), holidays: '', tasks: [
    newTask({ id: 'a', title: 'Pay rent', due: '2026-12-01', remind: 'morning', est: 10 }),
    newTask({ id: 'b', title: 'Send form', due: '2026-12-01', remind: 'morning', est: 10 }),
    newTask({ id: 'c', title: 'Call bank', due: '2026-12-01', time: '15:00', remind: 'at', est: 10 }),
  ] };
  const list = wanted(data, new Date(2026, 11, 1, 7));
  assert.ok(!list.some(n => n.schedule.at.getHours() === 8 && n.schedule.at.getMinutes() === 0), 'no 8:00 notifications');
  const cards = list.filter(n => n.kind === 'morning' && n.schedule.at.getDate() === 1);
  assert.equal(cards.length, 1);
  assert.deepEqual([cards[0].title, cards[0].body], ['3 for today', 'Call bank, Pay rent +1. Tap to plan your day.']);
  assert.ok(list.some(n => n.title === 'Call bank' && n.schedule.at.getHours() === 15), 'timed reminders stay');
});

test('a pause day still gets a card when something is due that day', () => {
  const data = { ...cardOn(), holidays: '', days: { '2026-12-01': { mode: 'pause' } }, tasks: [
    newTask({ id: 'a', title: 'Pay rent', due: '2026-12-01', remind: 'morning', est: 10 }),
  ] };
  const today = wanted(data, new Date(2026, 11, 1, 7)).filter(n => n.schedule.at.getDate() === 1);
  assert.deepEqual(today.map(n => [n.kind, n.title, n.body]), [['morning', '1 for today', 'Pay rent. Tap to plan your day.']]);
});

test('a reminder that would ring while paused rings when the pause ends', async () => {
  const { startPause } = await import('../www/js/pause.js');
  const base = { ...cardOn(), holidays: '', tasks: [newTask({ id: 'a', title: 'Call bank', due: '2026-12-01', time: '10:30', remind: 'at', est: 10 })] };
  const d = startPause(base, 60, new Date(2026, 11, 1, 10));
  const n = wanted(d, new Date(2026, 11, 1, 10, 5)).find(x => x.title === 'Call bank');
  assert.equal(n.schedule.at.getTime(), new Date(2026, 11, 1, 11).getTime());
  assert.ok(!wanted(d, new Date(2026, 11, 1, 10, 5)).some(x => x.schedule.at < new Date(2026, 11, 1, 11) && x.schedule.at.getDate() === 1), 'nothing at all rings while away');
});

test('a habit reminder already on screen goes once the habit is done (or no longer due); others stay', async () => {
  const { cleanHabits, logHabit, breakNotification, offerBreak } = await import('../www/js/habits.js');
  const { staleHabitAlerts } = await import('../www/js/notify.js');
  const habits = cleanHabits([{ id: 'vit', name: 'Vitamins', type: 'time', time: '08:30' }, { id: 'wat', name: 'Water', type: 'every', time: '09:00', until: '21:00', every: 90 },
    { id: 'brk', name: 'Stretch', type: 'break', after: 15, perDay: 3 }]);
  const d = { ...blank(), habits };
  const sent = wanted(d, new Date(2026, 11, 2, 7)).filter(n => n.actionTypeId === 'HABIT');
  const vit = sent.find(n => n.title === 'Vitamins'), wat = sent.find(n => n.title === 'Water');
  const at10 = new Date(2026, 11, 2, 10), brkN = breakNotification(d, habits[2], at10);
  const shown = [vit, wat, brkN, { id: 42, title: 'Call bank' }].map(n => ({ id: n.id, title: n.title }));
  const offered = offerBreak(d, 'brk', at10);
  assert.deepEqual(staleHabitAlerts(offered, shown, at10).map(n => n.title), [], 'all still due');
  const done = logHabit(logHabit(logHabit(offered, 'vit', true, at10), 'wat', true, at10), 'brk', true, at10);
  assert.deepEqual(staleHabitAlerts(done, shown, at10).map(n => n.title).sort(), ['Stretch', 'Vitamins', 'Water'], 'the task reminder stays');
  assert.equal(breakNotification(d, habits[2], new Date(2026, 11, 2, 15)).id, brkN.id, 'a break reminder has one id a day, so it can be found again');
});

test('the 8:30 card is off by default: no morning card, and morning reminders stay quiet; timed ones still ring', async () => {
  const { normalize } = await import('../www/js/store.js');
  assert.equal(blank().settings.morningCard, false);
  assert.equal(normalize({}).settings.morningCard, false);
  assert.equal(normalize({ settings: { morningCard: true } }).settings.morningCard, true);
  const data = { ...blank(), holidays: '', tasks: [
    newTask({ id: 'a', title: 'Pay rent', due: '2026-12-01', remind: 'morning', est: 10 }),
    newTask({ id: 'c', title: 'Call bank', due: '2026-12-01', time: '15:00', remind: 'at', est: 10 }),
  ] };
  const list = wanted(data, new Date(2026, 11, 1, 7));
  assert.ok(!list.some(n => n.kind === 'morning'), 'no morning card');
  assert.ok(!list.some(n => n.title === 'Pay rent'), 'no separate morning reminder either');
  assert.ok(list.some(n => n.title === 'Call bank' && n.schedule.at.getHours() === 15), 'timed reminders stay');
});
