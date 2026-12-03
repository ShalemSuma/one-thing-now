import { test } from 'node:test';
import assert from 'node:assert/strict';
import { activeTask, switchTo, backToPlan, switchGroups, trail, clampLook } from '../www/js/focus.js';
import { blank, normalize } from '../www/js/store.js';
import { newTask, completeStep } from '../www/js/tasks.js';

const step = (id, text, extra = {}) => ({ id, text, est: 10, done: false, actual: null, ...extra });
const data = () => ({ ...blank(), tasks: [
  newTask({ id: 'a', title: 'Report', steps: [step('a1', 'Draft'), step('a2', 'Edit'), step('a3', 'Send')] }),
  newTask({ id: 'b', title: 'Card', kind: 'life', steps: [step('b1', 'Print photos')] }),
  newTask({ id: 'c', title: 'Old', done: true, steps: [step('c1', 'x', { done: true })] }),
] });

test('switchTo pins an open task until the whole task is done', () => {
  const d = switchTo(data(), 'b', 5);
  assert.deepEqual(d.active, { taskId: 'b', at: 5 });
  assert.equal(activeTask(d).id, 'b');
  assert.equal(switchTo(data(), 'c').active, null, 'done tasks cannot be pinned');
  assert.equal(switchTo(data(), 'zz').active, null);
  assert.equal(completeStep(d, 'b', 'b1', 10).active, null, 'last step done: back to the plan');
  assert.equal(activeTask(backToPlan(d)), null);
});

test('the pin stays through the switched task\'s steps and other ticks', () => {
  let d = switchTo(data(), 'a', 5);
  d = completeStep(d, 'a', 'a1', 10);
  assert.equal(activeTask(d).id, 'a', 'still on Report after one step');
  d = completeStep(d, 'b', 'b1', 10);
  assert.equal(activeTask(d).id, 'a', 'ticking another task keeps the pin');
  d = completeStep(d, 'a', 'a2', 10);
  assert.equal(activeTask(d).id, 'a');
  d = completeStep(d, 'a', 'a3', 10);
  assert.equal(d.active, null, 'whole task done: pin ends');
});

test('completing, splitting or deleting only ends the pin for the pinned task', async () => {
  const { completeTask, deleteTask, replaceStep } = await import('../www/js/tasks.js');
  const d = switchTo(data(), 'a', 5);
  assert.equal(completeTask(d, 'b').active.taskId, 'a');
  assert.equal(completeTask(d, 'a').active, null);
  assert.equal(deleteTask(d, 'b').active.taskId, 'a');
  assert.equal(deleteTask(d, 'a').active, null);
  assert.equal(replaceStep(d, 'a', 'a1', [step('x1', 'Open doc'), step('x2', 'Write')]).active.taskId, 'a', 'splitting keeps you on it');
});

test('the pin survives a save and reload', () => {
  assert.deepEqual(normalize(switchTo(data(), 'b', 5)).active, { taskId: 'b', at: 5 });
  assert.equal(normalize({ ...data(), active: { taskId: 3 } }).active, null);
});

test('switchGroups sorts the other open tasks into today, this week and later', () => {
  const plan = { order: ['a', 'b', 'c', 'd'], byId: { a: { start: '2026-12-03' }, b: { start: '2026-12-05' }, c: { start: '2026-12-03' }, d: { start: '' } } };
  const d = { ...data(), tasks: [...data().tasks, newTask({ id: 'd', title: 'Someday', steps: [step('d1', 'Think')] })] };
  const g = switchGroups(d, plan, 'a', '2026-12-03');
  assert.deepEqual(g.today, []);
  assert.deepEqual(g.week.map(x => [x.id, x.step, x.kind]), [['b', 'Print photos', 'life']]);
  assert.deepEqual(g.later.map(x => x.id), ['d']);
});

test('trail: past steps newest first across tasks, next steps of this task', () => {
  let d = data();
  d = completeStep(d, 'a', 'a1', 10, 100);
  d = completeStep(d, 'b', 'b1', 10, 200);
  const a = d.tasks.find(t => t.id === 'a');
  const tr = trail(d, a);
  assert.deepEqual(tr.past.map(p => [p.text, p.title, p.same]), [['Print photos', 'Card', false], ['Draft', 'Report', true]]);
  assert.deepEqual(tr.next.map(s => s.text), ['Send']);
  assert.equal(clampLook(-5, tr), -2);
  assert.equal(clampLook(3, tr), 1);
  assert.equal(clampLook('x', tr), 0);
});
