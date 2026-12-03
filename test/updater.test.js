import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { validBundle, shouldInstall, healTarget, staleDirs, addLog } from '../www/js/updater.js';
import { makeBundle } from '../scripts/make-bundle.mjs';

const good = { build: 9, native: 1, files: { 'index.html': '<p>', 'js/main.js': 'x', 'vendor/capacitor.js': 'y' } };

test('validBundle rejects unsafe or malformed bundles', () => {
  assert.equal(validBundle(good), true);
  assert.equal(validBundle(null), false);
  assert.equal(validBundle({ ...good, build: '9' }), false);
  assert.equal(validBundle({ ...good, files: { 'js/a.js': 'x' } }), false);
  assert.equal(validBundle({ ...good, files: { ...good.files, '../evil.js': 'x' } }), false);
  assert.equal(validBundle({ ...good, files: { ...good.files, '/abs.js': 'x' } }), false);
  assert.equal(validBundle({ ...good, files: { ...good.files, 'a/../../b.js': 'x' } }), false);
  assert.equal(validBundle({ ...good, files: { ...good.files, 'bin.so': 'x' } }), false);
});

test('shouldInstall only takes newer bundles for the same native shell', () => {
  const ctx = { current: 5, apkNative: 1, bad: null };
  assert.equal(shouldInstall(good, ctx), true);
  assert.equal(shouldInstall(good, { ...ctx, current: 9 }), false);
  assert.equal(shouldInstall(good, { ...ctx, apkNative: 2 }), false);
  assert.equal(shouldInstall(good, { ...ctx, apkNative: null }), false);
  assert.equal(shouldInstall(good, { ...ctx, bad: 9 }), false);
});

test('makeBundle packs text files and checks the stamp', () => {
  const dir = mkdtempSync(join(tmpdir(), 'otn-'));
  mkdirSync(join(dir, 'js'));
  writeFileSync(join(dir, 'index.html'), '<p>hi');
  writeFileSync(join(dir, 'js/version.js'), 'export const BUILD = 12;\nexport const NATIVE_LEVEL = 3;');
  const b = makeBundle(12, dir);
  assert.equal(b.native, 3);
  assert.equal(validBundle(b), true);
  assert.throws(() => makeBundle(13, dir), /stamped/);
  writeFileSync(join(dir, 'logo.png'), 'x');
  assert.throws(() => makeBundle(12, dir), /text files/);
});

test('healTarget: the built-in version goes back to a newer downloaded one that is not marked bad', () => {
  const live = { build: 35, path: '/d/files/bundles/35' };
  assert.equal(healTarget(live, { build: 24, bad: null }), live.path);
  assert.equal(healTarget(live, { build: 35, bad: null }), null);
  assert.equal(healTarget(live, { build: 24, bad: 35 }), null);
  assert.equal(healTarget(null, { build: 24, bad: null }), null);
  assert.equal(healTarget({ build: 'x', path: '' }, { build: 24, bad: null }), null);
});

test('staleDirs never deletes the running, persisted or staged version', () => {
  const names = ['33', '34', '35', '36'];
  const keep = ['/d/files/bundles/34', '/d/files/bundles/35/', '/d/files/bundles/36'];
  assert.deepEqual(staleDirs(names, keep), ['33']);
  assert.deepEqual(staleDirs(names, [null, '', undefined]), names);
});

test('addLog keeps the newest entries only', () => {
  let log = [];
  for (let i = 0; i < 15; i++) log = addLog(log, `e${i}`, i);
  assert.equal(log.length, 10);
  assert.deepEqual(log[0], { at: 14, what: 'e14' });
  assert.equal(addLog('junk', 'x', 1).length, 1);
});
