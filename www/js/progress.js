// Progress over weeks from the done-log: steps and minutes per day and per week. No streaks: an empty day is just empty.
import { iso, addDays, startOfDay } from './dates.js';

const DAYS = 7;
const mondayOf = d => { const s = startOfDay(d); return addDays(s, -((s.getDay() + 6) % DAYS)); };
const minsOf = l => l.actual || l.est || 0;

function totals(log, from, to) {
  const hits = log.filter(l => l.date >= from && l.date <= to);
  return { steps: hits.length, mins: hits.reduce((a, l) => a + minsOf(l), 0) };
}

/** Monday to Sunday of the current week. */
export function weekDays(log, now = new Date()) {
  const mon = mondayOf(now), today = iso(startOfDay(now));
  return Array.from({ length: DAYS }, (_, i) => {
    const date = iso(addDays(mon, i));
    return { date, ...totals(log || [], date, date), today: date === today, future: date > today };
  });
}

/** This week and the ones before it, newest first. */
export function recentWeeks(log, now = new Date(), n = 4) {
  const mon = mondayOf(now);
  return Array.from({ length: n }, (_, i) => {
    const start = addDays(mon, -DAYS * i);
    return { start: iso(start), ...totals(log || [], iso(start), iso(addDays(start, DAYS - 1))) };
  });
}
