// Shared-time planning. Each day has one budget for work and one for personal tasks (Settings),
// shared by all tasks. Steps are laid into days earliest deadline first, so the plan shows what to
// do today, when each task will finish, and where there is more to do than time before a deadline.
// Recomputed from today on every render, so undone steps roll over to the next day by themselves.
import { iso, addDays, parseD, startOfDay, holidaySet, counts } from './dates.js';
import { speedFactor, openSteps, isOpen } from './plan.js';
import { modeOf, roomToday } from './daymode.js';

export const KINDS = ['work', 'life'];
const MAX_DAYS = 730;            // stop planning two years out
const MIN_BUDGET = 15, MAX_BUDGET = 600, BUDGET_STEP = 5; // same limits as Settings
const EPS = 0.01;

const budgetOf = (settings, kind) => Math.max(MIN_BUDGET, Number(kind === 'work' ? settings.workMin : settings.lifeMin) || MIN_BUDGET);

const byDeadline = (a, b) => a.due.localeCompare(b.due) || b.stakes - a.stakes || (a.created || 0) - (b.created || 0);
const startedFirst = (a, b) => {
  const started = t => (t.steps || []).some(x => x.done);
  return started(b) - started(a) || b.stakes - a.stakes || (a.created || 0) - (b.created || 0);
};

/** Minutes already done today, per kind (counted at their estimate). */
function usedToday(data, today) {
  const kindOf = new Map(data.tasks.map(t => [t.id, t.kind === 'life' ? 'life' : 'work']));
  const used = { work: 0, life: 0 };
  for (const l of data.log || []) {
    if (l.date !== today || !kindOf.has(l.taskId)) continue;
    used[kindOf.get(l.taskId)] += l.actual || l.est || 0;
  }
  return used;
}

/** Lay one kind's tasks into days. Returns { [id]: { start, finish, minsToday } } and today's planned minutes. */
function fill(tasks, left, kind, budget, firstDayRoom, today0, hs) {
  const out = {};
  const queue = tasks.map(t => t.id);
  let i = 0, plannedToday = 0;
  for (let day = 0; day < MAX_DAYS && i < queue.length; day++) {
    const d = addDays(today0, day);
    if (!counts(d, kind, hs)) continue;
    let room = day === 0 ? firstDayRoom : budget;
    const date = iso(d);
    while (room > EPS && i < queue.length) {
      const id = queue[i];
      const rec = out[id] || (out[id] = { start: date, finish: '' });
      const take = Math.min(room, left[id]);
      left[id] -= take; room -= take;
      if (day === 0) plannedToday += take;
      if (left[id] <= EPS) { rec.finish = date; i++; }
    }
  }
  return { out, plannedToday };
}

/** Where cumulative work due by a date is more than the time available until then. First one per kind. */
function findOverload(dated, need, kind, budget, firstDayRoom, today0, hs) {
  const todayIso = iso(today0);
  let total = 0;
  for (let k = 0; k < dated.length; k++) {
    total += need[dated[k].id];
    const by = dated[k].due;
    if (by < todayIso || (k + 1 < dated.length && dated[k + 1].due === by)) continue;
    let room = 0;
    for (let d = new Date(today0), day = 0; iso(d) <= by; d = addDays(d, 1), day++) {
      if (counts(d, kind, hs)) room += day === 0 ? firstDayRoom : budget;
    }
    if (total > room + EPS) return { kind, by, need: Math.round(total), room: Math.round(room), ids: dated.slice(0, k + 1).map(t => t.id) };
  }
  return null;
}

/**
 * Plan every open task. Returns:
 *  order    task ids in the order to work on them (today's first)
 *  byId     { start, finish, left, status }; status: go | soon | late | over (overdue) | none (no deadline)
 *  overload [{ kind, by, need, room, ids }] where there is more to do than time
 *  today    { work: { planned, room }, life: { planned, room } } minutes
 */
export function schedule(data, now = new Date(), budgets = null) {
  const today0 = startOfDay(now), todayIso = iso(today0);
  const hs = holidaySet(data.holidays || '');
  const f = speedFactor(data.log).f;
  const used = usedToday(data, todayIso);
  const mode = modeOf(data, today0); // low-energy halves today, a pause day empties it
  const open = data.tasks.filter(isOpen);
  const need = Object.fromEntries(open.map(t => [t.id, openSteps(t).reduce((a, s) => a + (s.est || 15), 0) * f]));
  const byId = {}, overload = [], today = {};
  let seq = 0; // position in the plan, to break ties
  for (const kind of KINDS) {
    const budget = budgets && budgets[kind] ? budgets[kind] : budgetOf(data.settings || {}, kind);
    const firstDayRoom = counts(today0, kind, hs) ? Math.max(0, roomToday(budget, mode) - used[kind]) : 0;
    const mine = open.filter(t => (t.kind === 'life' ? 'life' : 'work') === kind);
    const dated = mine.filter(t => t.due).sort(byDeadline);
    const ordered = [...dated, ...mine.filter(t => !t.due).sort(startedFirst)];
    const left = { ...need };
    const { out, plannedToday } = fill(ordered, left, kind, budget, firstDayRoom, today0, hs);
    for (const t of ordered) {
      const r = out[t.id] || { start: '', finish: '' };
      const dayBefore = t.due ? iso(addDays(parseD(t.due), -1)) : '';
      const status = !t.due ? 'none' : t.due < todayIso ? 'over' : !r.finish || r.finish > t.due ? 'late' : r.finish >= dayBefore ? 'soon' : 'go';
      byId[t.id] = { ...r, left: Math.round(need[t.id]), status, kind, seq: seq++ };
    }
    const o = findOverload(dated, need, kind, budget, firstDayRoom, today0, hs);
    if (o) overload.push(o);
    today[kind] = { planned: Math.round(plannedToday), room: Math.round(firstDayRoom) };
  }
  const taskOf = new Map(open.map(t => [t.id, t]));
  // "Work first" (Settings): among steps planned for the same day, work comes before personal.
  const workFirst = !data.settings || data.settings.workFirst !== false;
  const kindRank = t => (workFirst && t.kind === 'life' ? 1 : 0);
  const order = open.map(t => t.id).sort((a, b) => {
    const x = byId[a], y = byId[b], ta = taskOf.get(a), tb = taskOf.get(b);
    return (x.start || '9999').localeCompare(y.start || '9999') || kindRank(ta) - kindRank(tb) || (ta.due || '9999').localeCompare(tb.due || '9999') || tb.stakes - ta.stakes || x.seq - y.seq;
  });
  return { order, byId, overload: overload.sort((a, b) => a.by.localeCompare(b.by)), today };
}

/** Open tasks in the order the plan would have you do them. */
export function upNext(data, now = new Date()) {
  const s = schedule(data, now);
  const byTask = new Map(data.tasks.map(t => [t.id, t]));
  return s.order.map(id => byTask.get(id));
}

/** New dates for the tasks that will not fit: the day the plan expects to finish them. */
export function suggestedMoves(s, data) {
  return data.tasks
    .filter(t => s.byId[t.id] && s.byId[t.id].status === 'late' && s.byId[t.id].finish)
    .map(t => ({ id: t.id, title: t.title, from: t.due, to: s.byId[t.id].finish }))
    .sort((a, b) => a.from.localeCompare(b.from));
}

/** The smallest daily budget (minutes, 5-minute steps) for this kind with nothing late; null if even 10 h a day is not enough. */
export function budgetThatFits(data, kind, now = new Date()) {
  const fits = b => !schedule(data, now, { [kind]: b }).overload.some(o => o.kind === kind);
  if (!fits(MAX_BUDGET)) return null;
  let lo = MIN_BUDGET, hi = MAX_BUDGET;
  while (hi - lo > BUDGET_STEP) {
    const mid = Math.round((lo + hi) / 2 / BUDGET_STEP) * BUDGET_STEP;
    if (fits(mid)) hi = mid; else lo = mid;
  }
  return fits(lo) ? lo : hi;
}
