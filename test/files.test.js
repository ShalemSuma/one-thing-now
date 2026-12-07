import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanFile, cleanFiles, typeOf, safeName, rawUrl, blobName, sealBytes, openBytes, newFileId, fileAt, staleBlobs, filesFor, fmtSize, fromImport, MAX_FILES } from '../www/js/files.js';
import { toB64 } from '../www/js/inbox.js';
import { normalize, blank } from '../www/js/store.js';
import { parseImport } from '../www/js/backup.js';
import { parseEdits, applyEdits, fingerprint, EDITS_FORMAT } from '../www/js/edits.js';
import { newTask } from '../www/js/tasks.js';

const KEY = toB64(new Uint8Array(32).fill(7));
const GIST = 'a'.repeat(32);
const meta = (o = {}) => ({ id: 'mabc123-x1y2z3w4', name: 'Resume.pdf', size: 1200, step: '', user: 'Someone-1', gist: GIST, ...o });

test('a file description is validated; its type comes from the name, never from the sender', () => {
  assert.deepEqual(cleanFile(meta({ type: 'text/html' })), { id: 'mabc123-x1y2z3w4', name: 'Resume.pdf', type: 'application/pdf', size: 1200, step: '', user: 'Someone-1', gist: GIST });
  assert.equal(cleanFile(meta({ id: '../etc' })), null);
  assert.equal(cleanFile(meta({ gist: 'nothex' })), null);
  assert.equal(cleanFile(meta({ user: 'bad/user' })), null);
  assert.equal(cleanFile(meta({ name: '' })), null);
  assert.equal(cleanFile(null), null);
  assert.equal(typeOf('notes.DOCX'), 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  assert.equal(typeOf('mystery.bin'), 'application/octet-stream');
});

test('file names lose path and control characters', () => {
  assert.equal(safeName('../a/b\\c:d?.pdf'), '.. a b c d .pdf');
  assert.equal(safeName('x'.repeat(300)).length, 120);
});

test('a task keeps at most MAX_FILES files, no duplicates, and a step link only to a step it has', () => {
  const many = Array.from({ length: MAX_FILES + 3 }, (_, i) => meta({ id: `m${i}aaaaa-bbbbcccc` }));
  assert.equal(cleanFiles(many).length, MAX_FILES);
  assert.equal(cleanFiles([meta(), meta()]).length, 1);
  assert.equal(cleanFiles([meta({ step: 's1' })], ['s1'])[0].step, 's1');
  assert.equal(cleanFiles([meta({ step: 'gone' })], ['s1'])[0].step, '');
  assert.deepEqual(cleanFiles('junk'), []);
});

test('the raw address is built from checked parts only', () => {
  assert.equal(blobName('mabc123-x1y2z3w4'), 'mabc123-x1y2z3w4.otn');
  assert.equal(rawUrl(cleanFile(meta())), `https://gist.githubusercontent.com/Someone-1/${GIST}/raw/mabc123-x1y2z3w4.otn`);
});

test('bytes survive sealing and opening; a wrong key fails', async () => {
  const bytes = new Uint8Array([0, 1, 2, 250, 255, 37]);
  const text = await sealBytes(bytes, KEY);
  assert.deepEqual([...await openBytes(text, KEY)], [...bytes]);
  await assert.rejects(openBytes(text, toB64(new Uint8Array(32).fill(8))));
  await assert.rejects(openBytes('not json', KEY), /not a file/);
});

test('file ids carry their upload time', () => {
  const id = newFileId(1_700_000_000_000);
  assert.ok(cleanFile(meta({ id })));
  assert.equal(fileAt(id), 1_700_000_000_000);
});

test('blobs no task uses any more are stale, but only once the snapshot is newer than them', () => {
  const DAY = 86400000, snapAt = 100 * DAY;
  const old = newFileId(snapAt - 3 * DAY), kept = newFileId(snapAt - 3 * DAY), fresh = newFileId(snapAt - 1000);
  const snap = { at: snapAt, tasks: [{ files: [{ id: kept }] }, { title: 'no files' }] };
  assert.deepEqual(staleBlobs([blobName(old), blobName(kept), blobName(fresh), 'README'], snap), [blobName(old)]);
});

test('filesFor picks the task files or one step\'s files', () => {
  const t = { files: [meta({ id: 'aaaaaa1-aaaa' }), meta({ id: 'bbbbbb1-bbbb', step: 's2' })] };
  assert.deepEqual(filesFor(t).map(f => f.id), ['aaaaaa1-aaaa']);
  assert.deepEqual(filesFor(t, 's2').map(f => f.id), ['bbbbbb1-bbbb']);
  assert.deepEqual(filesFor({}), []);
});

test('sizes read like a person would say them', () => {
  assert.equal(fmtSize(900), '900 B');
  assert.equal(fmtSize(1536), '2 KB');
  assert.equal(fmtSize(2.5 * 1024 * 1024), '2.5 MB');
});

test('an imported file names its step by number; it becomes that step\'s id', () => {
  const steps = [{ id: 'x1' }, { id: 'x2' }];
  const out = fromImport([meta({ step: 2 }), meta({ id: 'cccccc1-cccc', step: 9 }), meta({ id: 'dddddd1-dddd' })], steps);
  assert.deepEqual(out.map(f => f.step), ['x2', '', '']);
});

test('stored tasks keep their files; a step that is gone drops the link', () => {
  const d = normalize({ ...blank(), tasks: [newTask({ id: 't', title: 'Apply', steps: [{ id: 's1', text: 'Send', est: 5 }], files: [meta({ step: 's1' }), meta({ id: 'eeeeee1-eeee', step: 'nope' }), { id: 'junk' }] })] });
  assert.deepEqual(d.tasks[0].files.map(f => [f.id, f.step]), [['mabc123-x1y2z3w4', 's1'], ['eeeeee1-eeee', '']]);
  assert.deepEqual(normalize({ tasks: [{ id: 'u', title: 'Old' }] }).tasks[0].files, []);
});

test('a tasks file can carry files, linked to a step by its number', () => {
  const r = parseImport(JSON.stringify({ format: 'one-thing-now-tasks', tasks: [{ title: 'Apply to Acme', steps: [{ text: 'Check resume' }, { text: 'Submit' }], files: [meta({ step: 1 })] }] }));
  const t = r.tasks[0];
  assert.equal(t.files.length, 1);
  assert.equal(t.files[0].step, t.steps[0].id);
});

test('attach and detach edits change only the files, and apply even if the task changed on the phone', () => {
  const d = { ...blank(), tasks: [newTask({ id: 'a', title: 'Apply', steps: [{ id: 's1', text: 'Send', est: 5, done: false, actual: null }], files: [cleanFile(meta())] })] };
  const before = fingerprint(d.tasks[0]);
  const edits = parseEdits(JSON.stringify({ format: EDITS_FORMAT, edits: [
    { op: 'attach', id: 'a', files: [meta({ id: 'ffffff1-ffff', name: 'Cover.docx', step: 's1' })] },
    { op: 'detach', id: 'a', files: ['mabc123-x1y2z3w4'] },
  ] }));
  const r = applyEdits(d, edits);
  assert.equal(r.applied.length, 2);
  assert.deepEqual(r.data.tasks[0].files.map(f => [f.name, f.step]), [['Cover.docx', 's1']]);
  assert.equal(fingerprint(r.data.tasks[0]), before);
  assert.throws(() => parseEdits(JSON.stringify({ format: EDITS_FORMAT, edits: [{ op: 'attach', id: 'a', files: [{ id: 'bad' }] }] })), /Edit 1: file 1 is not valid/);
  assert.throws(() => parseEdits(JSON.stringify({ format: EDITS_FORMAT, edits: [{ op: 'detach', id: 'a', files: [] }] })), /Edit 1: files/);
});
