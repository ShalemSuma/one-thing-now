import { test } from 'node:test';
import assert from 'node:assert/strict';
import { listAddOf } from '../www/js/listadd.js';

const lists = [
  { id: 'g', name: 'Groceries', type: 'check', items: [] },
  { id: 'p', name: 'Packing for Kandy', type: 'check', items: [] },
  { id: 'n', name: 'Door codes', type: 'note', items: [] },
];

test('+name sends the rest to that list, matching names loosely', () => {
  assert.deepEqual(listAddOf('+groceries milk, eggs', lists), { listId: 'g', name: 'Groceries', items: ['milk', 'eggs'] });
  assert.deepEqual(listAddOf('milk +groc', lists), { listId: 'g', name: 'Groceries', items: ['milk'] });
  assert.deepEqual(listAddOf('+packing sunscreen', lists), { listId: 'p', name: 'Packing for Kandy', items: ['sunscreen'] });
  assert.deepEqual(listAddOf('+Hardware nails', lists), { listId: null, name: 'Hardware', items: ['nails'] }, 'a new list');
  assert.equal(listAddOf('+groceries', lists).items.length, 0);
  const withTpl = [{ id: 'gt', name: 'Groceries', type: 'check', template: true, items: [] }, ...lists];
  assert.equal(listAddOf('+groceries tea', withTpl).listId, 'g', 'the list, not its template');
});

test('"… to the X list" works only for lists that exist, so ordinary tasks are not caught', () => {
  assert.deepEqual(listAddOf('Add milk, bread to the groceries list', lists), { listId: 'g', name: 'Groceries', items: ['milk', 'bread'] });
  assert.deepEqual(listAddOf('eggs to groceries', lists), { listId: 'g', name: 'Groceries', items: ['eggs'] });
  assert.deepEqual(listAddOf('put a hat on my packing for kandy list', lists), { listId: 'p', name: 'Packing for Kandy', items: ['a hat'] });
  assert.equal(listAddOf('Talk to Ana about the budget', lists), null);
  assert.equal(listAddOf('Send the codes to door codes', lists), null, 'notes have no items');
  assert.equal(listAddOf('Pay rent fri 5pm #home', lists), null);
  assert.equal(listAddOf('', lists), null);
});
