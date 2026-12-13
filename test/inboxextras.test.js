import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseExtras, mergeExtras } from '../www/js/inboxextras.js';
import { parseImport } from '../www/js/backup.js';
import { unpack, seal, toB64, summary } from '../www/js/inbox.js';
import { cleanHabits } from '../www/js/habits.js';
import { blank } from '../www/js/store.js';

const FILE = {
  format: 'one-thing-now-tasks', tasks: [],
  lists: [{ name: 'Day A', items: ['Squat ×3', 'Push-up / Press ×3'] }, { name: 'Day B', items: ['Row ×3'] }, { name: '', items: ['x'] }],
  habitPlans: [{ habit: 'Do a set', days: { mon: 'Day A', tue: 'Day B', thu: 'Day A', sunday: 'Day B', xyz: 'Day A' } }],
};
const base = () => ({ ...blank(), habits: cleanHabits([{ id: 'set', name: 'Do a set', type: 'every', every: 45 }]), checklists: [{ id: 'old', name: 'day b', type: 'check', body: '', items: [] }] });

test('parseExtras keeps named lists with items and habit plans by weekday', () => {
  const x = parseExtras(FILE);
  const it = text => ({ text, url: '' });
  assert.deepEqual(x.lists, [{ name: 'Day A', replace: false, items: [it('Squat ×3'), it('Push-up / Press ×3')] }, { name: 'Day B', replace: false, items: [it('Row ×3')] }]);
  assert.deepEqual(x.plans, [{ habit: 'Do a set', days: ['Day B', 'Day A', 'Day B', '', 'Day A', '', ''] }]);
  assert.deepEqual(parseExtras({}), { lists: [], plans: [] });
});

test('a tasks file may carry only lists and plans', () => {
  const r = parseImport(JSON.stringify(FILE));
  assert.equal(r.kind, 'tasks');
  assert.equal(r.tasks.length, 0);
  assert.equal(r.lists.length, 2);
  assert.throws(() => parseImport(JSON.stringify({ format: 'one-thing-now-tasks', tasks: [] })), /no tasks/);
});

test('mergeExtras adds new lists, keeps lists already there, and points the habit at them by name', () => {
  const r = mergeExtras(base(), parseExtras(FILE));
  assert.equal(r.listsAdded, 1, 'Day B is already there (any case)');
  const a = r.data.checklists.find(l => l.name === 'Day A');
  assert.deepEqual(a.items.map(i => [i.text, i.done]), [['Squat ×3', false], ['Push-up / Press ×3', false]]);
  assert.deepEqual(r.data.habits[0].plan, ['old', a.id, 'old', '', a.id, '', '']);
  assert.equal(r.plansSet, 1);
  const again = mergeExtras(r.data, parseExtras(FILE));
  assert.equal(again.listsAdded, 0, 'sending twice adds nothing new');
  const none = mergeExtras(base(), parseExtras({ habitPlans: [{ habit: 'Nope', days: { mon: 'Day A' } }] }));
  assert.equal(none.plansSet, 0);
});

test('the inbox unpacks lists and plans and the snack says so', async () => {
  const key = toB64(crypto.getRandomValues(new Uint8Array(32)));
  const r = await unpack([await seal(JSON.stringify(FILE), key, 'w')], key);
  assert.equal(r.extras.lists.length, 2);
  assert.equal(r.extras.plans.length, 1);
  assert.equal(summary({ added: 0, applied: 0, skipped: 0, errors: 0, lists: 2, plans: 1 }), 'Added 2 lists and set up 1 habit from Claude Code.');
});

test('a list sent with replace: true swaps the items of the list already there, keeping its id', () => {
  const x = parseExtras({ lists: [{ name: 'DAY B', replace: true, items: ['Seated row ×2'] }, { name: 'New', replace: true, items: ['a'] }] });
  assert.deepEqual(x.lists.map(l => l.replace), [true, true]);
  const r = mergeExtras({ ...base(), checklists: [{ id: 'old', name: 'Day B', type: 'check', body: '', items: [{ id: 'i', text: 'Chest-supported row ×2', done: true }] }] }, x);
  const b = r.data.checklists.find(l => l.id === 'old');
  assert.deepEqual([b.name, b.items.map(i => [i.text, i.done])], ['Day B', [['Seated row ×2', false]]]);
  assert.equal(r.listsAdded, 1);
  assert.equal(r.listsReplaced, 1);
  assert.equal(parseExtras({ lists: [{ name: 'X', items: [] }] }).lists[0].replace, false);
});

test('the snack mentions updated lists', () => {
  assert.equal(summary({ added: 0, applied: 0, skipped: 0, errors: 0, updated: 2 }), 'Updated 2 lists from Claude Code.');
});
