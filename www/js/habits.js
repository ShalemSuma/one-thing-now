// Habits: small things that come back, never pile up and never keep a streak.
//  time:  at a set time on chosen days (vitamins 8:30, stretch 23:00 for 30 min). Due from that time until the day turns.
//  break: between tasks, offered after finishing a step of at least `after` minutes, up to `perDay` times a day.
//  every: at regular intervals (water every 90 min from 9:00 to 21:00). Due at each slot until answered; missed slots never pile up.
// A habit day runs from 3:00 to 3:00, so a late-night habit still belongs to the evening it was meant for.
import { iso, addDays, parseD, startOfDay } from './dates.js';
import { modeOf } from './daymode.js';

export const HABIT_TYPES = ['time', 'break', 'every'];
export const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6]; // Sunday first, as Date.getDay()
const DAY_TURN = 3 * 60, DAY = 24 * 60, MAX_HABITS = 30, MAX_MIN = 180, NOTIFY_DAYS = 7, EVERY_NOTIFY_DAYS = 2;
const EVERY_MIN = 15, EVERY_MAX = 480;
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

export const SUGGESTED = [
  { name: 'Vitamins', type: 'time', time: '08:30', min: 0 },
  { name: 'Creatine', type: 'time', time: '21:00', min: 0 },
  { name: 'Stretch', type: 'time', time: '23:00', min: 30 },
  { name: 'Do a set', type: 'break', min: 2, after: 15, perDay: 3 },
  { name: 'Drink water', type: 'every', time: '09:00', until: '21:00', every: 90, min: 0 },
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
    until: HHMM.test(h.until || '') ? h.until : '21:00', every: clamp(h.every, EVERY_MIN, EVERY_MAX, 90),
  };
}
export const cleanHabits = raw => (Array.isArray(raw) ? raw.map(cleanHabit).filter(Boolean).slice(0, MAX_HABITS) : []);

/** The habit day a moment belongs to (days turn at 3:00). */
export const habitDay = now => iso(new Date(now.getTime() - DAY_TURN * 60000));

const logOf = data => data.habitLog || [];
export const doneOn = (data, id, date) => logOf(data).filter(l => l.habitId === id && l.date === date && l.done).length;
const answeredOn = (data, id, date) => logOf(data).some(l => l.habitId === id && l.date === date);

/** An interval habit's slots, as minutes from midnight: from its start time to its end time, one per interval. */
export function slotsOf(h) {
  const from = sinceTurn(toMin(h.time)), to = Math.max(from, sinceTurn(toMin(h.until)));
  const n = Math.floor((to - from) / h.every) + 1;
  return Array.from({ length: n }, (_, i) => (from + i * h.every + DAY_TURN) % DAY);
}

/** The moment a slot (minutes from midnight) falls on, for a habit day. */
const slotAt = (date, min) => { const d = parseD(date); d.setMinutes(min + (min < DAY_TURN ? DAY : 0)); return d; };

/** The latest slot of an interval habit that has come, if it is still worth showing (within one interval of the last slot). */
function openSlot(h, nowM) {
  const past = slotsOf(h).map(sinceTurn).filter(m => m <= nowM);
  const last = past[past.length - 1];
  return last === undefined || nowM >= sinceTurn(toMin(h.until)) + h.every ? null : last;
}

const answeredSince = (data, id, date, at) => logOf(data).some(l => l.habitId === id && l.date === date && l.at >= at);

/** Time habits due now (their time has come today, neither done nor skipped), and interval habits whose latest slot is unanswered. */
export function dueNow(data, now = new Date()) {
  const date = habitDay(now), weekday = parseD(date).getDay(), nowM = sinceTurn(now.getHours() * 60 + now.getMinutes());
  const today = cleanHabits(data.habits).filter(h => h.days.includes(weekday));
  const timed = today.filter(h => h.type === 'time' && sinceTurn(toMin(h.time)) <= nowM && !answeredOn(data, h.id, date))
    .map(h => ({ h, key: sinceTurn(toMin(h.time)) }));
  const every = today.filter(h => h.type === 'every').map(h => ({ h, key: openSlot(h, nowM) }))
    .filter(x => x.key !== null && !answeredSince(data, x.h.id, date, slotAt(date, (x.key + DAY_TURN) % DAY).getTime()));
  return [...timed, ...every].sort((a, b) => a.key - b.key).map(x => x.h);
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

/** Reminders for time habits over the coming week and interval habits over the next two days, with a Done button. */
export function habitNotifications(data, now = new Date(), hashId = s => s) {
  const out = [];
  const note = (h, date, when, key, body) => out.push({ id: hashId(key), kind: 'habit', title: h.name, body,
    actionTypeId: 'HABIT', extra: { habitId: h.id, date }, schedule: { at: when, allowWhileIdle: true } });
  for (const h of cleanHabits(data.habits)) {
    if (h.type === 'break') continue;
    const days = h.type === 'every' ? EVERY_NOTIFY_DAYS : NOTIFY_DAYS;
    for (let i = 0; i < days; i++) {
      const date = iso(addDays(startOfDay(now), i));
      if (!h.days.includes(parseD(date).getDay())) continue;
      if (h.type === 'time') {
        const when = slotAt(date, toMin(h.time));
        if (when > now && !answeredOn(data, h.id, date)) note(h, date, when, `habit:${h.id}:${date}`, h.min ? `${h.min} min` : 'Tap Done when it is done');
      } else {
        for (const m of slotsOf(h)) {
          const when = slotAt(date, m);
          if (when > now) note(h, date, when, `habit:${h.id}:${date}:${m}`, h.min ? `${h.min} min` : 'Tap Done when it is done');
        }
      }
    }
  }
  return out;
}
