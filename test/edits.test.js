import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fingerprint, parseEdits, applyEdits, EDITS_FORMAT } from '../www/js/edits.js';
import { blank } from '../www/js/store.js';
import { newTask } from '../www/js/tasks.js';
import { switchTo } from '../www/js/focus.js';

const step = (id, text, extra = {}) => ({ id, text, est: 10, done: false, actual: null, ...extra });
const data = () => ({ ...blank(), tasks: [
  newTask({ id: 'a', title: 'Report', list: 'Work', due: '2026-12-05', remind: 'morning', steps: [step('a1', 'Draft', { done: true, actual: 12 }), step('a2', 'Edit'), step('a3', 'Send')] }),
  newTask({ id: 'b', title: 'Card', kind: 'life', list: 'Personal', steps: [step('b1', 'Print photos')] }),
] });
const fp = (d, id) => fingerprint(d.tasks.find(t => t.id === id));
const file = ops => JSON.stringify({ format: EDITS_FORMAT, edits: ops });

test('fingerprint changes when the content changes, not for bookkeeping fields', () => {
  const d = data(), t = d.tasks[0];
  assert.equal(fingerprint(t), fingerprint({ ...t, nudged: true, created: 1 }));
  assert.notEqual(fingerprint(t), fingerprint({ ...t, title: 'Report v2' }));
  assert.notEqual(fingerprint(t), fingerprint({ ...t, steps: t.steps.map(s => (s.id === 'a2' ? { ...s, done: true } : s)) }));
  assert.match(fingerprint(t), /^[0-9a-f]{8}$/);
});

test('parseEdits accepts the format and rejects junk with a readable reason', () => {
  assert.equal(parseEdits(file([{ op: 'done', id: 'a', seen: 'abcdef12' }])).length, 1);
  assert.throws(() => parseEdits('nope'), /not JSON/);
  assert.throws(() => parseEdits(JSON.stringify({ format: 'x', edits: [] })), /edits file/);
  assert.throws(() => parseEdits(file([{ op: 'explode', id: 'a', seen: 'abcdef12' }])), /Edit 1: unknown op/);
  assert.throws(() => parseEdits(file([{ op: 'done', id: 'a' }])), /Edit 1: missing seen/);
  assert.throws(() => parseEdits(file([{ op: 'update', id: 'a', seen: 'abcdef12', set: { colour: 'red' } }])), /Edit 1: cannot set colour/);
  assert.throws(() => parseEdits(file([{ op: 'steps', id: 'a', seen: 'abcdef12', steps: [] }])), /Edit 1: steps/);
  assert.throws(() => parseEdits(file([{ op: 'update', id: 'a', seen: 'abcdef12', set: { due: '5 Dec' } }])), /Edit 1: due/);
});

test('update changes fields, keeps the rest, sets the reminder from the new date', () => {
  const d = data();
  const { data: out, applied, skipped } = applyEdits(d, parseEdits(file([
    { op: 'update', id: 'b', seen: fp(d, 'b'), set: { title: 'Anniversary card', due: '2026-12-08', time: '18:00', list: 'Gifts', tags: ['Family', 'card'] } },
  ])));
  const b = out.tasks.find(t => t.id === 'b');
  assert.deepEqual([b.title, b.due, b.time, b.remind, b.list, b.kind, b.tags], ['Anniversary card', '2026-12-08', '18:00', 'at', 'Gifts', 'life', ['family', 'card']]);
  assert.ok(out.lists.includes('Gifts'));
  assert.equal(d.tasks[1].title, 'Card', 'immutable');
  assert.deepEqual([applied.length, skipped.length], [1, 0]);
});

test('an edit to a task changed on the phone since is skipped, others still apply', () => {
  const d = data();
  const stale = fp(d, 'a');
  const changed = { ...d, tasks: d.tasks.map(t => (t.id === 'a' ? { ...t, title: 'Report (phone edit)' } : t)) };
  const { data: out, applied, skipped } = applyEdits(changed, parseEdits(file([
    { op: 'update', id: 'a', seen: stale, set: { title: 'From Claude' } },
    { op: 'done', id: 'b', seen: fp(d, 'b') },
    { op: 'delete', id: 'zz', seen: 'abcdef12' },
  ])));
  assert.equal(out.tasks.find(t => t.id === 'a').title, 'Report (phone edit)');
  assert.ok(out.tasks.find(t => t.id === 'b').done);
  assert.equal(applied.length, 1);
  assert.deepEqual(skipped.map(s => [s.id, s.reason]), [['a', 'changed on the phone'], ['zz', 'not found']]);
});

test('steps: replace the list, keep done steps and their times, new ones get ids', () => {
  const d = data();
  const { data: out } = applyEdits(d, parseEdits(file([{ op: 'steps', id: 'a', seen: fp(d, 'a'), steps: [
    { id: 'a1', text: 'Draft', est: 10, done: true }, { text: 'Edit the intro', est: 15 }, { text: 'Edit the rest', est: 90 }, { id: 'a3', text: 'Send to Ana', est: 0 },
  ] }])));
  const a = out.tasks.find(t => t.id === 'a');
  assert.deepEqual(a.steps.map(s => [s.text, s.est, s.done]), [['Draft', 10, true], ['Edit the intro', 15, false], ['Edit the rest', 60, false], ['Send to Ana', 0, false]]);
  assert.equal(a.steps[0].actual, 12);
  assert.equal(a.steps[3].id, 'a3');
  assert.ok(a.steps[1].id && a.steps[1].id !== a.steps[2].id);
});

test('steps must leave something open; use done to finish a task', () => {
  const d = data();
  const r = applyEdits(d, parseEdits(file([{ op: 'steps', id: 'b', seen: fp(d, 'b'), steps: [{ text: 'x', done: true }] }])));
  assert.deepEqual(r.skipped.map(s => s.reason), ['no open step left (use done)']);
});

test('done, reopen and delete use the normal task rules', () => {
  let d = switchTo(data(), 'a', 1);
  d = applyEdits(d, parseEdits(file([{ op: 'done', id: 'a', seen: fp(d, 'a') }]))).data;
  assert.ok(d.tasks.find(t => t.id === 'a').done);
  assert.equal(d.active, null);
  d = applyEdits(d, parseEdits(file([{ op: 'reopen', id: 'a', seen: fp(d, 'a') }]))).data;
  assert.equal(d.tasks.find(t => t.id === 'a').done, false);
  d = applyEdits(d, parseEdits(file([{ op: 'delete', id: 'b', seen: fp(d, 'b') }]))).data;
  assert.deepEqual(d.tasks.map(t => t.id), ['a']);
});

test('later edits in one batch see the earlier ones (the fingerprint rolls forward)', () => {
  const d = data();
  const r = applyEdits(d, parseEdits(file([
    { op: 'update', id: 'b', seen: fp(d, 'b'), set: { title: 'Card 2' } },
    { op: 'update', id: 'b', seen: fp(d, 'b'), set: { stakes: 3 } },
  ])));
  const b = r.data.tasks.find(t => t.id === 'b');
  assert.deepEqual([b.title, b.stakes, r.applied.length], ['Card 2', 3, 2]);
});
