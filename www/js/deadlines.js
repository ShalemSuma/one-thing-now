// Deadline prompting: which tasks still need a deadline, and the one-tap choices offered for them.
import { iso, addDays, startOfDay } from './dates.js';
import { openSteps, minsOf } from './plan.js';

const FRIDAY = 5, WEEK = 7, MONTH_END_MIN_DAYS = 8;

/** Open tasks with no deadline that have not been marked "no deadline on purpose" (Inbox tasks wait unplanned), optionally limited to ids. */
export function needsDeadline(tasks, ids = null) {
  const only = ids ? new Set(ids) : null;
  return tasks.filter(t => !t.done && !t.due && !t.noDeadline && t.list !== 'Inbox' && (!only || only.has(t.id)));
}

/** One-tap choices from today. Unique dates, soonest first. */
export function deadlineOptions(today = new Date()) {
  const now = startOfDay(today);
  const toFri = (FRIDAY - now.getDay() + WEEK) % WEEK;
  const endOfMonth = m => new Date(now.getFullYear(), now.getMonth() + m + 1, 0);
  const monthEnd = (endOfMonth(0) - now) / 864e5 >= MONTH_END_MIN_DAYS ? endOfMonth(0) : endOfMonth(1);
  const opts = [
    ['Today', now], ['Tomorrow', addDays(now, 1)],
    toFri >= 2 && ['This Friday', addDays(now, toFri)],
    ['Next Friday', addDays(now, toFri + WEEK)],
    ['In 2 weeks', addDays(now, 2 * WEEK)],
    ['End of month', monthEnd],
    ['In 3 months', new Date(now.getFullYear(), now.getMonth() + 3, now.getDate())],
  ].filter(Boolean).map(([label, d]) => ({ label, date: iso(d) }));
  const seen = new Set();
  return opts.filter(o => !seen.has(o.date) && seen.add(o.date)).sort((a, b) => a.date.localeCompare(b.date));
}

/** Rough size of what is left, to help choose a realistic date. */
export function workLeft(t) {
  const min = openSteps(t).reduce((n, s) => n + minsOf(s), 0);
  return min >= 90 ? `about ${Math.round(min / 60)} hours of work` : `about ${min} minutes of work`;
}

/** Give a task a deadline (or mark it as having none on purpose). Returns a new task. */
export function setDeadline(t, due) {
  if (!due) return { ...t, due: '', noDeadline: true };
  return { ...t, due, noDeadline: false, remind: t.remind && t.remind !== 'none' ? t.remind : t.time ? 'at' : 'morning' };
}
