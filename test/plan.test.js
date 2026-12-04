import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openSteps, isOpen, minsOf, isQuick } from '../www/js/plan.js';

test('task without steps is its own single step', () => {
  assert.equal(openSteps({ id: 'x', title: 'Call bank', steps: [] })[0].text, 'Call bank');
  assert.ok(!isOpen({ id: 'x', title: 'y', done: true, steps: [] }));
});



test('minsOf keeps 0 and defaults only a missing estimate', () => {
  assert.equal(minsOf({ est: 0 }), 0);
  assert.equal(minsOf({ est: 25 }), 25);
  assert.equal(minsOf({}), 15);
  assert.equal(minsOf(null), 15);
});

test('isQuick looks at the next open step', () => {
  assert.equal(isQuick({ title: 'x', est: 0, steps: [] }), true);
  assert.equal(isQuick({ title: 'x', est: 15, steps: [] }), false);
  assert.equal(isQuick({ title: 'x', steps: [{ id: 'a', text: 'a', est: 10, done: true }, { id: 'b', text: 'b', est: 0, done: false }] }), true);
  assert.equal(isQuick({ title: 'x', done: true, est: 0, steps: [] }), false);
});
