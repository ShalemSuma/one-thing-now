import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanChecklists, addList, addItems, toggleItem, removeItem, clearTicked, untickAll, renameList, deleteList, attachList, tally, splitItems, listOf, MAX_ITEMS } from '../www/js/checklists.js';

const base = () => ({ tasks: [{ id: 't1', title: 'Go shopping', checklist: '' }], checklists: [] });

test('splitItems takes commas and new lines, trims, drops blanks', () => {
  assert.deepEqual(splitItems('milk, eggs\n bread ,, '), ['milk', 'eggs', 'bread']);
  assert.deepEqual(splitItems('   '), []);
});

test('addList makes a named list and returns its id; the original is untouched', () => {
  const d0 = base();
  const { data, id } = addList(d0, '  Groceries ');
  assert.equal(d0.checklists.length, 0);
  assert.equal(listOf(data, id).name, 'Groceries');
  assert.equal(addList(d0, '   ').id, null);
});

test('items: add several at once, tick, remove, clear ticked, untick all', () => {
  let { data, id } = addList(base(), 'Groceries');
  data = addItems(data, id, 'milk, eggs, bread');
  const [milk, eggs] = listOf(data, id).items;
  assert.deepEqual(tally(listOf(data, id)), { done: 0, total: 3 });
  data = toggleItem(data, id, milk.id);
  data = toggleItem(data, id, eggs.id);
  assert.deepEqual(tally(listOf(data, id)), { done: 2, total: 3 });
  assert.deepEqual(tally(listOf(untickAll(data, id), id)), { done: 0, total: 3 });
  data = clearTicked(data, id);
  assert.deepEqual(listOf(data, id).items.map(i => i.text), ['bread']);
  data = removeItem(data, id, listOf(data, id).items[0].id);
  assert.equal(listOf(data, id).items.length, 0);
});

test('a list cannot grow past the item cap', () => {
  let { data, id } = addList(base(), 'Big');
  data = addItems(data, id, Array.from({ length: MAX_ITEMS + 10 }, (_, i) => `x${i}`).join(','));
  assert.equal(listOf(data, id).items.length, MAX_ITEMS);
});

test('attach a list to a task, rename it, delete it and the task lets go of it', () => {
  let { data, id } = addList(base(), 'Groceries');
  data = attachList(data, 't1', id);
  assert.equal(data.tasks[0].checklist, id);
  data = renameList(data, id, 'Weekly shop');
  assert.equal(listOf(data, id).name, 'Weekly shop');
  assert.equal(renameList(data, id, '  ').checklists[0].name, 'Weekly shop');
  data = deleteList(data, id);
  assert.equal(data.checklists.length, 0);
  assert.equal(data.tasks[0].checklist, '');
});

test('attaching an unknown list clears the link', () => {
  assert.equal(attachList(base(), 't1', 'nope').tasks[0].checklist, '');
});

test('cleanChecklists validates untrusted data', () => {
  const out = cleanChecklists([null, { id: 'a', name: '', items: [] }, { id: 'b', name: 'Trip', items: [{ id: 'i', text: 'passport', done: 1 }, { text: '' }, 'junk'] }]);
  assert.deepEqual(out, [{ id: 'a', name: 'Untitled list', type: 'check', items: [], body: '' }, { id: 'b', name: 'Trip', type: 'check', items: [{ id: 'i', text: 'passport', done: true }], body: '' }]);
  assert.deepEqual(cleanChecklists('nope'), []);
});

test('note lists keep free text, nothing to tick; old lists become checklists', async () => {
  const { addList, setBody, cleanChecklists, tally, isNote, BODY_MAX } = await import('../www/js/checklists.js');
  const { blank } = await import('../www/js/store.js');
  const { data, id } = addList(blank(), 'Wifi and codes', 'note');
  const l = data.checklists[0];
  assert.equal(l.type, 'note');
  assert.ok(isNote(l));
  const d2 = setBody(data, id, 'Office wifi: guest\nGate code 4412');
  assert.equal(d2.checklists[0].body, 'Office wifi: guest\nGate code 4412');
  assert.equal(data.checklists[0].body, '', 'immutable');
  assert.deepEqual(tally(d2.checklists[0]), { done: 0, total: 0 });
  assert.equal(setBody(data, id, 'x'.repeat(BODY_MAX + 5)).checklists[0].body.length, BODY_MAX);
  const old = cleanChecklists([{ id: 'a', name: 'Shop', items: [{ text: 'milk' }] }, { id: 'b', name: 'N', type: 'note', body: 7 }]);
  assert.deepEqual(old.map(x => [x.type, x.body]), [['check', ''], ['note', '']]);
});
