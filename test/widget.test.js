import { test } from 'node:test';
import assert from 'node:assert/strict';
import { widgetSnapshot } from '../www/js/widget.js';
import { upNext } from '../www/js/schedule.js';

const now = new Date(2026, 11, 2);
const step = (text, done = false, est = 20) => ({ id: text, text, est, done });
const task = o => ({ id: o.title, list: 'Work', kind: 'work', stakes: 2, due: '', time: '', done: false, created: 1, steps: [], ...o });
const data = tasks => ({ tasks, log: [], holidays: '', settings: { workMin: 180, lifeMin: 90 } });

test('upNext lists dated tasks by urgency, then undated ones (started first)', () => {
  const d = data([
    task({ title: 'Undated fresh', created: 1 }),
    task({ title: 'Undated started', created: 2, steps: [step('a', true), step('b')] }),
    task({ title: 'Due later', due: '2027-01-30' }),
    task({ title: 'Due soon', due: '2026-12-04' }),
    task({ title: 'Done', done: true, due: '2026-12-03' }),
  ]);
  assert.deepEqual(upNext(d, now).map(t => t.title), ['Due soon', 'Due later', 'Undated started', 'Undated fresh']);
});

test('the snapshot holds the step to do now and what comes after', () => {
  const d = data([
    task({ title: 'Pension paper', due: '2026-12-04', time: '10:00', steps: [step('Outline', true), step('Draft results', false, 60)] }),
    task({ title: 'Call bank', list: 'Inbox' }),
  ]);
  const s = widgetSnapshot(d, now, 5);
  assert.deepEqual(s, {
    v: 1, at: 5,
    now: { task: 'Pension paper', step: 'Draft results', est: 60, due: '2026-12-04', time: '10:00', list: 'Work' },
    next: [{ title: 'Call bank', due: '', progress: '' }],
    more: 0,
  });
  assert.deepEqual(widgetSnapshot(data([]), now, 1), { v: 1, at: 1, now: null, next: [], more: 0 });
});

test('the list is capped and counts the rest', () => {
  const d = data(Array.from({ length: 12 }, (_, i) => task({ title: `T${i}`, created: i })));
  const s = widgetSnapshot(d, now);
  assert.equal(s.next.length, 8);
  assert.equal(s.more, 3);
});
