// Totals over longer spans, for the Totals screen (reached from Review): tasks finished, steps, time, and how many
// times each habit was done, this week, month, year and all time. Counts only, never streaks.
// The logs keep a limited number of entries. Older ones are folded into month totals before they are trimmed, so
// the yearly and all-time counts survive.
import { iso, addDays, parseD, isIsoDate } from './dates.js';
import { habitDay, cleanHabits } from './habits.js';

export const MAX_LOG = 2000, MAX_HABIT_LOG = 5000;
const MONTH_RE = /^\d{4}-\d{2}$/;
const MAX_MONTHS = 1200, MAX_HABIT_KEYS = 100, ID_MAX = 40;
const SPANS = ['week', 'month', 'year', 'all'];

const nonneg = v => { const n = Math.round(Number(v)); return Number.isFinite(n) && n > 0 ? n : 0; };
const minsOf = l => Number(l.actual) || Number(l.est) || 0;
const obj = v => (v && typeof v === 'object' ? v : {});

/** Saved month totals, checked. */
export function cleanTotals(raw) {
  const r = obj(raw);
  const habits = h => Object.fromEntries(Object.entries(obj(h)).filter(([id]) => id.length <= ID_MAX)
    .slice(0, MAX_HABIT_KEYS).map(([id, n]) => [id, nonneg(n)]).filter(([, n]) => n));
  const months = Object.fromEntries(Object.entries(obj(r.months)).filter(([k, v]) => MONTH_RE.test(k) && v && typeof v === 'object')
    .slice(0, MAX_MONTHS).map(([k, v]) => [k, { steps: nonneg(v.steps), mins: nonneg(v.mins), ends: nonneg(v.ends), habits: habits(v.habits) }]));
  return { upTo: nonneg(r.upTo), since: isIsoDate(r.since) ? r.since : '', months };
}

/** When each finished (not let go) task was finished: task id → time. */
const doneTimes = tasks => new Map((tasks || []).filter(t => t && t.done && !t.dropped && t.doneAt).map(t => [t.id, t.doneAt]));
/** Whether a log entry finished its task (older entries have no mark: matched by the task's finish time). */
const endsTask = (l, done) => l.end === true || (l.taskId && done.get(l.taskId) === l.at);

const blankMonth = () => ({ steps: 0, mins: 0, ends: 0, habits: {} });
const earliest = (...ds) => ds.filter(Boolean).sort()[0] || '';

/** Move log entries past the limits into month totals. Returns the same object when there is nothing to move. */
export function foldOld(data, maxLog = MAX_LOG, maxHabit = MAX_HABIT_LOG) {
  const log = data.log || [], hlog = data.habitLog || [];
  const oldLog = log.slice(0, Math.max(0, log.length - maxLog)), oldH = hlog.slice(0, Math.max(0, hlog.length - maxHabit));
  if (!oldLog.length && !oldH.length) return data;
  const totals = cleanTotals(data.totals), done = doneTimes(data.tasks);
  const withLog = oldLog.reduce((months, l) => {
    const k = String(l.date).slice(0, 7), m = months[k] || blankMonth();
    return MONTH_RE.test(k) ? { ...months, [k]: { ...m, steps: m.steps + 1, mins: m.mins + minsOf(l), ends: m.ends + (endsTask(l, done) ? 1 : 0) } } : months;
  }, totals.months);
  const months = oldH.filter(l => l.done).reduce((ms, l) => {
    const k = String(l.date).slice(0, 7), m = ms[k] || blankMonth();
    return MONTH_RE.test(k) ? { ...ms, [k]: { ...m, habits: { ...m.habits, [l.habitId]: (m.habits[l.habitId] || 0) + 1 } } } : ms;
  }, withLog);
  const upTo = Math.max(totals.upTo, ...oldLog.map(l => Number(l.at) || 0));
  const since = earliest(totals.since, ...[...oldLog, ...oldH].map(l => l.date).filter(isIsoDate));
  return { ...data, log: log.slice(oldLog.length), habitLog: hlog.slice(oldH.length), totals: { upTo, since, months } };
}

/** The week (Monday to Sunday), month and year holding a date. */
function spansOf(date) {
  const d = parseD(date), mon = addDays(d, -((d.getDay() + 6) % 7));
  return { from: iso(mon), to: iso(addDays(mon, 6)), month: date.slice(0, 7), year: date.slice(0, 4) };
}
const hitsOn = (date, s) => ({ week: date >= s.from && date <= s.to, month: date.startsWith(s.month), year: date.startsWith(s.year), all: true });
const hitsIn = (month, s) => ({ week: false, month: month === s.month, year: month.startsWith(s.year), all: true });
const zero = keys => Object.fromEntries(SPANS.map(p => [p, Object.fromEntries(keys.map(k => [k, 0]))]));
/** Add amounts to every span a hit falls in. */
const addTo = (acc, hits, amounts) => Object.fromEntries(SPANS.map(p => [p, hits[p]
  ? Object.fromEntries(Object.entries(acc[p]).map(([k, v]) => [k, v + (amounts[k] || 0)])) : acc[p]]));

/** Tasks finished, steps done and minutes, for this week, month, year and all time; and the first day on record. */
export function workTotals(data, now = new Date()) {
  const s = spansOf(iso(now)), totals = cleanTotals(data.totals), done = doneTimes(data.tasks);
  const log = (data.log || []).filter(l => isIsoDate(l.date));
  const fromMonths = Object.entries(totals.months).reduce((acc, [k, m]) => addTo(acc, hitsIn(k, s), { tasks: m.ends, steps: m.steps, mins: m.mins }), zero(['tasks', 'steps', 'mins']));
  const fromLog = log.reduce((acc, l) => addTo(acc, hitsOn(l.date, s), { tasks: endsTask(l, done) ? 1 : 0, steps: 1, mins: minsOf(l) }), fromMonths);
  // A task finished without a log entry (by an edit from Claude Code) still counts, once.
  const logged = new Set(log.map(l => `${l.taskId}:${l.at}`));
  const unlogged = [...done].filter(([id, t]) => t > totals.upTo && !logged.has(`${id}:${t}`)).map(([, t]) => iso(new Date(t)));
  const all = unlogged.reduce((acc, date) => addTo(acc, hitsOn(date, s), { tasks: 1 }), fromLog);
  return { ...all, since: earliest(totals.since, ...log.map(l => l.date), ...unlogged) };
}

/** Each habit's Dones (skips do not count) for this week, month, year and all time, by habit day. */
export function habitTotals(data, now = new Date()) {
  const s = spansOf(habitDay(now)), months = cleanTotals(data.totals).months;
  const hlog = (data.habitLog || []).filter(l => l.done && isIsoDate(l.date));
  return cleanHabits(data.habits).map(h => {
    const start = Object.entries(months).reduce((acc, [k, m]) => addTo(acc, hitsIn(k, s), { n: m.habits[h.id] || 0 }), zero(['n']));
    const c = hlog.filter(l => l.habitId === h.id).reduce((acc, l) => addTo(acc, hitsOn(l.date, s), { n: 1 }), start);
    return { id: h.id, name: h.name, type: h.type, ...Object.fromEntries(SPANS.map(p => [p, c[p].n])) };
  });
}
