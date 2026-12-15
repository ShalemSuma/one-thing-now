import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addItems, cleanChecklists, useTemplate, addedLabel } from '../www/js/checklists.js';
import { parseExtras, mergeExtras } from '../www/js/inboxextras.js';

const NOW = new Date(2026, 11, 15, 12, 0);
const list = items => ({ id: 'l', name: 'Rentals', type: 'check', items, body: '' });
const data = lists => ({ tasks: [], lists: ['Inbox'], checklists: lists, habits: [] });

test('an item added by hand is dated the day it was added', () => {
  const d = addItems(data([list([])]), 'l', 'milk, eggs', NOW);
  assert.deepEqual(d.checklists[0].items.map(i => i.added), ['2026-12-15', '2026-12-15']);
});

test('a saved date is kept when valid (a full time is cut to its day) and dropped when junk', () => {
  const [l] = cleanChecklists([list([{ id: 'a', text: 'A', added: '2026-12-10' }, { id: 'b', text: 'B', added: 'yesterday' }, { id: 'c', text: 'C' }])]);
  assert.deepEqual(l.items.map(i => i.added), ['2026-12-10', undefined, undefined]);
});

test('a list sent from Claude Code carries each item\'s own date, or today', () => {
  const ex = parseExtras({ lists: [{ name: 'Rentals', items: [{ text: 'Flat A', url: 'https://x/a', added: '2026-12-12T03:00:00.000Z' }, 'Flat B'] }] });
  assert.equal(ex.lists[0].items[0].added, '2026-12-12');
  const r = mergeExtras(data([]), ex, NOW);
  assert.deepEqual(r.data.checklists[0].items.map(i => i.added), ['2026-12-12', '2026-12-15']);
});

test('syncing keeps the date an item already had, and fills it in for one that had none', () => {
  const before = data([list([{ id: 'a', text: 'Flat A', done: true, url: 'https://x/a', added: '2026-12-01' }, { id: 'b', text: 'Flat B', done: false, url: 'https://x/b' }])]);
  const ex = parseExtras({ lists: [{ name: 'Rentals', sync: true, items: [
    { text: 'Flat A', url: 'https://x/a', added: '2026-12-09' }, { text: 'Flat B', url: 'https://x/b', added: '2026-12-11' }, { text: 'Flat C', url: 'https://x/c' }] }] });
  const items = mergeExtras(before, ex, NOW).data.checklists[0].items;
  assert.deepEqual(items.map(i => [i.id === 'a' || i.id === 'b' ? i.id : 'new', i.added, i.done]), [['a', '2026-12-01', true], ['b', '2026-12-11', false], ['new', '2026-12-15', false]]);
});

test('a fresh copy of a template is dated today', () => {
  const t = { ...list([{ id: 'a', text: 'Socks', done: true, added: '2025-01-01' }]), template: true };
  const r = useTemplate(data([t]), 'l', NOW);
  assert.equal(r.data.checklists[1].items[0].added, '2026-12-15');
});

test('the date reads as Today, Yesterday or a short day', () => {
  assert.equal(addedLabel('2026-12-15', NOW), 'Today');
  assert.equal(addedLabel('2026-12-14', NOW), 'Yesterday');
  assert.equal(addedLabel('2026-12-10', NOW), 'Thu 10 Dec');
  assert.equal(addedLabel('2025-12-10', NOW), '10 Dec 2025');
  assert.equal(addedLabel(undefined, NOW), '');
});
