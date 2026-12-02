import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newTask, withTinyStart, upsertTask, deleteTask, completeStep, completeTask, reopenTask, replaceStep, filterTasks, groupLabel } from '../www/js/tasks.js';
import { blank, normalize } from '../www/js/store.js';
import { parseD } from '../www/js/dates.js';

const now = parseD('2026-12-01');
const step = (id, est = 10) => ({ id, text: 'Do ' + id, est, done: false, actual: null });

test('tiny start only for anxious tasks with a big first step', () => {
  const t = newTask({ anxious: true, steps: [step('a', 20)] });
  assert.equal(withTinyStart(t).steps.length, 2);
  assert.equal(withTinyStart(t).steps[0].est, 2);
  assert.equal(withTinyStart({ ...t, anxious: false }).steps.length, 1);
  assert.equal(withTinyStart(newTask({ anxious: true, steps: [step('a', 2)] })).steps.length, 1);
});

test('upsert adds new lists, delete removes', () => {
  const t = newTask({ list: 'Uni' });
  const d = upsertTask(blank(), t);
  assert.ok(d.lists.includes('Uni'));
  assert.equal(upsertTask(d, { ...t, title: 'x' }).tasks.length, 1);
  assert.equal(deleteTask(d, t.id).tasks.length, 0);
});

test('completing the last step finishes the task and logs actual time', () => {
  const t = newTask({ steps: [step('a'), step('b')] });
  let d = upsertTask(blank(), t);
  d = completeStep(d, t.id, 'a', 12);
  assert.equal(d.tasks[0].done, false);
  assert.equal(d.log[0].actual, 12);
  d = completeStep(d, t.id, 'b', null);
  assert.equal(d.tasks[0].done, true);
  assert.equal(completeStep(d, 'nope', 'a', 1), d);
});

test('step-less task completes as one step; repeating task rolls forward', () => {
  const t = newTask({ title: 'Gym', due: '2026-12-01', repeat: 'daily' });
  const d = completeStep(upsertTask(blank(), t), t.id, t.id, 30);
  assert.equal(d.tasks[0].due, '2026-12-02');
  assert.equal(d.tasks[0].done, false);
});

test('completeTask, reopen, replaceStep', () => {
  const t = newTask({ steps: [step('a'), step('b')] });
  let d = completeTask(upsertTask(blank(), t), t.id);
  assert.ok(d.tasks[0].done && d.tasks[0].steps.every(s => s.done));
  d = reopenTask(d, t.id);
  assert.ok(!d.tasks[0].done);
  d = replaceStep(d, t.id, 'a', [step('x'), step('y')]);
  assert.deepEqual(d.tasks[0].steps.map(s => s.id), ['x', 'y', 'b']);
});

test('smart lists, search and grouping', () => {
  const tasks = [newTask({ title: 'A', due: '2026-11-30' }), newTask({ title: 'B', due: '2026-12-02', tags: ['bank'] }), newTask({ title: 'C' }), newTask({ title: 'D', due: '2026-12-20', list: 'Work' })];
  const names = (f, q) => filterTasks(tasks, f, q, now).map(t => t.title);
  assert.deepEqual(names({ kind: 'smart', value: 'today' }), ['A']);
  assert.deepEqual(names({ kind: 'smart', value: 'tomorrow' }), ['B']);
  assert.deepEqual(names({ kind: 'smart', value: 'week' }), ['A', 'B']);
  assert.deepEqual(names({ kind: 'smart', value: 'inbox' }), ['A', 'B', 'C']);
  assert.deepEqual(names({ kind: 'list', value: 'Work' }), ['D']);
  assert.deepEqual(names({ kind: 'tag', value: 'bank' }), ['B']);
  assert.deepEqual(names({ kind: 'smart', value: 'all' }, 'BANK'), ['B']);
  assert.deepEqual(tasks.map(t => groupLabel(t, now)), ['Still open', 'Tomorrow', 'No deadline', 'Later']);
});

test('normalize rejects junk and keeps valid data', () => {
  assert.deepEqual(normalize(null).tasks, []);
  const d = normalize({ tasks: [{ id: 'x', title: 'T', due: 'bad', stakes: 9, steps: [{ text: '' }, { id: 's', text: 'ok' }] }, { nope: 1 }], lists: ['Uni'] });
  assert.equal(d.tasks.length, 1);
  assert.equal(d.tasks[0].due, '');
  assert.equal(d.tasks[0].stakes, 2);
  assert.equal(d.tasks[0].steps.length, 1);
  assert.ok(d.lists.includes('Uni') && d.lists.includes('Inbox'));
});

test('postponeTask moves a task to tomorrow without touching others', async () => {
  const { postponeTask } = await import('../www/js/tasks.js');
  const data = { tasks: [{ id: 'a', due: '2026-11-30' }, { id: 'b', due: '' }] };
  const next = postponeTask(data, 'a', new Date(2026, 11, 2));
  assert.equal(next.tasks[0].due, '2026-12-03');
  assert.equal(next.tasks[1], data.tasks[1]);
  assert.equal(data.tasks[0].due, '2026-11-30');
});

test('taskFromPlan applies overrides, reminders and the tiny anxious start', async () => {
  const { taskFromPlan } = await import('../www/js/tasks.js');
  const p = { title: 'Deck', due: '', time: '', kind: 'life', stakes: 2, anxious: true, list: '', tags: ['x'], repeat: 'weekly', steps: [{ text: 'Write slides', est: 30 }] };
  const plain = taskFromPlan(p);
  assert.equal(plain.list, 'Personal'); assert.equal(plain.repeat, 'none'); assert.equal(plain.remind, 'none');
  assert.equal(plain.steps.length, 2); assert.equal(plain.steps[0].est, 2);
  const o = taskFromPlan({ ...p, anxious: false }, { date: '2026-12-09', stakes: 3 });
  assert.equal(o.due, '2026-12-09'); assert.equal(o.stakes, 3); assert.equal(o.repeat, 'weekly'); assert.equal(o.remind, 'morning');
});

import { listKind } from '../www/js/tasks.js';

test('listKind: a list counts like its most recent task, else by its name', () => {
  const data = { tasks: [{ list: 'Study', kind: 'work', created: 1 }, { list: 'Study', kind: 'life', created: 2 }] };
  assert.equal(listKind(data, 'Study'), 'life');
  assert.equal(listKind(data, 'Personal'), 'life');
  assert.equal(listKind(data, 'Home'), 'life');
  assert.equal(listKind(data, 'Work'), 'work');
  assert.equal(listKind(data, 'Clients'), 'work');
});
