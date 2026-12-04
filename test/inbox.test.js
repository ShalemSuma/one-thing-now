import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseSetup, seal, open, newItems, remember, unpack, fetchInbox, toB64, GIST_FILE, summary } from '../www/js/inbox.js';

const key = toB64(new Uint8Array(32).fill(7));
const other = toB64(new Uint8Array(32).fill(9));
const gist = 'a'.repeat(32);
const batch = JSON.stringify({ format: 'one-thing-now-tasks', tasks: [{ title: 'Email Ana', steps: [{ text: 'Write it', est: 10 }] }] });

test('parseSetup accepts only a well-formed code', () => {
  assert.deepEqual(parseSetup(` otn1:${gist}:${key} `), { gist, key });
  assert.equal(parseSetup(`otn1:${gist}:short`), null);
  assert.equal(parseSetup(`otn1:XYZ:${key}`), null);
  assert.equal(parseSetup(''), null);
  assert.equal(parseSetup(null), null);
});

test('seal and open round-trip; the wrong key fails', async () => {
  const item = await seal(batch, key, 'i1', 5);
  assert.equal(item.id, 'i1');
  assert.ok(!item.ct.includes('Email'));
  assert.equal(await open(item, key), batch);
  await assert.rejects(open(item, other));
});

test('newItems: skips seen and malformed items, oldest first', () => {
  const content = JSON.stringify({ items: [{ id: 'b', at: 2, iv: 'x', ct: 'y' }, { id: 'a', at: 1, iv: 'x', ct: 'y' }, { id: 'c', at: 3 }, null, { id: 'd', at: 0, iv: 'x', ct: 'y' }] });
  assert.deepEqual(newItems(content, ['d']).map(x => x.id), ['a', 'b']);
  assert.deepEqual(newItems('not json', []), []);
  assert.deepEqual(newItems('{}', []), []);
});

test('remember keeps the most recent ids only', () => {
  const ids = Array.from({ length: 400 }, (_, i) => `i${i}`);
  const seen = remember([], ids);
  assert.equal(seen.length, 300);
  assert.equal(seen.at(-1), 'i399');
});

test('unpack turns good items into tasks and skips bad ones without throwing', async () => {
  const good = await seal(batch, key, 'g');
  const wrong = await seal(batch, other, 'w');
  const junk = await seal('hello', key, 'j');
  const r = await unpack([good, wrong, junk], key);
  assert.deepEqual(r.ids, ['g', 'w', 'j']);
  assert.equal(r.errors, 2);
  assert.equal(r.tasks.length, 1);
  assert.equal(r.tasks[0].title, 'Email Ana');
  assert.equal(r.tasks[0].steps[0].est, 10);
});

test('unpack sorts edit batches from task batches', async () => {
  const edits = JSON.stringify({ format: 'one-thing-now-edits', edits: [{ op: 'done', id: 'a', seen: '0123abcd' }] });
  const badEdits = JSON.stringify({ format: 'one-thing-now-edits', edits: [{ op: 'zap', id: 'a', seen: '0123abcd' }] });
  const r = await unpack([await seal(batch, key, 't'), await seal(edits, key, 'e'), await seal(badEdits, key, 'b')], key);
  assert.equal(r.tasks.length, 1);
  assert.deepEqual(r.edits.map(e => [e.op, e.id]), [['done', 'a']]);
  assert.equal(r.errors, 1);
});

test('fetchInbox reads the file, follows truncation and reports errors', async () => {
  const content = '{"items":[]}';
  const ok = async () => ({ status: 200, data: { files: { [GIST_FILE]: { content } } } });
  assert.equal(await fetchInbox(gist, ok), content);
  const trunc = async url => (url.includes('raw') ? { status: 200, data: content } : { status: 200, data: JSON.stringify({ files: { [GIST_FILE]: { truncated: true, raw_url: 'https://raw/x' } } }) });
  assert.equal(await fetchInbox(gist, trunc), content);
  await assert.rejects(fetchInbox(gist, async () => ({ status: 404 })), /not found/);
  await assert.rejects(fetchInbox(gist, async () => ({ status: 500 })), /500/);
  assert.equal(await fetchInbox(gist, async () => ({ status: 200, data: { files: {} } })), '');
});

test('summary says what arrived in one calm line', () => {
  assert.equal(summary({ added: 2, applied: 0, skipped: 0, errors: 0 }), 'Added 2 tasks from Claude Code.');
  assert.equal(summary({ added: 1, applied: 3, skipped: 0, errors: 0 }), 'Added 1 task and made 3 changes from Claude Code.');
  assert.equal(summary({ added: 0, applied: 1, skipped: 2, errors: 0 }), 'Made 1 change from Claude Code. 2 skipped: you changed those tasks here first.');
  assert.equal(summary({ added: 0, applied: 0, skipped: 0, errors: 1 }), '1 could not be read; check the setup code.');
  assert.equal(summary({ added: 0, applied: 0, skipped: 0, errors: 0 }), '');
  assert.equal(summary({ added: 0, applied: 0, skipped: 0, errors: 0, loud: true }), 'Nothing new from Claude Code.');
});
