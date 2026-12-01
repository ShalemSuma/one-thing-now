// Repeat rules: none | daily | weekdays | weekly | monthly | yearly
import { parseD, iso, addDays, isBusinessDay, holidaySet } from './dates.js';

export const REPEATS = { none: 'Does not repeat', daily: 'Every day', weekdays: 'Every business day', weekly: 'Every week', monthly: 'Every month', yearly: 'Every year' };

function addMonthsClamped(d, n, day) {
  const x = new Date(d.getFullYear(), d.getMonth() + n, 1);
  const last = new Date(x.getFullYear(), x.getMonth() + 1, 0).getDate();
  x.setDate(Math.min(day, last));
  return x;
}

/** Next due date after `due` for `rule`. Weekdays skip weekends and Sri Lanka holidays. */
export function nextDue(due, rule, holidays = '') {
  const d = parseD(due);
  switch (rule) {
    case 'daily': return iso(addDays(d, 1));
    case 'weekly': return iso(addDays(d, 7));
    case 'monthly': return iso(addMonthsClamped(d, 1, d.getDate()));
    case 'yearly': return iso(addMonthsClamped(d, 12, d.getDate()));
    case 'weekdays': {
      const hs = holidaySet(holidays);
      let x = addDays(d, 1);
      while (!isBusinessDay(x, hs)) x = addDays(x, 1);
      return iso(x);
    }
    default: return null;
  }
}

/** A completed repeating task becomes its next occurrence with steps reset. */
export function advance(task, holidays) {
  const next = nextDue(task.due, task.repeat, holidays);
  if (!next) return null;
  return { ...task, due: next, done: false, steps: (task.steps || []).map(s => ({ ...s, done: false, actual: null })) };
}
