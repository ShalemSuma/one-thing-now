import { test } from 'node:test';
import assert from 'node:assert/strict';
import { quickParse } from '../www/js/quickadd.js';
import { parseD } from '../www/js/dates.js';

const now = parseD('2026-12-01'); // Tuesday

test('full TickTick-style line', () => {
  const r = quickParse('Pay rent fri 5pm #home #money ~Personal !3 every month', now);
  assert.deepEqual(r, { title: 'Pay rent', due: '2026-12-04', time: '17:00', tags: ['home', 'money'], list: 'Personal', stakes: 3, repeat: 'monthly' });
});
test('relative dates', () => {
  assert.equal(quickParse('x today', now).due, '2026-12-01');
  assert.equal(quickParse('x tomorrow', now).due, '2026-12-02');
  assert.equal(quickParse('x in 2 weeks', now).due, '2026-12-15');
  assert.equal(quickParse('x next tue', now).due, '2026-12-08');
  assert.equal(quickParse('x tuesday', now).due, '2026-12-01');
});
test('absolute dates roll into next year when past', () => {
  assert.equal(quickParse('x 5/1', now).due, '2027-01-05');
  assert.equal(quickParse('x dec 15', now).due, '2026-12-15');
  assert.equal(quickParse('x 3 nov', now).due, '2027-11-03');
  assert.equal(quickParse('x 2027-02-04', now).due, '2027-02-04');
});
test('times and no-date', () => {
  const r = quickParse('Call mum at 9:30am', now);
  assert.equal(r.time, '09:30'); assert.equal(r.due, ''); assert.equal(r.title, 'Call mum');
  assert.equal(quickParse('Standup 14:15 daily', now).time, '14:15');
  assert.equal(quickParse('Standup 14:15 daily', now).repeat, 'daily');
  assert.equal(quickParse('Lunch 12pm', now).time, '12:00');
  assert.equal(quickParse('x !high', now).stakes, 3);
});
