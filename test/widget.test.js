import { test } from 'node:test';
import assert from 'node:assert/strict';
import { widgetSnapshot } from '../www/js/widget.js';
import { upNext } from '../www/js/schedule.js';

const now = new Date(2026, 11, 2);
const step = (text, done = false, est = 20) => ({ id: text, text, est, done });
const task = o => ({ id: o.title, list: 'Work', kind: 'work', stakes: 2, due: '', time: '', done: false, created: 1, steps: [], ...o });
const data = tasks => ({ tasks, log: [], holidays: '', settings: { blocks: [{ id: 'w', name: 'W', start: '00:00', min: 180, weekday: 'work', weekend: 'off' }, { id: 'l', name: 'L', start: '00:00', min: 90, weekday: 'life', weekend: 'life' }] } });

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

test('the snapshot holds only the step to do now (no backlog) and the widget look', () => {
  const d = data([
    task({ title: 'Pension paper', due: '2026-12-04', time: '10:00', steps: [step('Outline', true), step('Draft results', false, 60), step('Send')] }),
    task({ title: 'Call bank', list: 'Inbox' }),
  ]);
  const s = widgetSnapshot(d, now, 5);
  assert.deepEqual(s, {
    v: 2, at: 5,
    now: { task: 'Pension paper', step: 'Draft results', stepId: 'Draft results', est: 60, stepNo: 2, stepCount: 3, due: '2026-12-04', time: '10:00', list: 'Work', kind: 'work' },
    style: { alpha: 92, bg: '#1B1D22' },
  });
  assert.ok(!('next' in s));
  assert.deepEqual(widgetSnapshot(data([]), now, 1).now, null);
});

test('widget look comes from settings, clamped', () => {
  const look = settings => widgetSnapshot({ ...data([]), settings }, now).style;
  assert.deepEqual(look({ widgetAlpha: 5, widgetBg: 'accent' }), { alpha: 20, bg: '#3D56D6' });
  assert.deepEqual(look({ widgetAlpha: 64, widgetBg: 'nope' }), { alpha: 64, bg: '#1B1D22' });
});
