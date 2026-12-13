import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseExtras, mergeExtras, linkLists } from '../www/js/inboxextras.js';
import { parseImport, mergeTasks } from '../www/js/backup.js';
import { cleanChecklists, editItem } from '../www/js/checklists.js';
import { blank, normalize } from '../www/js/store.js';

const L = 'Rentals near Union Place';
const flat = (n, url) => ({ text: `Borella · Rs ${n}k · 2BR`, url });

test('list items may carry an https link; anything else is dropped', () => {
  const x = parseExtras({ lists: [{ name: L, items: [flat(145, 'https://ikman.lk/en/ad/a'), { text: 'No link' }, { text: 'Bad', url: 'javascript:alert(1)' }, 'Plain'] }] });
  assert.deepEqual(x.lists[0].items, [
    { text: 'Borella · Rs 145k · 2BR', url: 'https://ikman.lk/en/ad/a' }, { text: 'No link', url: '' }, { text: 'Bad', url: '' }, { text: 'Plain', url: '' },
  ]);
});

test('stored items keep a valid link, lose a bad one, and editing the words keeps it', () => {
  const [l] = cleanChecklists([{ id: 'l', name: 'x', items: [{ id: 'a', text: 'A', url: 'https://e.com/1' }, { id: 'b', text: 'B', url: 'http://e.com' }] }]);
  assert.equal(l.items[0].url, 'https://e.com/1');
  assert.equal('url' in l.items[1], false);
  const d = editItem({ checklists: [l], tasks: [] }, 'l', 'a', 'A2');
  assert.equal(d.checklists[0].items[0].url, 'https://e.com/1');
});

test('a list can go into a section', () => {
  const r = mergeExtras(blank(), parseExtras({ lists: [{ name: L, section: 'Colombo rental', items: ['a'] }] }));
  assert.equal(r.data.checklists[0].section, 'Colombo rental');
});

test('sync: true mirrors the items sent but keeps ticks and ids of items with the same link', () => {
  const first = mergeExtras(blank(), parseExtras({ lists: [{ name: L, items: [flat(145, 'https://e/1'), flat(150, 'https://e/2')] }] })).data;
  const l = first.checklists[0];
  const ticked = { ...first, checklists: [{ ...l, items: l.items.map((i, n) => (n === 0 ? { ...i, done: true } : i)) }] };
  const r = mergeExtras(ticked, parseExtras({ lists: [{ name: L, sync: true, items: [flat(140, 'https://e/3'), { text: 'Borella · Rs 145k · 2BR (renamed)', url: 'https://e/1' }] }] }));
  const items = r.data.checklists[0].items;
  assert.deepEqual(items.map(i => [i.url, i.done]), [['https://e/3', false], ['https://e/1', true]]);
  assert.equal(items[1].id, l.items[0].id);
  assert.equal(items[1].text, 'Borella · Rs 145k · 2BR (renamed)');
  assert.equal(r.listsReplaced, 1);
});

test('sync matches items without links by their words', () => {
  const first = mergeExtras(blank(), parseExtras({ lists: [{ name: L, items: ['Milk'] }] })).data;
  const done = { ...first, checklists: [{ ...first.checklists[0], items: [{ ...first.checklists[0].items[0], done: true }] }] };
  const r = mergeExtras(done, parseExtras({ lists: [{ name: L, sync: true, items: ['milk', 'Eggs'] }] }));
  assert.deepEqual(r.data.checklists[0].items.map(i => i.done), [true, false]);
});

test('a task names its list, and the list is attached once the lists are in', () => {
  const r = parseImport(JSON.stringify({ format: 'one-thing-now-tasks', tasks: [{ title: 'Look at new rentals', checklist: L }], lists: [{ name: L, items: ['a'] }] }));
  assert.deepEqual(r.links, [{ title: 'Look at new rentals', checklist: L }]);
  const withList = mergeExtras(blank(), { lists: r.lists }).data;
  const merged = mergeTasks(withList, r.tasks).data;
  const linked = linkLists(merged, r.links);
  assert.equal(linked.data.tasks[0].checklist, linked.data.checklists[0].id);
  assert.equal(linked.linked, 1);
  assert.equal(normalize(linked.data).tasks[0].checklist, linked.data.checklists[0].id, 'survives normalize');
});

test('linking also reaches an open task that was skipped as a duplicate, never a done one', () => {
  const data = { ...mergeExtras(blank(), { lists: parseExtras({ lists: [{ name: L, items: ['a'] }] }).lists }).data };
  const open = { ...normalize({ tasks: [{ id: 't1', title: 'Look at new rentals' }] }).tasks[0] };
  const done = { ...open, id: 't2', done: true };
  const r = linkLists({ ...data, tasks: [open, done] }, [{ title: 'look at new rentals', checklist: L }, { title: 'Other', checklist: 'Missing list' }]);
  assert.equal(r.data.tasks[0].checklist, data.checklists[0].id);
  assert.equal(r.data.tasks[1].checklist, '');
  assert.equal(r.linked, 1);
});

test('an item with a link shows an Open link, escaped; one without shows none', async () => {
  const { itemRow } = await import('../www/js/ui/lists.js');
  const html = itemRow('l', { id: 'a', text: 'Borella · Rs 145k', url: 'https://e.com/?a=1&b="2"', done: false });
  assert.match(html, /<a class="ilink" href="https:\/\/e\.com\/\?a=1&amp;b=&quot;2&quot;"[^>]*>Open<\/a>/);
  assert.doesNotMatch(itemRow('l', { id: 'b', text: 'Milk', done: false }), /ilink/);
});
