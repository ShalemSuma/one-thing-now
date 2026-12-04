import { test } from 'node:test';
import assert from 'node:assert/strict';
import { schedule, upNext, extraThatFits, suggestedMoves } from '../www/js/schedule.js';

const TODAY = new Date(2026, 11, 2); // Wednesday 2 Dec 2026
let n = 0;
const steps = (...mins) => mins.map(m => ({ id: `s${n++}`, text: 'x', est: m, done: false }));
const task = o => ({ id: o.title, list: 'Personal', kind: 'life', stakes: 2, due: '', time: '', done: false, created: n++, steps: [], ...o });
const dayOf = (work, life) => [{ id: 'w', name: 'W', start: '00:00', min: work, weekday: 'work', weekend: 'off' }, { id: 'l', name: 'L', start: '00:00', min: life, weekday: 'life', weekend: 'life' }];
const data = (tasks, settings = {}, log = []) => ({ tasks, log, holidays: '', settings: { blocks: dayOf(180, 90), ...settings } });

test('time is shared: two tasks due the same day are planned one after the other, earliest deadline first', () => {
  const d = data([
    task({ title: 'B', due: '2026-12-06', steps: steps(90, 90) }),
    task({ title: 'A', due: '2026-12-04', steps: steps(90) }),
  ]);
  const s = schedule(d, TODAY);
  assert.deepEqual(s.order, ['A', 'B']);
  assert.deepEqual([s.byId.A.start, s.byId.A.finish, s.byId.A.status], ['2026-12-02', '2026-12-02', 'go']);
  assert.deepEqual([s.byId.B.start, s.byId.B.finish], ['2026-12-03', '2026-12-04']);
  assert.equal(s.overload.length, 0);
});

test('too much before a deadline is reported with the hours needed and the room there is', () => {
  // 6 h of personal work due Friday; 90 min a day Wed-Fri gives 4.5 h.
  const d = data([task({ title: 'Big', due: '2026-12-04', steps: steps(60, 60, 60, 60, 60, 60) })]);
  const s = schedule(d, TODAY);
  assert.equal(s.byId.Big.status, 'late');
  assert.equal(s.byId.Big.finish, '2026-12-05');
  assert.deepEqual(s.overload, [{ kind: 'life', by: '2026-12-04', need: 360, room: 270, ids: ['Big'] }]);
});

test('work only uses business days and the holiday list', () => {
  const d = { ...data([task({ title: 'W', kind: 'work', due: '2026-12-08', steps: steps(60, 60, 60, 60) })], { blocks: dayOf(120, 90) }), holidays: '2026-12-07 Test holiday' };
  const s = schedule(d, new Date(2026, 11, 4)); // Fri: 2 h Fri, weekend skipped, Mon is a holiday, 2 h Tue
  assert.deepEqual([s.byId.W.start, s.byId.W.finish, s.byId.W.status], ['2026-12-04', '2026-12-08', 'soon']);
});

test("today's budget shrinks by what was already done today", () => {
  const d = data([task({ title: 'A', due: '2026-12-10', steps: steps(60) })], {}, [{ taskId: 'A', est: 60, date: '2026-12-02' }]);
  const s = schedule(d, TODAY);
  // 90 - 60 = 30 minutes left today, so the hour is split over today and tomorrow.
  assert.deepEqual([s.byId.A.start, s.byId.A.finish], ['2026-12-02', '2026-12-03']);
  assert.equal(s.today.life.room, 30);
});

test('undated tasks fill the time after dated ones; Now order follows the plan', () => {
  const d = data([
    task({ title: 'Undated', steps: steps(30) }),
    task({ title: 'Work soon', kind: 'work', due: '2026-12-03', steps: steps(30) }),
    task({ title: 'Life later', due: '2026-12-20', steps: steps(30) }),
    task({ title: 'Done', done: true, due: '2026-12-02' }),
  ]);
  assert.deepEqual(upNext(d, TODAY).map(t => t.title), ['Work soon', 'Life later', 'Undated']);
  assert.equal(schedule(d, TODAY).byId.Undated.status, 'none');
});

test('overdue tasks come first and are marked overdue, but do not count as overload', () => {
  const d = data([task({ title: 'Old', due: '2026-11-30', steps: steps(30) }), task({ title: 'New', due: '2026-12-09', steps: steps(30) })]);
  const s = schedule(d, TODAY);
  assert.equal(s.order[0], 'Old');
  assert.equal(s.byId.Old.status, 'over');
  assert.equal(s.overload.length, 0);
});

test('fixes: the extra daily time that fits everything, and new dates for what does not fit', () => {
  const d = data([
    task({ title: 'Urgent', due: '2026-12-03', steps: steps(90, 90) }),
    task({ title: 'Later', due: '2026-12-04', steps: steps(90) }),
  ]);
  // Urgent needs 3 h by Thu (room 3 h); with Later that is 4.5 h by Fri (room 4.5 h): fits exactly.
  assert.equal(schedule(d, TODAY).overload.length, 0);
  const tight = data([...d.tasks, task({ title: 'Extra', due: '2026-12-04', steps: steps(60) })]);
  const s = schedule(tight, TODAY);
  assert.equal(s.overload[0].by, '2026-12-04');
  assert.deepEqual(suggestedMoves(s, tight, TODAY), [{ id: 'Extra', title: 'Extra', from: '2026-12-04', to: '2026-12-05' }]);
  assert.equal(extraThatFits(tight, 'life', TODAY), 20); // 5.5 h over 3 days: 110 a day, 20 more than now
  assert.equal(extraThatFits(d, 'life', TODAY), 0);
  assert.equal(extraThatFits(data([task({ title: 'Impossible', due: '2026-12-02', steps: steps(60, 60, 60, 60, 60, 60, 60, 60, 60, 60, 60, 60, 60, 60, 60, 60, 60) })]), 'life', TODAY), null);
});

test('steps done earlier take off the time needed; past timings do not change it', () => {
  const t = task({ title: 'A', due: '2026-12-31', steps: [{ id: 'd', text: 'x', est: 60, done: true }, ...steps(30)] });
  assert.equal(schedule(data([t]), TODAY).byId.A.left, 30);
  const slow = [1, 2, 3].map(() => ({ est: 10, actual: 20, date: '2026-11-01' }));
  assert.equal(schedule(data([t], {}, slow), TODAY).byId.A.left, 30, 'estimates are used as written');
});

test('fmtMin words minutes the way the screens show them', async () => {
  const { fmtMin } = await import('../www/js/ui/fit.js');
  assert.deepEqual([fmtMin(45), fmtMin(60), fmtMin(90), fmtMin(4506), fmtMin(125.4)], ['45 min', '1 h', '1 h 30', '75 h', '2 h 05']);
});

test('work first: on the same day, work steps come before personal ones; off, the earlier deadline leads', () => {
  const tasks = [
    task({ title: 'Personal soon', due: '2026-12-03', steps: steps(30) }),
    task({ title: 'Work later', kind: 'work', list: 'Work', due: '2026-12-20', steps: steps(30) }),
  ];
  assert.deepEqual(upNext(data(tasks, { workFirst: true }), TODAY).map(t => t.title), ['Work later', 'Personal soon']);
  assert.deepEqual(upNext(data(tasks, { workFirst: false }), TODAY).map(t => t.title), ['Personal soon', 'Work later']);
});

test('work first never jumps a personal step planned today ahead of work that has no time until tomorrow', () => {
  const tasks = [
    task({ title: 'Personal today', due: '2026-12-10', steps: steps(30) }),
    task({ title: 'Work tomorrow', kind: 'work', due: '2026-12-20', steps: steps(30) }),
  ];
  const log = [{ taskId: 'W done', est: 180, date: '2026-12-02' }];
  const d = data([...tasks, task({ title: 'W done', kind: 'work', done: true })], { workFirst: true }, log);
  assert.deepEqual(upNext(d, TODAY).map(t => t.title), ['Personal today', 'Work tomorrow']);
});

test('the default day: work fits into weekday blocks, closed blocks are gone, weekends are personal', () => {
  const t = (title, kind, mins, due) => task({ title, kind, list: kind === 'work' ? 'Work' : 'Personal', due, steps: steps(...mins) });
  const d = { tasks: [t('Report', 'work', [60, 60, 60, 60, 60, 60], '2026-12-10'), t('Read', 'life', [60, 60], '2026-12-10')], log: [], holidays: '', settings: {} };
  const morning = schedule(d, new Date(2026, 11, 4, 8)); // Fri 08:00: 5 h of work blocks ahead
  assert.deepEqual([morning.today.work.room, morning.today.life.room], [300, 60]);
  assert.deepEqual([morning.byId.Report.start, morning.byId.Report.finish], ['2026-12-04', '2026-12-07']); // weekend skipped
  assert.equal(morning.byId.Read.finish, '2026-12-05'); // Saturday's lunch block is personal
  const evening = schedule(d, new Date(2026, 11, 4, 14)); // breakfast block closed, lunch open
  assert.equal(evening.today.work.room, 180);
});

const AT_10 = new Date(2026, 11, 2, 10), AT_15 = new Date(2026, 11, 2, 15);
const workDueToday = () => task({ title: 'Work', kind: 'work', list: 'Work', due: '2026-12-02', steps: steps(60) });

test('a 0-minute task with a time jumps to the very front once that time comes, above work', () => {
  const d = data([workDueToday(), task({ title: 'Text Sam', due: '2026-12-02', time: '14:00', steps: steps(0) })]);
  assert.deepEqual(schedule(d, AT_10).order, ['Work', 'Text Sam']); // not yet: it waits its turn
  assert.deepEqual(schedule(d, AT_15).order, ['Text Sam', 'Work']); // 14:00 has passed: it goes first
});

test('a 0-minute task stays at the front after its time, on later days too', () => {
  const d = data([workDueToday(), task({ title: 'Text Sam', due: '2026-12-01', time: '09:00', steps: steps(0) })]);
  assert.equal(schedule(d, AT_10).order[0], 'Text Sam');
});

test('a 0-minute task with a date in the future does not jump, whatever the time of day', () => {
  const d = data([workDueToday(), task({ title: 'Later', due: '2026-12-05', time: '08:00', steps: steps(0) })]);
  assert.equal(schedule(d, AT_15).order[0], 'Work');
});

test('a 0-minute task with a time but no date counts from that time today', () => {
  const d = data([workDueToday(), task({ title: 'Call', time: '12:00', est: 0 })]);
  assert.equal(schedule(d, AT_10).order[0], 'Work');
  assert.equal(schedule(d, AT_15).order[0], 'Call');
});

test('0-minute tasks without a time do not clog the front: they take their normal place', () => {
  const d = data([workDueToday(), task({ title: 'Ping', due: '2026-12-20', est: 0 })]);
  const s = schedule(d, AT_15);
  assert.deepEqual(s.order, ['Work', 'Ping']);
  assert.equal(s.byId.Ping.left, 0);
});

test('a jumped 0-minute task is still first when today has no room left', () => {
  const d = data([task({ title: 'Big', due: '2026-12-09', steps: steps(60) }), task({ title: 'Quick', time: '09:00', steps: steps(0) })], { blocks: dayOf(0, 0) });
  const s = schedule(d, AT_10);
  assert.equal(s.order[0], 'Quick');
  assert.equal(s.byId.Quick.start, '2026-12-02');
});

test('an undated 0-minute Inbox task is planned, not left waiting in the Inbox', () => {
  const d = data([task({ title: 'Remind Ana', list: 'Inbox', est: 0 })]);
  assert.deepEqual(schedule(d, TODAY).order, ['Remind Ana']);
});

test('make it fit: moving the suggested deadlines one by one never brings a task back with a new date', async () => {
  const { setDeadline } = await import('../www/js/deadlines.js');
  // A is late; moving it onto B's day used to make A late again behind B (higher stakes), so A came back.
  let d = data([
    task({ title: 'A', due: '2026-12-03', steps: steps(90, 90, 90) }),
    task({ title: 'B', due: '2026-12-04', stakes: 3, steps: steps(90) }),
    task({ title: 'C', due: '2026-12-05', steps: steps(60) }),
  ]);
  const seen = [];
  for (let i = 0; i < 10; i++) {
    const moves = suggestedMoves(schedule(d, TODAY), d, TODAY);
    if (!moves.length) break;
    const m = moves[0];
    assert.ok(!seen.includes(m.id), `${m.id} was suggested again after it was moved`);
    seen.push(m.id);
    d = { ...d, tasks: d.tasks.map(t => (t.id === m.id ? setDeadline(t, m.to) : t)) };
  }
  assert.equal(schedule(d, TODAY).overload.length, 0, 'after taking every suggestion, everything fits');
});

test('make it fit: moving all the suggestions at once leaves nothing late', async () => {
  const { setDeadline } = await import('../www/js/deadlines.js');
  const d = data([
    task({ title: 'A', due: '2026-12-03', steps: steps(90, 90, 90) }),
    task({ title: 'B', due: '2026-12-04', stakes: 3, steps: steps(90) }),
    task({ title: 'C', due: '2026-12-05', steps: steps(60) }),
  ]);
  const to = new Map(suggestedMoves(schedule(d, TODAY), d, TODAY).map(m => [m.id, m.to]));
  const after = { ...d, tasks: d.tasks.map(t => (to.has(t.id) ? setDeadline(t, to.get(t.id)) : t)) };
  assert.equal(schedule(after, TODAY).overload.length, 0);
});
