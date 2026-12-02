import { test } from 'node:test';
import assert from 'node:assert/strict';
import { quickParse } from '../www/js/quickadd.js';
import { parseD } from '../www/js/dates.js';

const now = parseD('2026-12-01'); // Tuesday

test('full TickTick-style line', () => {
  const r = quickParse('Pay rent fri 5pm #home #money ~Personal !3 every month', now);
  assert.deepEqual(r, { title: 'Pay rent', due: '2026-12-04', time: '17:00', tags: ['home', 'money'], list: 'Personal', stakes: 3, repeat: 'monthly', est: null });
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

test('a duration like "5m", "10 min" or "1h" sets how long the task takes', () => {
  const now = new Date(2026, 11, 1);
  assert.deepEqual([quickParse('Send Nimal the deck 5m', now).est, quickParse('Send Nimal the deck 5m', now).title], [5, 'Send Nimal the deck']);
  assert.equal(quickParse('Call bank 10 min tomorrow', now).est, 10);
  assert.equal(quickParse('Review draft 1h', now).est, 60);
  assert.equal(quickParse('Review draft 1.5h', now).est, 90);
  assert.equal(quickParse('Meet at 5pm', now).est, null); // a time, not a duration
  assert.equal(quickParse('Buy 2 milk', now).est, null);
});

test('minutes: "0 min" means a quick task; nothing said means no estimate', () => {
  assert.equal(quickParse('Text Sam 0 min', now).est, 0);
  assert.equal(quickParse('Text Sam 0m', now).title, 'Text Sam');
  assert.equal(quickParse('Write memo 20m', now).est, 20);
  assert.equal(quickParse('Write memo', now).est, null);
});

test('day and month names only count as whole words, never inside a longer word', () => {
  const at = new Date(2026, 11, 3); // Thursday
  for (const s of ['Call Sunil', 'Fix the monitor', 'Buy wedding gift', 'Satisfy the reviewer', 'Friends dinner', 'Buy sunscreen', 'Thank Tuesdays team', 'True up the budget']) {
    const r = quickParse(s, at);
    assert.deepEqual([r.title, r.due], [s, ''], s);
  }
  assert.deepEqual([quickParse('Go to market 5 stalls', at).title, quickParse('Go to market 5 stalls', at).due], ['Go to market 5 stalls', '']);
  assert.deepEqual([quickParse('Decide 2 things', at).title, quickParse('Decide 2 things', at).due], ['Decide 2 things', '']);
});

test('real day and month words still work, short and long', () => {
  const at = new Date(2026, 11, 3); // Thursday
  assert.equal(quickParse('Call bank sun', at).due, '2026-12-06');
  assert.equal(quickParse('Call bank sunday', at).due, '2026-12-06');
  assert.equal(quickParse('Pay rent next mon', at).due, '2026-12-14');
  assert.equal(quickParse('Pay rent wednesday', at).due, '2026-12-09');
  assert.equal(quickParse('Trip thurs', at).due, '2026-12-03');
  assert.equal(quickParse('Trip tues', at).due, '2026-12-08');
  assert.equal(quickParse('Report march 5', at).due, '2027-03-05');
  assert.equal(quickParse('Report 5 sept', at).due, '2027-09-05');
  assert.equal(quickParse('Report dec 20', at).due, '2026-12-20');
});
