import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanChecklists, setSection, renameSection, sectionsOf } from '../www/js/checklists.js';

const l = (id, extra = {}) => ({ id, name: id, type: 'check', items: [], body: '', ...extra });
const data = () => ({ tasks: [], checklists: [l('A', { section: 'Exercise' }), l('S'), l('B', { section: 'Exercise' }), l('T', { section: 'Trips' })] });

test('sections survive cleaning; junk is dropped', () => {
  const c = cleanChecklists([l('a', { section: '  Exercise  ', color: 'sage' }), l('b', { section: 7, color: 'neon' }), l('c', { section: 'x'.repeat(80) })]);
  assert.equal(c[0].section, 'Exercise');
  assert.equal(c[0].color, undefined, 'old picked colours are dropped');
  assert.equal(c[1].section, undefined);
  assert.equal(c[2].section.length, 40);
});

test('setSection puts a list in a section (empty takes it out); the original is untouched', () => {
  const d0 = data();
  const d = setSection(d0, 'S', ' Shopping ');
  assert.equal(d.checklists.find(x => x.id === 'S').section, 'Shopping');
  assert.equal(d0.checklists.find(x => x.id === 'S').section, undefined);
  assert.equal(setSection(d, 'S', '  ').checklists.find(x => x.id === 'S').section, undefined);
});

test('sectionsOf lists section names in order of first use, matching case-insensitively', () => {
  const d = setSection(data(), 'S', 'exercise');
  assert.deepEqual(sectionsOf(d.checklists), ['Exercise', 'Trips']);
  assert.equal(d.checklists.find(x => x.id === 'S').section, 'Exercise', 'joins the existing spelling');
});

test('renameSection renames every list in it; an empty name ungroups them', () => {
  const d = renameSection(data(), 'Exercise', 'Workout');
  assert.deepEqual(d.checklists.map(x => x.section), ['Workout', undefined, 'Workout', 'Trips']);
  const u = renameSection(data(), 'Exercise', '');
  assert.deepEqual(u.checklists.map(x => x.section), [undefined, undefined, undefined, 'Trips']);
  const merged = renameSection(data(), 'Trips', 'exercise');
  assert.deepEqual(sectionsOf(merged.checklists), ['Exercise'], 'renaming onto another section merges them');
});

