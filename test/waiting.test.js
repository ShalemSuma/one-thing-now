import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanWait, startWaiting, heardBack, nudged, waitLonger, checkins, waitingTasks, isAway, askAgain, backIn, DEFAULT_WAIT_DAYS, ASK_AFTER } from '../www/js/waiting.js';
import { newTask, completeTask, reopenTask, filterTasks } from '../www/js/tasks.js';
import { schedule } from '../www/js/schedule.js';
import { normalize } from '../www/js/store.js';
import { applyEdits, fingerprint, parseEdits } from '../www/js/edits.js';
import { wanted } from '../www/js/notify.js';
import { firstStale } from '../www/js/stale.js';
import { leftOver } from '../www/js/morning.js';
import { activeTask } from '../www/js/focus.js';

// Wednesday 9 Dec 2026, midday.
const NOW = new Date(2026, 11, 9, 12, 0);
const data = (tasks, o = {}) => ({ tasks, log: [], lists: ['Inbox', 'Work'], holidays: '', settings: {}, habits: [], pauses: [], days: {}, active: null, ...o });
const task = (id, o = {}) => newTask({ id, title: id, list: 'Work', steps: [{ id: `${id}1`, text: 'Email Priya', est: 10, done: false, actual: null }, { id: `${id}2`, text: 'Use her answer', est: 20, done: false, actual: null }], ...o });
const wait = (on, back, o = {}) => ({ on, back, since: '2026-12-05', nudges: 0, ...o });

test('saved waits are checked; junk is dropped', () => {
  assert.deepEqual(cleanWait({ on: '  Priya ', back: '2026-12-12', since: '2026-12-01', nudges: 1 }), { on: 'Priya', back: '2026-12-12', since: '2026-12-01', nudges: 1 });
  assert.equal(cleanWait({ on: 'Priya', back: 'soon' }), null);
  assert.equal(cleanWait(null), null);
  assert.equal(cleanWait({ on: '', back: '2026-12-12' }).on, 'them');
  assert.equal(cleanWait({ on: 'x'.repeat(200), back: '2026-12-12' }).on.length, 60);
  assert.equal(cleanWait({ on: 'P', back: '2026-12-12', nudges: -3 }).nudges, 0);
});

test('waiting starts today, checks in after 3 days by default, and unpins the task', () => {
  const d = data([task('a')], { active: { taskId: 'a', at: 1 } });
  const next = startWaiting(d, 'a', 'Priya', '', NOW);
  assert.deepEqual(next.tasks[0].wait, { on: 'Priya', back: '2026-12-12', since: '2026-12-09', nudges: 0 });
  assert.equal(DEFAULT_WAIT_DAYS, 3);
  assert.equal(next.active, null);
  assert.equal(d.tasks[0].wait, undefined); // the original is untouched
  assert.equal(startWaiting(d, 'a', 'Priya', '2026-12-20', NOW).tasks[0].wait.back, '2026-12-20');
  assert.equal(startWaiting(d, 'a', 'Priya', '2026-12-01', NOW).tasks[0].wait.back, '2026-12-10'); // never in the past
});

test('a task you are waiting on leaves the plan, and a switched-to one is no longer pinned', () => {
  const d = data([task('a', { due: '2026-12-09', wait: wait('Priya', '2026-12-12') }), task('b')]);
  const s = schedule(d, NOW);
  assert.deepEqual(s.order, ['b']);
  assert.equal(activeTask({ ...d, active: { taskId: 'a', at: 1 } }), null);
});

test('check-ins come due on their day, oldest first; waiting ones still away are not due', () => {
  const d = data([
    task('later', { wait: wait('Ana', '2026-12-15') }),
    task('today', { wait: wait('Priya', '2026-12-09') }),
    task('past', { wait: wait('Raj', '2026-12-07') }),
    task('done', { wait: wait('Kim', '2026-12-01'), done: true }),
  ]);
  assert.deepEqual(checkins(d, NOW).map(t => t.id), ['past', 'today']);
  assert.deepEqual(waitingTasks(d).map(t => t.id), ['past', 'today', 'later']);
  assert.equal(isAway(d.tasks[0], '2026-12-09'), true);
  assert.equal(isAway(d.tasks[1], '2026-12-09'), false);
});

test('heard back ends the wait; a nudge counts and checks in again later; more time keeps the count', () => {
  const d = data([task('a', { wait: wait('Priya', '2026-12-09') })]);
  assert.equal(heardBack(d, 'a').tasks[0].wait, null);
  const n = nudged(d, 'a', NOW);
  assert.deepEqual([n.tasks[0].wait.nudges, n.tasks[0].wait.back], [1, backIn(DEFAULT_WAIT_DAYS, NOW)]);
  const m = waitLonger(n, 'a', '2026-12-16', NOW);
  assert.deepEqual([m.tasks[0].wait.nudges, m.tasks[0].wait.back], [1, '2026-12-16']);
  assert.equal(waitLonger(n, 'a', 'junk', NOW), n);
});

test('after two nudges it asks whether you are still waiting', () => {
  assert.equal(ASK_AFTER, 2);
  assert.equal(askAgain({ wait: wait('P', '2026-12-09', { nudges: 1 }) }), false);
  assert.equal(askAgain({ wait: wait('P', '2026-12-09', { nudges: 2 }) }), true);
});

test('finishing or reopening a task ends the wait', () => {
  const d = data([task('a', { wait: wait('Priya', '2026-12-09') })]);
  const done = completeTask(d, 'a', NOW.getTime());
  assert.equal(done.tasks[0].wait, null);
  assert.equal(reopenTask(d, 'a').tasks[0].wait, null);
});

test('loading keeps a valid wait and drops it from finished tasks', () => {
  const d = normalize({ tasks: [task('a', { wait: wait('Priya', '2026-12-12') }), task('b', { wait: wait('Ana', '2026-12-12'), done: true }), task('c', { wait: 'x' })] });
  assert.equal(d.tasks[0].wait.on, 'Priya');
  assert.equal(d.tasks[1].wait, null);
  assert.equal(d.tasks[2].wait, null);
});

test('the Waiting list shows the tasks you are waiting on', () => {
  const ts = [task('a', { wait: wait('Priya', '2026-12-12') }), task('b')];
  assert.deepEqual(filterTasks(ts, { kind: 'smart', value: 'waiting' }).map(t => t.id), ['a']);
});

test('one reminder on the check-in day, at 10:00', () => {
  const d = data([task('a', { wait: wait('Priya', '2026-12-12') }), task('b', { wait: wait('Ana', '2026-12-08') })]);
  const ns = wanted(d, NOW).filter(n => /heard back/i.test(n.title));
  assert.equal(ns.length, 1);
  assert.equal(ns[0].title, 'Heard back from Priya?');
  assert.equal(ns[0].body, 'a');
  assert.deepEqual(ns[0].schedule.at, new Date(2026, 11, 12, 10, 0));
});

test('a task you are waiting on is not asked about as stale or left over', () => {
  const ts = [task('a', { due: '2026-12-01', wait: wait('Priya', '2026-12-12') })];
  assert.equal(firstStale(ts, NOW), null);
  assert.deepEqual(leftOver({ tasks: ts }, NOW), []);
});

test('Claude Code can start or end a wait; the fingerprint of a task not waiting is unchanged', () => {
  const t = task('a');
  const before = fingerprint(t);
  assert.equal(fingerprint({ ...t, wait: null }), before);
  assert.notEqual(fingerprint({ ...t, wait: wait('Priya', '2026-12-12') }), before);
  const edits = parseEdits(JSON.stringify({ format: 'one-thing-now-edits', edits: [{ op: 'update', id: 'a', seen: before, set: { wait: { on: 'Priya', back: '2026-12-14' } } }] }));
  const r = applyEdits(data([t]), edits, NOW.getTime());
  assert.deepEqual(r.data.tasks[0].wait, { on: 'Priya', back: '2026-12-14', since: '2026-12-09', nudges: 0 });
  const off = parseEdits(JSON.stringify({ format: 'one-thing-now-edits', edits: [{ op: 'update', id: 'a', seen: fingerprint(r.data.tasks[0]), set: { wait: null } }] }));
  assert.equal(applyEdits(r.data, off, NOW.getTime()).data.tasks[0].wait, null);
  assert.throws(() => parseEdits(JSON.stringify({ format: 'one-thing-now-edits', edits: [{ op: 'update', id: 'a', seen: before, set: { wait: { on: 'P', back: 'soon' } } }] })), /wait is not valid/);
});

test('in the lists, a task you are waiting on sits under Waiting on, not under its old date', async () => {
  const { groupLabel } = await import('../www/js/tasks.js');
  const today0 = new Date(2026, 11, 9);
  const away = task('a', { due: '2026-12-09', wait: wait('Raj', '2026-12-11') });
  const back = task('b', { due: '2026-12-09', wait: wait('Raj', '2026-12-09') });
  assert.equal(groupLabel(away, today0), 'Waiting on');
  assert.equal(groupLabel(back, today0), 'Today'); // its check-in day has come: back with the rest
  const ts = [away, back, task('c', { due: '2026-12-09' })];
  assert.deepEqual(filterTasks(ts, { kind: 'smart', value: 'today' }, '', today0).map(t => t.id), ['b', 'c']);
  assert.deepEqual(filterTasks(ts, { kind: 'smart', value: 'week' }, '', today0).map(t => t.id), ['b', 'c']);
  assert.deepEqual(filterTasks(ts, { kind: 'smart', value: 'all' }, '', today0).map(t => t.id).sort(), ['a', 'b', 'c']);
});

test('the morning card and deadline reminders leave out a task you are waiting on', async () => {
  const { dueToday, nextUp } = await import('../www/js/morning.js');
  const d = data([task('a', { due: '2026-12-09', time: '15:00', remind: 'at', wait: wait('Raj', '2026-12-11') }), task('b', { due: '2026-12-10', wait: wait('Raj', '2026-12-11') }), task('c', { due: '2026-12-09' })]);
  assert.deepEqual(dueToday(d, NOW).map(t => t.id), ['c']);
  assert.deepEqual(nextUp(d, NOW).map(t => t.id), []);
  assert.equal(wanted(d, NOW).some(n => n.body === 'Due 15:00'), false);
});
