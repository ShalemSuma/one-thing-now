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
  assert.deepEqual(s, { blocks: DEFAULT_BLOCKS, aiKey: '', workFirst: true, widgetAlpha: 92, widgetBg: 'midnight' });
  assert.deepEqual(normalize({ tasks: [] }).settings, s);
});
