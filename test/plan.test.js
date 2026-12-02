import { test } from 'node:test';
import assert from 'node:assert/strict';
import { speedFactor, openSteps, isOpen } from '../www/js/plan.js';

test('speedFactor needs 3 samples then uses clamped median', () => {
  assert.deepEqual(speedFactor([{ est: 10, actual: 20 }]), { f: 1, n: 1 });
  const log = [10, 20, 30].map(a => ({ est: 10, actual: a }));
  assert.equal(speedFactor(log).f, 2);
  assert.equal(speedFactor([{ est: 1, actual: 50 }, { est: 1, actual: 50 }, { est: 1, actual: 50 }]).f, 3);
});

test('task without steps is its own single step', () => {
  assert.equal(openSteps({ id: 'x', title: 'Call bank', steps: [] })[0].text, 'Call bank');
  assert.ok(!isOpen({ id: 'x', title: 'y', done: true, steps: [] }));
});

