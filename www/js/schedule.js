// Shared-time planning. Each day's time comes from your blocks (Settings → Your day), shared by all tasks.
// Steps are laid into days earliest deadline first, so the plan shows what to
// do today, when each task will finish, and where there is more to do than time before a deadline.
// Recomputed from today on every render, so undone steps roll over to the next day by themselves.
import { iso, addDays, parseD, startOfDay, holidaySet } from './dates.js';
import { openSteps, isOpen, isUnplanned, isQuick, minsOf } from './plan.js';
import { modeOf } from './daymode.js';
import { cleanBlocks, capacity, roomLeftToday } from './blocks.js';

const MAX_DAYS = 730;            // stop planning two years out
const DAYS_DETAILED = 7;         // per-day minutes are kept for the coming week (blocks, notifications)
const MAX_EXTRA = 600, EXTRA_STEP = 5; // "Make it fit" looks for up to 10 more hours a day
const EPS = 0.01;

const byDeadline = (a, b) => a.due.localeCompare(b.due) || b.stakes - a.stakes || (a.created || 0) - (b.created || 0);
/** Which comes first on Now: due today, then overdue, then later deadlines, then no deadline. */
const rankOf = (t, todayIso) => (!t.due ? 3 : t.due === todayIso ? 0 : t.due < todayIso ? 1 : 2);
const todayFirst = todayIso => (a, b) => rankOf(a, todayIso) - rankOf(b, todayIso) || byDeadline(a, b);
const startedFirst = (a, b) => {
  const started = t => (t.steps || []).some(x => x.done);
  return started(b) - started(a) || b.stakes - a.stakes || (a.created || 0) - (b.created || 0);
};

/** Lay the tasks into days. Returns { [id]: { start, finish, minsToday } } and today's planned minutes. */
function fill(tasks, left, dayCap, firstDayRoom, today0) {
  const out = {};
  const queue = tasks.map(t => t.id);
  let i = 0, plannedToday = 0;
  for (let day = 0; day < MAX_DAYS && i < queue.length; day++) {
    const d = addDays(today0, day);
    let room = day === 0 ? firstDayRoom : dayCap(d);
    if (room <= EPS) continue;
    const date = iso(d);
    while (room > EPS && i < queue.length) {
      const id = queue[i];
      const rec = out[id] || (out[id] = { start: date, finish: '', days: {} });
      const take = Math.min(room, left[id]);
      if (day < DAYS_DETAILED) rec.days = { ...rec.days, [date]: (rec.days[date] || 0) + take };
      left[id] -= take; room -= take;
      if (day === 0) plannedToday += take;
      if (left[id] <= EPS) { rec.finish = date; i++; }
    }
  }
  return { out, plannedToday };
}

/**
 * A quick (0-minute) task with a time jumps to the front once that time has come: its date at that time,
 * or today at that time when it has no date. Without a time it waits its normal turn, so quick tasks never clog the front.
 */
export function quickNow(t, now) {
  if (!isQuick(t) || !t.time) return false;
  return `${t.due || iso(now)}T${t.time}` <= `${iso(now)}T${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

/** A quick task that has jumped starts today even when today's blocks are full or closed; with nothing else to do it also finishes today. */
function quickToday(t, r, need, todayIso, now) {
  if (!quickNow(t, now)) return r;
  return { ...r, start: todayIso, finish: need <= EPS ? todayIso : r.finish };
}

/** Where cumulative work due by a date is more than the time available until then. The first one. */
function findOverload(dated, need, dayCap, firstDayRoom, today0) {
  const todayIso = iso(today0);
  let total = 0;
  for (let k = 0; k < dated.length; k++) {
    total += need[dated[k].id];
    const by = dated[k].due;
    if (by < todayIso || (k + 1 < dated.length && dated[k + 1].due === by)) continue;
    let room = 0;
    for (let d = new Date(today0), day = 0; iso(d) <= by; d = addDays(d, 1), day++) {
      room += day === 0 ? firstDayRoom : dayCap(d);
    }
    if (total > room + EPS) return { by, need: Math.round(total), room: Math.round(room), ids: dated.slice(0, k + 1).map(t => t.id) };
  }
  return null;
}

/**
 * Plan every open task. Returns:
 *  order    task ids in the order to work on them (due today first, then overdue, then by deadline)
 *  byId     { start, finish, left, status, days: { date: minutes } for the coming week }; status: go | soon | late | over (overdue) | none (no deadline)
 *  overload [{ by, need, room, ids }] where there is more to do than time (at most one: the first)
 *  today    { planned, room } minutes
 */
export function schedule(data, now = new Date(), more = 0) {
  const today0 = startOfDay(now), todayIso = iso(today0);
  const hs = holidaySet(data.holidays || '');
  const mode = modeOf(data, today0); // low-energy halves today's blocks, a pause day empties them
  const blocks = cleanBlocks(data.settings && data.settings.blocks);
  const open = data.tasks.filter(t => isOpen(t) && !isUnplanned(t) && !t.wait); // waiting on someone: off the plan until they get back
  const need = Object.fromEntries(open.map(t => [t.id, openSteps(t).reduce((a, s) => a + minsOf(s), 0)]));
  const byId = {};
  const dayCap = d => { const c = capacity(blocks, d, hs); return c ? c + more : 0; };
  const roomNow = roomLeftToday(blocks, now, hs, data.log, mode, data.pauses);
  const firstDayRoom = roomNow ? roomNow + more : 0;
  const dated = open.filter(t => t.due).sort(byDeadline); // by date, for finding where time runs short
  const ordered = [...[...dated].sort(todayFirst(todayIso)), ...open.filter(t => !t.due).sort(startedFirst)];
  const { out, plannedToday } = fill(ordered, { ...need }, dayCap, firstDayRoom, today0);
  ordered.forEach((t, seq) => {
    const r = quickToday(t, out[t.id] || { start: '', finish: '', days: {} }, need[t.id], todayIso, now);
    const dayBefore = t.due ? iso(addDays(parseD(t.due), -1)) : '';
    const status = !t.due ? 'none' : t.due < todayIso ? 'over' : !r.finish || r.finish > t.due ? 'late' : r.finish >= dayBefore ? 'soon' : 'go';
    byId[t.id] = { ...r, left: Math.round(need[t.id]), status, seq };
  });
  const o = findOverload(dated, need, dayCap, firstDayRoom, today0);
  const today = { planned: Math.round(plannedToday), room: Math.round(firstDayRoom) };
  const taskOf = new Map(open.map(t => [t.id, t]));
  const quickRank = t => (quickNow(t, now) ? 1 : 0); // a quick task whose time has come goes first
  const order = open.map(t => t.id).sort((a, b) => {
    const x = byId[a], y = byId[b], ta = taskOf.get(a), tb = taskOf.get(b);
    return quickRank(tb) - quickRank(ta) || (x.start || '9999').localeCompare(y.start || '9999') || rankOf(ta, todayIso) - rankOf(tb, todayIso) || (ta.due || '9999').localeCompare(tb.due || '9999') || tb.stakes - ta.stakes || x.seq - y.seq;
  });
  return { order, byId, overload: o ? [o] : [], today };
}

/** Open tasks in the order the plan would have you do them. */
export function upNext(data, now = new Date()) {
  const s = schedule(data, now);
  const byTask = new Map(data.tasks.map(t => [t.id, t]));
  return s.order.map(id => byTask.get(id));
}

const MOVE_ROUNDS = 12;
const isLate = (s, id) => s.byId[id] && s.byId[id].status === 'late' && s.byId[id].finish;

/** The date that works for this one task with everything else left as it is. */
function dateThatHolds(data, t, first, now) {
  let to = first;
  for (let i = 0; i < MOVE_ROUNDS; i++) {
    const p = schedule({ ...data, tasks: data.tasks.map(x => (x.id === t.id ? { ...x, due: to } : x)) }, now);
    if (!isLate(p, t.id)) return to;
    to = p.byId[t.id].finish;
  }
  return to;
}

/**
 * New dates for the tasks that will not fit. Each one is the date that works for that task with nothing else
 * moved: the day it would finish, pushed on until it really fits. (A moved deadline can land on another
 * task's day and lose its time to it; the plain finish date then sent the task back here with yet another
 * date.) Moving a deadline later only lowers that task's own priority, so taking these in any order, or all
 * at once, never makes a moved task late again.
 */
export function suggestedMoves(s, data, now = new Date()) {
  return data.tasks
    .filter(t => isLate(s, t.id))
    .map(t => ({ id: t.id, title: t.title, from: t.due, to: dateThatHolds(data, t, s.byId[t.id].finish, now) }))
    .sort((a, b) => a.from.localeCompare(b.from));
}

/** The fewest extra minutes a day (5-minute steps) needed for nothing to be late; null if 10 more hours are not enough. */
export function extraThatFits(data, now = new Date()) {
  const fits = m => !schedule(data, now, m).overload.length;
  if (fits(0)) return 0;
  if (!fits(MAX_EXTRA)) return null;
  let lo = 0, hi = MAX_EXTRA;
  while (hi - lo > EXTRA_STEP) {
    const mid = Math.round((lo + hi) / 2 / EXTRA_STEP) * EXTRA_STEP;
    if (fits(mid)) hi = mid; else lo = mid;
  }
  return hi;
}
