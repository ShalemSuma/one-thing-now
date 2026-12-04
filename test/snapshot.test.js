import { test } from 'node:test';
import assert from 'node:assert/strict';
import { snapshotOf, sameSnapshot, snapshotHash, sealSnapshot, openSnapshot, SNAPSHOT_FORMAT, DONE_KEEP_DAYS, parseToken } from '../www/js/snapshot.js';
import { fingerprint } from '../www/js/edits.js';
import { toB64 } from '../www/js/inbox.js';
import { blank } from '../www/js/store.js';
import { newTask } from '../www/js/tasks.js';

const DAY = 86400000, NOW = Date.UTC(2026, 11, 4, 6);
const data = () => ({
  ...blank(),
  settings: { ...blank().settings, aiKey: 'AIza-secret', inboxCode: 'otn1:secret', syncToken: 'github_pat_secret', inboxSeen: ['x'] },
  tasks: [
    newTask({ id: 'a', title: 'Open one', steps: [{ id: 's', text: 'Do', est: 5, done: false, actual: null }] }),
    newTask({ id: 'b', title: 'Done lately', done: true, doneAt: NOW - 2 * DAY }),
    newTask({ id: 'c', title: 'Done long ago', done: true, doneAt: NOW - (DONE_KEEP_DAYS + 1) * DAY }),
  ],
  log: Array.from({ length: 80 }, (_, i) => ({ taskId: 'a', text: `s${i}`, at: i })),
  active: { taskId: 'a', at: 1 },
});

test('the snapshot has open and recently done tasks with fingerprints, and no secrets', () => {
  const s = snapshotOf(data(), NOW);
  assert.equal(s.format, SNAPSHOT_FORMAT);
  assert.equal(s.at, NOW);
  assert.deepEqual(s.tasks.map(t => t.id), ['a', 'b']);
  assert.equal(s.tasks[0].fp, fingerprint(data().tasks[0]));
  assert.equal(s.log.length, 30);
  assert.deepEqual(s.active, { taskId: 'a', at: 1 });
  const text = JSON.stringify(s);
  for (const secret of ['AIza-secret', 'otn1:secret', 'github_pat_secret']) assert.ok(!text.includes(secret));
  assert.equal(s.settings, undefined);
});

test('sameSnapshot ignores the time it was taken', () => {
  const d = data();
  const a = snapshotOf(d, NOW), b = snapshotOf(d, NOW + 5000);
  assert.ok(sameSnapshot(a, b));
  const changed = { ...d, tasks: d.tasks.map((t, i) => (i ? t : { ...t, title: 'x' })) };
  assert.ok(!sameSnapshot(a, snapshotOf(changed, NOW)));
  assert.ok(!sameSnapshot(null, a));
  assert.match(snapshotHash(a), /^[0-9a-f]{8}$/);
});

test('seal and open round-trip; a wrong key or wrong format fails', async () => {
  const key = toB64(crypto.getRandomValues(new Uint8Array(32)));
  const sealed = await sealSnapshot(snapshotOf(data(), NOW), key);
  assert.ok(!JSON.stringify(sealed).includes('Open one'));
  assert.deepEqual((await openSnapshot(JSON.stringify(sealed), key)).tasks.map(t => t.id), ['a', 'b']);
  const other = toB64(crypto.getRandomValues(new Uint8Array(32)));
  await assert.rejects(openSnapshot(JSON.stringify(sealed), other));
  await assert.rejects(openSnapshot('{}', key), /No snapshot/);
});

test('parseToken accepts GitHub tokens only', () => {
  assert.equal(parseToken(' github_pat_11ABCDEFG0123456789_abcdefghijklmnopqrstuvwxyz '), 'github_pat_11ABCDEFG0123456789_abcdefghijklmnopqrstuvwxyz');
  assert.equal(parseToken('ghp_' + 'a'.repeat(36)), 'ghp_' + 'a'.repeat(36));
  assert.equal(parseToken('hello'), null);
  assert.equal(parseToken(''), null);
});
