import { test } from 'node:test';
import assert from 'node:assert/strict';
import { leftOver, dueToday, nextUp, morningNote, moveTo } from '../www/js/morning.js';
import { newTask } from '../www/js/tasks.js';
import { blank } from '../www/js/store.js';

const TODAY = new Date(2026, 11, 6, 8, 0); // Sunday 6 Dec
const T = (id, due, o = {}) => newTask({ id, title: id, list: 'Inbox', due, ...o });
const data = tasks => ({ ...blank(), tasks });

test('left over: open tasks whose date has passed, oldest first; done ones and undated ones are not', () => {
  const d = data([T('b', '2026-12-05'), T('a', '2026-12-01'), T('c', '2026-12-06'), { ...T('x', '2026-12-04'), done: true }, T('n', '')]);
  assert.deepEqual(leftOver(d, TODAY).map(t => t.id), ['a', 'b']);
});

test('due today: timed ones first by time, then by stakes', () => {
  const d = data([T('low', '2026-12-06', { stakes: 1 }), T('late', '2026-12-06', { time: '15:00' }), T('high', '2026-12-06', { stakes: 3 }), T('early', '2026-12-06', { time: '09:00' }), T('tmrw', '2026-12-07')]);
  assert.deepEqual(dueToday(d, TODAY).map(t => t.id), ['early', 'late', 'high', 'low']);
});

test('next up: when nothing is due today, the next tasks by deadline (a few)', () => {
  const d = data([T('far', '2026-12-20'), T('soon', '2026-12-08', { stakes: 1 }), T('soon2', '2026-12-08', { stakes: 3 }), T('mid', '2026-12-10'), T('old', '2026-12-01'), T('none', '')]);
  assert.deepEqual(nextUp(d, TODAY, 3).map(t => t.id), ['soon2', 'soon', 'mid']);
});

test('the morning notification: today first, what is left over, or the next one; nothing when there is nothing', () => {
  const both = morningNote(data([T('Report', '2026-12-06'), T('Call', '2026-12-06'), T('Card', '2026-12-05')]), TODAY);
  assert.equal(both.title, '2 for today · 1 left over');
  assert.equal(both.body, 'Report, Call. Tap to plan your day.');
  const ahead = morningNote(data([T('Essay', '2026-12-08')]), TODAY);
  assert.equal(ahead.title, 'Nothing due today');
  assert.equal(ahead.body, 'Next: Essay (Tue 8 Dec). Tap to plan your day.');
  const behind = morningNote(data([T('Card', '2026-12-05')]), TODAY);
  assert.equal(behind.title, '1 left over');
  assert.equal(morningNote(data([T('n', '')]), TODAY), null);
});

test('moving a left-over task gives it the new date and leaves the rest alone', () => {
  const d = data([T('a', '2026-12-01', { time: '10:00' }), T('b', '2026-12-02')]);
  const moved = moveTo(d, 'a', '2026-12-07');
  assert.equal(moved.tasks.find(t => t.id === 'a').due, '2026-12-07');
  assert.equal(moved.tasks.find(t => t.id === 'b').due, '2026-12-02');
  assert.equal(d.tasks[0].due, '2026-12-01', 'not changed in place');
  assert.equal(moveTo(d, 'a', 'soon'), d, 'a bad date changes nothing');
});
