import { test } from 'node:test';
import assert from 'node:assert/strict';
import { needsDeadline, deadlineOptions, workLeft, setDeadline } from '../www/js/deadlines.js';

const t = o => ({ id: 'a', title: 'x', due: '', done: false, noDeadline: false, remind: 'none', time: '', steps: [], ...o });

test('needsDeadline skips dated, done and "no deadline on purpose" tasks', () => {
  const tasks = [t({ id: '1' }), t({ id: '2', due: '2026-12-05' }), t({ id: '3', done: true }), t({ id: '4', noDeadline: true }), t({ id: '5' })];
  assert.deepEqual(needsDeadline(tasks).map(x => x.id), ['1', '5']);
  assert.deepEqual(needsDeadline(tasks, ['5', '2']).map(x => x.id), ['5']);
});

test('deadline options from a Wednesday', () => {
  const o = deadlineOptions(new Date(2026, 11, 2)); // Wed 2 Dec 2026
  assert.deepEqual(o.map(x => `${x.label} ${x.date}`), [
    'Today 2026-12-02', 'Tomorrow 2026-12-03', 'This Friday 2026-12-04', 'Next Friday 2026-12-11',
    'In 2 weeks 2026-12-16', 'End of month 2026-12-31', 'In 3 months 2027-03-02',
  ]);
});

test('on a Thursday "This Friday" is tomorrow, so it is dropped; late in the month, month end moves on', () => {
  const o = deadlineOptions(new Date(2026, 11, 24)); // Thu 24 Dec
  assert.ok(!o.some(x => x.label === 'This Friday'));
  assert.equal(o.find(x => x.label === 'End of month').date, '2027-01-31');
});

test('workLeft and setDeadline', () => {
  assert.equal(workLeft(t({ steps: [{ est: 60 }, { est: 60, done: true }, { est: 30 }] })), 'about 2 hours of work');
  assert.equal(workLeft(t({ title: 'Call bank' })), 'about 15 minutes of work');
  assert.deepEqual(setDeadline(t({}), '2026-12-11'), t({ due: '2026-12-11', remind: 'morning' }));
  assert.equal(setDeadline(t({ time: '09:00' }), '2026-12-11').remind, 'at');
  assert.deepEqual(setDeadline(t({ id: 'z' }), ''), t({ id: 'z', noDeadline: true }));
});
