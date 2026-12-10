import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanHabits, habitDay, dueNow, breakFor, logHabit, unlog, doneOn, weekOf, habitNotifications, breakNotification, offerBreak, setHalf, halfOn, effective, slotsOf, levelOf, setLevel, nextLevel, levelsFor, HABIT_TYPES, SUGGESTED } from '../www/js/habits.js';
import { normalize } from '../www/js/store.js';

const at = (d, h, m = 0) => new Date(2026, 11, d, h, m); // Dec 2026; the 2nd is a Wednesday
const H = cleanHabits([
  { id: 'vit', name: 'Vitamins', type: 'time', time: '08:30', min: 0 },
  { id: 'cre', name: 'Creatine', type: 'time', time: '21:00', min: 0 },
  { id: 'str', name: 'Stretch', type: 'time', time: '23:00', min: 30, days: [1, 2, 3, 4, 5] },
  { id: 'set', name: 'Do a set', type: 'break', min: 2, after: 15, perDay: 2 },
]);
const data = (log = [], days = {}) => ({ habits: H, habitLog: log, days });

test('cleanHabits keeps valid habits and fixes the rest', () => {
  const c = cleanHabits([{ name: '  Read ', type: 'time', time: '7:00', min: -3, days: [9, 1, 1] }, { type: 'break' }, null, 'x']);
  assert.equal(c.length, 2);
  assert.deepEqual([c[0].name, c[0].time, c[0].min, c[0].days], ['Read', '09:00', 0, [1]]);
  assert.deepEqual([c[1].name, c[1].after, c[1].perDay, c[1].days], ['Habit', 15, 3, [0, 1, 2, 3, 4, 5, 6]]);
  assert.ok(c[0].id && c[1].id && c[0].id !== c[1].id);
  assert.deepEqual(cleanHabits(undefined), []);
  assert.ok(SUGGESTED.length >= 4);
});

test('a habit day runs from 3:00 to 3:00, so the 23:00 stretch is still today at 1 am', () => {
  assert.equal(habitDay(at(2, 1)), '2026-12-01');
  assert.equal(habitDay(at(2, 3)), '2026-12-02');
});

test('time habits are due from their time until the day turns, until done or skipped', () => {
  assert.deepEqual(dueNow(data(), at(2, 8)).map(h => h.id), []);
  assert.deepEqual(dueNow(data(), at(2, 9)).map(h => h.id), ['vit']);
  assert.deepEqual(dueNow(data(), at(2, 23, 30)).map(h => h.id), ['vit', 'cre', 'str']);
  assert.deepEqual(dueNow(data(), at(3, 1)).map(h => h.id), ['vit', 'cre', 'str']); // still Wednesday's
  const d = logHabit(logHabit(data(), 'vit', true, at(2, 9)), 'cre', false, at(2, 21));
  assert.deepEqual(dueNow(d, at(2, 23, 30)).map(h => h.id), ['str']);
  assert.deepEqual(dueNow(data(), at(5, 23, 30)).map(h => h.id), ['vit', 'cre']); // Saturday: no stretch
});

test('between-task habits follow steps long enough, up to their daily limit, never on a pause day', () => {
  assert.equal(breakFor(data(), 10, at(2, 10)), null);
  assert.equal(breakFor(data(), 15, at(2, 10)).id, 'set');
  const twice = [1, 2].reduce(d => logHabit(d, 'set', true, at(2, 11)), data());
  assert.equal(breakFor(twice, 30, at(2, 12)), null);
  assert.equal(breakFor(logHabit(data(), 'set', false, at(2, 11)), 30, at(2, 12)).id, 'set'); // a skip does not use one up
  assert.equal(breakFor(data([], { '2026-12-02': { mode: 'pause' } }), 30, at(2, 12)), null);
});

test('log, undo, and the week as done counts', () => {
  const d = logHabit(logHabit(data(), 'vit', true, at(1, 9)), 'vit', true, at(2, 9));
  assert.equal(doneOn(d, 'vit', '2026-12-02'), 1);
  assert.equal(unlog(d, 'vit', '2026-12-02').habitLog.length, 1);
  assert.equal(data().habitLog.length, 0);
  assert.deepEqual(weekOf(d, 'vit', at(2, 12)), [0, 1, 1, 0, 0, 0, 0]); // Mon..Sun
});

test('notifications for time habits on their days, with a Done action', () => {
  const list = habitNotifications(data(), at(2, 22));
  const wed = list.filter(n => n.schedule.at.getDate() === 2);
  assert.deepEqual(wed.map(n => n.title), ['Stretch']); // 8:30 and 21:00 have passed
  assert.equal(wed[0].actionTypeId, 'HABIT');
  assert.deepEqual(wed[0].extra, { habitId: 'str', date: '2026-12-02' });
  assert.equal(wed[0].body, '30 min');
  assert.ok(!list.some(n => n.title === 'Stretch' && n.schedule.at.getDay() === 6));
  assert.equal(list.find(n => n.title === 'Vitamins').body, 'Tap Done when it is done');
  const done = logHabit(data(), 'str', true, at(2, 21));
  assert.ok(!habitNotifications(done, at(2, 22)).some(n => n.schedule.at.getDate() === 2));
});

const W = cleanHabits([{ id: 'wat', name: 'Water', type: 'every', time: '09:00', until: '21:00', every: 90, days: [1, 2, 3, 4, 5] }]);
const water = (log = []) => ({ habits: W, habitLog: log, days: {} });

test('interval habits: cleaned with sane limits; slots from the start time to the end time', () => {
  const [w] = W;
  assert.deepEqual([w.type, w.time, w.until, w.every], ['every', '09:00', '21:00', 90]);
  const c = cleanHabits([{ type: 'every', every: 2, until: 'x' }])[0];
  assert.deepEqual([c.every, c.until], [15, '21:00']);
  assert.deepEqual(slotsOf(w).map(m => `${Math.floor(m / 60)}:${m % 60}`), ['9:0', '10:30', '12:0', '13:30', '15:0', '16:30', '18:0', '19:30', '21:0']);
  assert.ok(HABIT_TYPES.includes('every'));
});

test('interval habits come back each interval until answered, without piling up', () => {
  assert.deepEqual(dueNow(water(), at(2, 8, 59)), []);
  assert.deepEqual(dueNow(water(), at(2, 9)).map(h => h.id), ['wat']);
  assert.deepEqual(dueNow(water(), at(2, 12, 40)).map(h => h.id), ['wat'], 'missed slots show once, not three times');
  const d = logHabit(water(), 'wat', true, at(2, 9, 10));
  assert.deepEqual(dueNow(d, at(2, 10)), [], 'done for this slot');
  assert.deepEqual(dueNow(d, at(2, 10, 30)).map(h => h.id), ['wat'], 'the next slot');
  const skipped = logHabit(d, 'wat', false, at(2, 10, 31));
  assert.deepEqual(dueNow(skipped, at(2, 11)), []);
  assert.deepEqual(dueNow(water(), at(2, 23)), [], 'gone once the window and one interval are over');
  assert.deepEqual(dueNow(water(), at(5, 12)), [], 'not on Saturday');
});

test('interval habits remind at the next slot, today and tomorrow', () => {
  const list = habitNotifications(logHabit(water(), 'wat', true, at(2, 19, 35)), at(2, 20));
  assert.deepEqual(list.filter(n => n.schedule.at.getDate() === 2).map(n => n.schedule.at.getHours()), [21]);
  assert.deepEqual(list.filter(n => n.schedule.at.getDate() === 3).map(n => n.schedule.at.getHours()), [9], 'the first; the rest follow as each is answered');
  assert.ok(!list.some(n => n.schedule.at.getDate() > 3));
  assert.equal(new Set(list.map(n => n.id)).size, list.length);
  assert.equal(list[0].extra.habitId, 'wat');
});

test('a between-tasks habit can be offered as a notification right away, with the Done button', () => {
  const now = at(2, 15);
  const n = breakNotification(data(), H[3], now);
  assert.deepEqual([n.title, n.body, n.actionTypeId, n.extra], ['Do a set', 'Between tasks · 2 min', 'HABIT', { habitId: 'set', date: '2026-12-02' }]);
  assert.ok(n.schedule.at > now);
  assert.equal(typeof n.id, 'number');
});

test('an offered break joins the habits due at the top, until done or skipped, and only on its day', () => {
  const offered = offerBreak(data(), 'set', at(2, 15));
  assert.deepEqual(dueNow(offered, at(2, 15, 5)).map(h => h.id), ['vit', 'set']);
  assert.deepEqual(dueNow(logHabit(offered, 'set', true, at(2, 15, 10)), at(2, 15, 20)).map(h => h.id), ['vit']);
  assert.deepEqual(dueNow(logHabit(offered, 'set', false, at(2, 15, 10)), at(2, 15, 20)).map(h => h.id), ['vit']);
  assert.deepEqual(dueNow(offered, at(3, 9)).map(h => h.id), ['vit'], 'gone the next day');
  assert.deepEqual(dueNow(data(), at(2, 15, 5)).map(h => h.id), ['vit'], 'nothing offered, nothing due');
  const again = offerBreak(logHabit(offered, 'set', true, at(2, 15, 10)), 'set', at(2, 16));
  assert.deepEqual(dueNow(again, at(2, 16, 1)).map(h => h.id), ['vit', 'set'], 'a later step offers it again');
  const kept = normalize({ ...offered, habitOffers: { ...offered.habitOffers, bad: 'x' } });
  assert.deepEqual(kept.habitOffers, offered.habitOffers, 'saved, junk dropped');
  assert.equal((offerBreak(data(), 'nope', at(2, 15)).habitOffers || {}).nope, undefined, 'only real habits');
});

test('half intensity, for today only: regular habits come half as often, between-task ones need twice the step, half as many', () => {
  const d = setHalf(water(), 'every', true, at(2, 10));
  assert.deepEqual(halfOn(d, at(2, 23)), ['every']);
  assert.deepEqual(halfOn(d, at(3, 10)), [], 'tomorrow is back to full');
  assert.equal(slotsOf(effective(W[0], ['every'])).length, 5, '9:00 to 21:00 every 3 h');
  const nine = logHabit(d, 'wat', true, at(2, 9, 5));
  assert.deepEqual(dueNow(nine, at(2, 10, 31)), [], 'no 10:30 slot today');
  assert.deepEqual(dueNow(nine, at(2, 12, 1)).map(h => h.id), ['wat'], '12:00 is still one');
  assert.equal(habitNotifications(logHabit(d, 'wat', true, at(2, 9, 5)), at(2, 9, 5)).find(n => n.schedule.at.getDate() === 2).schedule.at.getHours(), 12, 'half: the next is 12:00, not 10:30');
  assert.equal(slotsOf(effective(W[0], halfOn(d, at(3, 10)))).length, 9, 'tomorrow full again');
  const b = effective(H[3], ['break']);
  assert.deepEqual([b.after, b.perDay], [30, 1]);
  const hb = setHalf(data(), 'break', true, at(2, 10));
  assert.equal(breakFor(hb, 20, at(2, 11)), null, 'a 20-minute step is no longer enough');
  assert.equal(breakFor(hb, 30, at(2, 11)).id, 'set');
  assert.deepEqual(halfOn(setHalf(d, 'every', false, at(2, 11)), at(2, 12)), []);
  assert.deepEqual(halfOn(setHalf(water(), 'time', true, at(2, 10)), at(2, 11)), [], 'set-time habits cannot be halved');
});

test('paused: nothing is due, no break is offered, and no reminder comes while away', async () => {
  const { startPause } = await import('../www/js/pause.js');
  const { wanted } = await import('../www/js/notify.js');
  const d = startPause(logHabit(water(), 'wat', true, at(2, 9, 5)), 60, at(2, 10, 20)); // out 10:20-11:20; the 10:30 slot falls inside
  assert.deepEqual(dueNow(d, at(2, 10, 40)), []);
  assert.equal(breakFor(startPause(data(), 60, at(2, 10)), 30, at(2, 10, 5)), null);
  const rings = wanted({ ...d, tasks: [], holidays: '', settings: {} }, at(2, 10, 21)).filter(n => n.extra && n.extra.habitId === 'wat' && n.schedule.at.getDate() === 2)
    .map(n => `${n.schedule.at.getHours()}:${n.schedule.at.getMinutes()}`);
  assert.deepEqual(rings, ['11:20'], 'the 10:30 one waits for 11:20 (the next is set once it is answered)');
});

test('back from a pause, everything that fell while away is waiting; nothing is pushed later', async () => {
  const { startPause, endPause } = await import('../www/js/pause.js');
  const back = endPause(startPause(logHabit(water(), 'wat', true, at(2, 9, 5)), 60, at(2, 10, 20)), at(2, 10, 50)); // out 30 min
  assert.deepEqual(dueNow(back, at(2, 10, 50)).map(h => h.id), ['wat'], 'the 10:30 slot is due the moment you are back');
  assert.deepEqual(dueNow(logHabit(back, 'wat', true, at(2, 10, 51)), at(2, 11, 30)), [], 'answered: the next is the usual 12:00');
  const vit = endPause(startPause(data(), 60, at(2, 8)), at(2, 9)); // vitamins at 8:30 fell inside
  assert.deepEqual(dueNow(vit, at(2, 9)).map(h => h.id), ['vit'], 'set-time habits keep their time too');
});

test('set-time habits that fall while away all ring when the pause ends, not hours later', async () => {
  const { startPause } = await import('../www/js/pause.js');
  const { wanted } = await import('../www/js/notify.js');
  const d = { ...data(), tasks: [], holidays: '', settings: {} };
  const away = startPause(d, 5 * 60, at(2, 17)); // out 17:00-22:00: creatine at 21:00 falls inside
  const n = wanted(away, at(2, 17, 5)).filter(x => x.title === 'Creatine');
  assert.equal(n[0].schedule.at.getTime(), at(2, 22).getTime());
  assert.equal(wanted(away, at(2, 17, 5)).find(x => x.title === 'Stretch').schedule.at.getTime(), at(2, 23).getTime(), 'one after the pause keeps its time');
});

test('between-task habits add up short steps: several small ones in a row count once they reach the minutes', () => {
  const step = (d, mins, h, m) => ({ ...d, log: [...(d.log || []), { taskId: 't', text: 's', est: mins, actual: mins, date: '2026-12-02', at: at(2, h, m).getTime() }] });
  const two = step(step(data(), 5, 10, 0), 5, 10, 6); // 10 min done so far
  assert.equal(breakFor(two, 5, at(2, 10, 12)).id, 'set', '5 + 5 + this 5 = 15');
  assert.equal(breakFor(two, 4, at(2, 10, 12)), null, '14 is not yet 15');
  const offered = offerBreak(step(two, 5, 10, 12), 'set', at(2, 10, 12));
  const answered = logHabit(offered, 'set', true, at(2, 10, 15));
  assert.equal(breakFor(answered, 10, at(2, 10, 30)), null, 'counting starts again after a break');
  assert.equal(breakFor(step(answered, 5, 10, 20), 10, at(2, 10, 30)).id, 'set');
  const yesterday = { ...data(), log: [{ taskId: 't', text: 's', est: 10, actual: 10, date: '2026-12-01', at: at(1, 22).getTime() }] };
  assert.equal(breakFor(yesterday, 5, at(2, 10)), null, 'only today counts');
});

test('each habit can be set to full, half or off, for today only', () => {
  const d = setLevel(data(), 'str', 'half', at(2, 10));
  assert.equal(levelOf(d, H[2], at(2, 23)), 'half');
  assert.equal(levelOf(d, H[2], at(3, 10)), 'full', 'tomorrow is back to full');
  const off = setLevel(data(), 'vit', 'off', at(2, 7));
  assert.deepEqual(dueNow(off, at(2, 9)).map(h => h.id), [], 'an off habit is not due');
  assert.ok(!habitNotifications(off, at(2, 7)).some(n => n.extra.habitId === 'vit' && n.extra.date === '2026-12-02'), 'and does not ring today');
  assert.ok(habitNotifications(off, at(2, 7)).some(n => n.extra.habitId === 'vit' && n.extra.date === '2026-12-03'), 'but does tomorrow');
  assert.equal(breakFor(setLevel(data(), 'set', 'off', at(2, 10)), 60, at(2, 11)), null, 'an off break habit is never offered');
  const halfStretch = dueNow(setLevel(data(), 'str', 'half', at(2, 10)), at(2, 23, 5)).find(h => h.id === 'str');
  assert.equal(halfStretch.min, 15, 'a set-time habit at half takes half the time');
  assert.equal(levelOf(setLevel(d, 'str', 'full', at(2, 11)), H[2], at(2, 12)), 'full');
  assert.equal(setLevel(data(), 'nope', 'off', at(2, 10)).days['2026-12-02'], undefined, 'only real habits');
});

test('the old per-section half still counts as half for each habit in it', () => {
  const d = setHalf(water(), 'every', true, at(2, 10));
  assert.equal(levelOf(d, W[0], at(2, 11)), 'half');
  assert.equal(levelOf(setLevel(d, 'wat', 'off', at(2, 11)), W[0], at(2, 11)), 'off', 'a habit\'s own setting wins');
});

test('tapping cycles full → half → off; a habit with nothing to halve goes full → off', () => {
  assert.deepEqual(levelsFor(H[0]), ['full', 'off'], 'vitamins: no time, once a day');
  assert.deepEqual(levelsFor(H[2]), ['full', 'half', 'off']);
  assert.equal(nextLevel(H[2], 'full'), 'half');
  assert.equal(nextLevel(H[2], 'off'), 'full');
  assert.equal(nextLevel(H[0], 'full'), 'off');
});
