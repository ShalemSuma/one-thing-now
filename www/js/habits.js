// Habits: small things that come back, never pile up and never keep a streak.
//  time:  at a set time on chosen days (vitamins 8:30, stretch 23:00 for 30 min). Due from that time until the day turns.
//  break: between tasks, offered after finishing a step of at least `after` minutes, up to `perDay` times a day.
// A habit day runs from 3:00 to 3:00, so a late-night habit still belongs to the evening it was meant for.
import { iso, addDays, parseD, startOfDay } from './dates.js';
import { modeOf } from './daymode.js';

export const HABIT_TYPES = ['time', 'break'];
export const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6]; // Sunday first, as Date.getDay()
const DAY_TURN = 3 * 60, DAY = 24 * 60, MAX_HABITS = 30, MAX_MIN = 180, NOTIFY_DAYS = 7;
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

export const SUGGESTED = [
  { name: 'Vitamins', type: 'time', time: '08:30', min: 0 },
  { name: 'Creatine', type: 'time', time: '21:00', min: 0 },
  { name: 'Stretch', type: 'time', time: '23:00', min: 30 },
  { name: 'Do a set', type: 'break', min: 2, after: 15, perDay: 3 },
];

let seq = 0;
const newId = () => `h${Date.now().toString(36)}${(seq++).toString(36)}`;
const clamp = (v, lo, hi, def) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : def; };
const toMin = hhmm => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };
const sinceTurn = min => (min - DAY_TURN + DAY) % DAY;

export function cleanHabit(h) {
  if (!h || typeof h !== 'object') return null;
  const type = HABIT_TYPES.includes(h.type) ? h.type : 'time';
  const days = [...new Set((Array.isArray(h.days) ? h.days : ALL_DAYS).map(Number).filter(d => ALL_DAYS.includes(d)))].sort();
  return {
    id: typeof h.id === 'string' && h.id ? h.id.slice(0, 30) : newId(),
    name: String(h.name ?? '').trim().slice(0, 60) || 'Habit', type,
    time: HHMM.test(h.time || '') ? h.time : '09:00',
    min: clamp(h.min, 0, MAX_MIN, 0),
    days: days.length ? days : ALL_DAYS,
    after: clamp(h.after, 5, 240, 15), perDay: clamp(h.perDay, 1, 20, 3),
  };
}
export const cleanHabits = raw => (Array.isArray(raw) ? raw.map(cleanHabit).filter(Boolean).slice(0, MAX_HABITS) : []);

/** The habit day a moment belongs to (days turn at 3:00). */
export const habitDay = now => iso(new Date(now.getTime() - DAY_TURN * 60000));

const logOf = data => data.habitLog || [];
export const doneOn = (data, id, date) => logOf(data).filter(l => l.habitId === id && l.date === date && l.done).length;
const answeredOn = (data, id, date) => logOf(data).some(l => l.habitId === id && l.date === date);

/** Time habits due now: their time has come today (in habit-day terms), and they were neither done nor skipped. */
export function dueNow(data, now = new Date()) {
  const date = habitDay(now), weekday = parseD(date).getDay(), nowM = sinceTurn(now.getHours() * 60 + now.getMinutes());
  return cleanHabits(data.habits).filter(h => h.type === 'time' && h.days.includes(weekday) && sinceTurn(toMin(h.time)) <= nowM && !answeredOn(data, h.id, date))
    .sort((a, b) => sinceTurn(toMin(a.time)) - sinceTurn(toMin(b.time)));
}

/** The between-task habit to offer after a step of `stepMin` minutes, or null. The least-done one today goes first. */
export function breakFor(data, stepMin, now = new Date()) {
  const date = habitDay(now);
  if (modeOf(data, parseD(date)) === 'pause') return null;
  const fits = cleanHabits(data.habits).filter(h => h.type === 'break' && h.days.includes(parseD(date).getDay()) && stepMin >= h.after && doneOn(data, h.id, date) < h.perDay);
  return fits.sort((a, b) => doneOn(data, a.id, date) - doneOn(data, b.id, date))[0] || null;
}

/** Record a habit as done (or skipped, done=false) for the habit day of `now` (or the given date). */
export function logHabit(data, id, done, now = new Date(), date = habitDay(now)) {
  return { ...data, habitLog: [...logOf(data), { habitId: id, date, at: now.getTime(), done: !!done }].slice(-5000) };
}

/** Take back the last answer for a habit on a date. */
export function unlog(data, id, date) {
  const log = logOf(data);
  const i = log.map((l, k) => (l.habitId === id && l.date === date ? k : -1)).filter(k => k >= 0).pop();
  return i === undefined ? data : { ...data, habitLog: log.filter((_, k) => k !== i) };
}

/** Done counts for Monday..Sunday of the week holding `now`. */
export function weekOf(data, id, now = new Date()) {
  const day = parseD(habitDay(now)), mon = addDays(day, -((day.getDay() + 6) % 7));
  return Array.from({ length: 7 }, (_, i) => doneOn(data, id, iso(addDays(mon, i))));
}

/** Reminders for time habits over the coming week, with a Done button, skipping ones already answered. */
export function habitNotifications(data, now = new Date(), hashId = s => s) {
  const out = [];
  for (const h of cleanHabits(data.habits).filter(x => x.type === 'time')) {
    for (let i = 0; i < NOTIFY_DAYS; i++) {
      const date = iso(addDays(startOfDay(now), i));
      if (!h.days.includes(parseD(date).getDay()) || answeredOn(data, h.id, date)) continue;
      const when = parseD(date); when.setMinutes(toMin(h.time) + (toMin(h.time) < DAY_TURN ? DAY : 0));
      if (when <= now) continue;
      out.push({ id: hashId(`habit:${h.id}:${date}`), kind: 'habit', title: h.name, body: h.min ? `${h.min} min` : 'Tap Done when it is done',
        actionTypeId: 'HABIT', extra: { habitId: h.id, date }, schedule: { at: when, allowWhileIdle: true } });
    }
  }
  return out;
}
