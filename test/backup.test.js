import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseImport, mergeTasks, TASKS_FORMAT } from '../www/js/backup.js';
import { blank } from '../www/js/store.js';

const file = tasks => JSON.stringify({ format: TASKS_FORMAT, tasks });

test('a tasks file gets ids, defaults and validated fields', () => {
  const r = parseImport(file([{ title: 'Read Popper', list: 'Books', kind: 'life', tags: ['Philosophy'], due: '2027-01-15', stakes: 9,
    steps: [{ text: 'Open the book', est: 3 }, { text: 'Read ch 1', est: 500 }, { text: '' }] }]));
  assert.equal(r.kind, 'tasks');
  const [t] = r.tasks;
  assert.ok(t.id && t.steps[0].id && t.steps[0].id !== t.steps[1].id);
  assert.deepEqual([t.title, t.list, 'kind' in t, t.due, t.stakes, t.done, t.remind], ['Read Popper', 'Books', false, '2027-01-15', 2, false, 'morning'], 'an old kind field is ignored');
  assert.deepEqual(t.tags, ['philosophy']);
  assert.deepEqual(t.steps.map(s => [s.text, s.est]), [['Open the book', 3], ['Read ch 1', 60]]);
});

test('accepts a bare array and JSON wrapped in a ```json fence; rejects junk', () => {
  assert.equal(parseImport('```json\n[{"title":"A"}]\n```').tasks[0].title, 'A');
  assert.throws(() => parseImport('hello'), /not JSON/);
  assert.throws(() => parseImport('{"x":1}'), /no tasks/);
  assert.throws(() => parseImport(file([{ title: '' }])), /no tasks/);
});

test('a full backup is recognised as one', () => {
  const r = parseImport(JSON.stringify({ ...blank(), tasks: [{ id: 'a', title: 'Old' }] }));
  assert.equal(r.kind, 'backup');
  assert.equal(r.tasks[0].title, 'Old');
  assert.equal(r.data.tasks.length, 1);
});

test('merging keeps every existing task and skips ones already there', () => {
  const data = { ...blank(), tasks: [{ id: 'x', title: 'Keep me', list: 'Inbox', done: false, steps: [] }, { id: 'y', title: 'Read Popper', list: 'Inbox', done: false, steps: [] }] };
  const { tasks } = parseImport(file([{ title: 'Read Popper' }, { title: 'New one', list: 'Research' }]));
  const { data: next, added, skipped } = mergeTasks(data, [...tasks, { ...data.tasks[0] }]);
  assert.deepEqual(next.tasks.map(t => t.title), ['Keep me', 'Read Popper', 'New one']);
  assert.deepEqual([added.length, skipped], [1, 2]);
  assert.ok(next.lists.includes('Research'));
});

test('imported steps keep an explicit 0 (quick), clamp others to 2-60, default 15', async () => {
  const { parseImport } = await import('../www/js/backup.js');
  const r = parseImport(JSON.stringify({ format: 'one-thing-now-tasks', tasks: [{ title: 'T', steps: [{ text: 'a', est: 0 }, { text: 'b', est: 1 }, { text: 'c', est: 90 }, { text: 'd' }, { text: 'e', est: 'x' }] }] }));
  assert.deepEqual(r.tasks[0].steps.map(s => s.est), [0, 2, 60, 15, 15]);
});
