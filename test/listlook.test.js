import { test } from 'node:test';
import assert from 'node:assert/strict';
import { listLook } from '../www/js/listlook.js';
import { cleanHabits } from '../www/js/habits.js';
import { newTask } from '../www/js/tasks.js';

const NOW = new Date(2026, 11, 4, 12); // Friday 4 Dec 2026
const item = (id, done = false) => ({ id, text: id, done });
const L = (id, items = []) => ({ id, name: id, type: 'check', body: '', items });
const data = (extra = {}) => ({
  lists: ['Inbox', 'Personal', 'Personal/Home', 'Work'],
  checklists: [L('shop', [item('a', true), item('b'), item('c'), item('d')]), L('dayB'), L('dayA'), L('loose', [item('x', true)]), { id: 'n', name: 'n', type: 'note', items: [], body: 'x' }],
  tasks: [newTask({ id: 't', title: 'Shopping', list: 'Personal/Home', kind: 'life', due: '2026-12-04', checklist: 'shop' }),
    newTask({ id: 'w', title: 'Work list', list: 'Work', kind: 'work', due: '2026-12-09', checklist: 'loose' })],
  habits: cleanHabits([{ id: 'set', name: 'Do a set', type: 'every', plan: ['', 'dayA', 'dayB', '', 'dayA', 'dayB', ''] }]),
  ...extra,
});
const look = (id, d = data()) => listLook(d, d.checklists.find(l => l.id === id), NOW);

test('a list attached to a task wears that task’s colour; one a habit follows wears the habit colour; others none', () => {
  assert.deepEqual([look('shop').owner, look('shop').task.id], ['task', 't']);
  assert.equal(look('loose').owner, 'task');
  assert.equal(look('dayB').owner, 'habit');
  assert.equal(look('dayA').owner, 'habit');
  assert.equal(look('n').owner, 'none');
  const done = data({ tasks: data().tasks.map(t => ({ ...t, done: true })) });
  assert.equal(look('shop', done).owner, 'none', 'a finished task no longer owns it');
});

test('today: the list a habit follows today, or one whose task is due by today', () => {
  assert.equal(look('dayB').today, true, 'Friday is Day B');
  assert.equal(look('dayA').today, false);
  assert.equal(look('shop').today, true, 'its task is due today');
  assert.equal(look('loose').today, false, 'due next week');
  const late = data({ tasks: data().tasks.map(t => (t.id === 'w' ? { ...t, due: '2026-12-01' } : t)) });
  assert.equal(look('loose', late).today, true, 'overdue counts');
  const paused = data({ habits: cleanHabits([{ id: 'set', name: 'Do a set', type: 'every', days: [1], plan: ['', 'dayA', 'dayB', '', 'dayA', 'dayB', ''] }]) });
  assert.equal(look('dayB', paused).today, false, 'not if the habit is off today');
});

test('progress only for a checklist that is started and not finished', () => {
  assert.equal(look('shop').progress, 0.25);
  assert.equal(look('loose').progress, null, 'all ticked');
  assert.equal(look('dayB').progress, null, 'empty');
  assert.equal(look('n').progress, null, 'a note');
});

test('belongsTo: the task, and each habit with the days it follows the list', async () => {
  const { belongsTo } = await import('../www/js/listlook.js');
  const d = data();
  const b = belongsTo(d, d.checklists.find(l => l.id === 'dayB'));
  assert.equal(b.task, null);
  assert.deepEqual(b.habits.map(x => [x.h.id, x.days]), [['set', [2, 5]]]);
  assert.equal(belongsTo(d, d.checklists.find(l => l.id === 'shop')).task.id, 't');
  assert.deepEqual(belongsTo(d, d.checklists.find(l => l.id === 'n')), { task: null, habits: [] });
});
