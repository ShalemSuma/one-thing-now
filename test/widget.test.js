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
    now: { task: 'Pension paper', step: 'Draft results', stepId: 'Draft results', est: 60, stepNo: 2, stepCount: 3, due: '2026-12-04', time: '10:00', list: 'Work', colour: '#5cc8be', kind: 'work' },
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

test('the widget shows a task you switched to', async () => {
  const { widgetSnapshot: widgetState } = await import('../www/js/widget.js');
  const { switchTo } = await import('../www/js/focus.js');
  const { blank } = await import('../www/js/store.js');
  const { newTask } = await import('../www/js/tasks.js');
  const step = (id, text) => ({ id, text, est: 10, done: false, actual: null });
  const data = { ...blank(), tasks: [newTask({ id: 'a', title: 'First', due: '2026-12-03', steps: [step('a1', 'One')] }), newTask({ id: 'b', title: 'Other', steps: [step('b1', 'Two')] })] };
  const s = widgetState(switchTo(data, 'b'), new Date(2026, 11, 3, 9));
  assert.match(JSON.stringify(s), /Two/);
});

test('while paused the widget is told until when; afterwards nothing about it', async () => {
  const { startPause } = await import('../www/js/pause.js');
  const d = startPause(data([]), 60, now);
  const s = widgetSnapshot(d, now, 1);
  assert.equal(s.pausedUntil, now.getTime() + 3600e3);
  assert.ok(s.pausedLabel);
  assert.ok(!('pausedUntil' in widgetSnapshot(d, new Date(now.getTime() + 3601e3), 1)));
});
