import { DEFAULT_BLOCKS } from '../www/js/blocks.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map();
globalThis.localStorage = { getItem: k => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) };
globalThis.window = globalThis.window || {};
const { reload, load, normalize } = await import('../www/js/store.js');
const KEY = 'onething.data.v1';

test('reload returns saved data, or null (never an empty list) when nothing can be read', async () => {
  mem.delete(KEY);
  assert.equal(await reload(), null);
  mem.set(KEY, '{not json');
  assert.equal(await reload(), null);
  assert.equal((await load()).tasks.length, 0); // load still starts fresh on first run
  mem.set(KEY, JSON.stringify({ tasks: [{ id: 'a', title: 'From the widget' }] }));
  assert.equal((await reload()).tasks[0].title, 'From the widget');
});

test('noDeadline survives saving only while the task has no date', () => {
  const d = normalize({ tasks: [{ id: 'a', title: 'x', noDeadline: true }, { id: 'b', title: 'y', noDeadline: true, due: '2026-12-11' }] });
  assert.deepEqual(d.tasks.map(t => t.noDeadline), [true, false]);
});

test('a task keeps its own time (tasks without steps), clamped', () => {
  const d = normalize({ tasks: [{ id: 'a', title: 'x', est: 5 }, { id: 'b', title: 'y', est: 900 }, { id: 'c', title: 'z' }] });
  assert.deepEqual(d.tasks.map(t => t.est), [5, 240, 15]);
});

test('a fresh install has every setting, so screens never show undefined', () => {
  const { blank } = { blank: () => normalize(null) };
  const s = blank().settings;
  assert.deepEqual(s, { blocks: DEFAULT_BLOCKS, aiKey: '', inboxCode: '', inboxSeen: [], syncToken: '', widgetAlpha: 92, widgetBg: 'midnight', morningCard: false });
  assert.deepEqual(normalize({ tasks: [] }).settings, s);
});

test('parked thoughts from older versions become Inbox tasks; habits are validated', async () => {
  const { normalize } = await import('../www/js/store.js');
  const d = normalize({ tasks: [], parking: [{ id: 'x1', text: 'Call the bank', at: 5 }], habits: [{ name: 'Vitamins', type: 'time', time: '08:30' }], habitLog: [{ habitId: 'a', date: '2026-12-02', done: true }, { bad: 1 }] });
  assert.deepEqual(d.tasks.map(t => [t.title, t.list, t.due]), [['Call the bank', 'Inbox', '']]);
  assert.equal(d.parking, undefined);
  assert.equal(d.habits[0].name, 'Vitamins');
  assert.equal(d.habitLog.length, 1);
});

test('undated Inbox tasks stay out of the plan and are not asked for a deadline', async () => {
  const { schedule } = await import('../www/js/schedule.js');
  const { needsDeadline } = await import('../www/js/deadlines.js');
  const { newTask } = await import('../www/js/tasks.js');
  const tasks = [newTask({ id: 'i', title: 'Idea', list: 'Inbox' }), newTask({ id: 'd', title: 'Dated', list: 'Inbox', due: '2026-12-20' }), newTask({ id: 'w', title: 'Work', list: 'Work' })];
  const s = schedule({ tasks, log: [], holidays: '', settings: {} }, new Date(2026, 11, 2, 8));
  assert.deepEqual(s.order.sort(), ['d', 'w']);
  assert.deepEqual(needsDeadline(tasks).map(t => t.id), ['w']);
});

test('a 0-minute estimate survives normalising, for tasks and steps', () => {
  const d = normalize({ tasks: [{ id: 'a', title: 'Ping', est: 0, steps: [{ id: 's', text: 'Send it', est: 0 }] }, { id: 'b', title: 'No est' }] });
  assert.equal(d.tasks[0].est, 0);
  assert.equal(d.tasks[0].steps[0].est, 0);
  assert.equal(d.tasks[1].est, 15);
});

test('item lists are kept, and a task link to a missing list is dropped', () => {
  const d = normalize({ checklists: [{ id: 'g', name: 'Groceries', items: [{ id: 'i', text: 'milk' }] }],
    tasks: [{ id: 'a', title: 'Shop', checklist: 'g' }, { id: 'b', title: 'Pack', checklist: 'gone' }] });
  assert.equal(d.checklists[0].items[0].text, 'milk');
  assert.equal(d.tasks[0].checklist, 'g');
  assert.equal(d.tasks[1].checklist, '');
  assert.deepEqual(normalize({}).checklists, []);
});
