// Habits: small things that come back, never pile up and never keep a streak.
//  time:  at a set time on chosen days (vitamins 8:30, stretch 23:00 for 30 min). Due from that time until the day turns.
//  break: between tasks, offered after finishing a step of at least `after` minutes, up to `perDay` times a day.
//         Once offered it is due like the others (top of Now) until done or skipped, that day only.
//  every: at regular intervals (water every 90 min from 9:00 to 21:00). Due at each slot until answered; missed slots never pile up.
// A habit day runs from 3:00 to 3:00, so a late-night habit still belongs to the evening it was meant for.
import { iso, addDays, parseD, startOfDay } from './dates.js';
import { modeOf } from './daymode.js';
import { activePause } from './pause.js';
import { cleanPlan, hasPlan, setsFor, setLabel } from './workout.js';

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
    ...(cleanPlan(h.plan) ? { plan: cleanPlan(h.plan) } : {}),
  };
}
export const cleanHabits = raw => (Array.isArray(raw) ? raw.map(cleanHabit).filter(Boolean).slice(0, MAX_HABITS) : []);

/** The habit day a moment belongs to (days turn at 3:00). */
export const habitDay = now => iso(new Date(now.getTime() - DAY_TURN * 60000));

// Intensity, for one day at a time (like the Today mode): a section at half comes half as often.
export const HALF_TYPES = ['every', 'break'];
const halfOnDate = (data, date) => { const v = data.days && data.days[date] && data.days[date].habitHalf; return Array.isArray(v) ? v.filter(t => HALF_TYPES.includes(t)) : []; };
/** The habit sections at half today. */
export const halfOn = (data, now = new Date()) => halfOnDate(data, habitDay(now));

/** Turn half on or off for a section, for today's habit day. */
export function setHalf(data, type, on, now = new Date()) {
  if (!HALF_TYPES.includes(type)) return data;
  const date = habitDay(now), rec = (data.days && data.days[date]) || {}, cur = halfOnDate(data, date).filter(t => t !== type);
  const { habitHalf: _old, ...rest } = rec;
  return { ...data, days: { ...(data.days || {}), [date]: on ? { ...rest, habitHalf: [...cur, type] } : cur.length ? { ...rest, habitHalf: cur } : rest } };
}

/** A habit at half: twice the interval, twice the step and half as many breaks, or half the time it takes. */
function halved(h) {
  if (h.type === 'every') return { ...h, every: Math.min(EVERY_MAX, h.every * 2) };
  if (h.type === 'break') return { ...h, after: Math.min(240, h.after * 2), perDay: Math.max(1, Math.ceil(h.perDay / 2)) };
  return h.min ? { ...h, min: Math.max(1, Math.round(h.min / 2)) } : h;
}

/** A habit as it runs when its section is at half (the older, per-section setting). */
export const effective = (h, half = []) => (half.includes(h.type) ? halved(h) : h);

// Each habit's own setting for one day: full, half or off. Without one, a section at half means half.
export const LEVELS = ['full', 'half', 'off'];
const levelsOnDate = (data, date) => { const v = data.days && data.days[date] && data.days[date].habitLevel; return v && typeof v === 'object' ? v : {}; };
const levelOn = (data, h, date) => { const v = levelsOnDate(data, date)[h.id]; return LEVELS.includes(v) ? v : halfOnDate(data, date).includes(h.type) ? 'half' : 'full'; };
/** How a habit runs today: full, half or off. */
export const levelOf = (data, h, now = new Date()) => levelOn(data, h, habitDay(now));
/** The settings a habit can cycle through: a once-a-day habit with no time has nothing to halve. */
export const levelsFor = h => (h.type === 'time' && !h.min ? ['full', 'off'] : LEVELS);
export const nextLevel = (h, cur) => { const ls = levelsFor(h); return ls[(ls.indexOf(cur) + 1) % ls.length]; };

/** Set one habit to full, half or off for today's habit day. */
export function setLevel(data, id, level, now = new Date()) {
  if (!LEVELS.includes(level) || !cleanHabits(data.habits).some(h => h.id === id)) return data;
  const date = habitDay(now), rec = (data.days && data.days[date]) || {};
  return { ...data, days: { ...(data.days || {}), [date]: { ...rec, habitLevel: { ...levelsOnDate(data, date), [id]: level } } } };
}

/** The habit as it runs at a level, or null when it is off. */
const atLevel = (h, level) => (level === 'off' ? null : level === 'half' ? halved(h) : h);
/** Today's habits as they run (off ones left out). */
const runningOn = (data, date) => cleanHabits(data.habits).map(h => atLevel(h, levelOn(data, h, date))).filter(Boolean);

const logOf = data => data.habitLog || [];
export const doneOn = (data, id, date) => logOf(data).filter(l => l.habitId === id && l.date === date && l.done).length;
/** For a habit that follows a list: the set to do now (`ahead` more Dones from now), or null when there is none left. */
export const currentSet = (data, h, date, ahead = 0) => setsFor(data, h, date)[doneOn(data, h.id, date) + ahead] || null;
/** A habit with nothing to do today: it follows a list, and the day has no list or its sets are done. */
const resting = (data, h, date) => hasPlan(h) && !currentSet(data, h, date);
const answeredOn = (data, id, date) => logOf(data).some(l => l.habitId === id && l.date === date);

/** An interval habit's slots, as minutes from midnight: from its start time to its end time, one per interval. */
export function slotsOf(h) {
  const from = sinceTurn(toMin(h.time)), to = Math.max(from, sinceTurn(toMin(h.until)));
  const n = Math.floor((to - from) / h.every) + 1;
  return Array.from({ length: n }, (_, i) => (from + i * h.every + DAY_TURN) % DAY);
}

/** The moment a slot (minutes from midnight) falls on, for a habit day. */
const slotAt = (date, min) => { const d = parseD(date); d.setMinutes(min + (min < DAY_TURN ? DAY : 0)); return d; };

const MIN_MS = 60000;
/** A moment (minutes since the turn) back to a Date. */
const turnAt = (date, m) => slotAt(date, (Math.round(m) + DAY_TURN) % DAY);

/** The latest slot of an interval habit that has come, if it is still worth showing (within one interval of the last slot). */
// Nothing moves for a pause: a slot that fell while away is simply due once you are back (and its reminder rings then).
function openSlot(h, nowM) {
  const past = slotsOf(h).map(sinceTurn).filter(m => m <= nowM);
  const last = past[past.length - 1];
  return last === undefined || nowM >= sinceTurn(toMin(h.until)) + h.every ? null : last;
}

const answeredSince = (data, id, date, at) => logOf(data).some(l => l.habitId === id && l.date === date && l.at >= at);

/** Time habits due now (their time has come today, neither done nor skipped), and interval habits whose latest slot is unanswered. */
export function dueNow(data, now = new Date()) {
  if (activePause(data, now)) return [];
  const date = habitDay(now), weekday = parseD(date).getDay(), nowM = sinceTurn(now.getHours() * 60 + now.getMinutes());
  const today = runningOn(data, date).filter(h => h.days.includes(weekday) && !resting(data, h, date));
  const timed = today.filter(h => h.type === 'time' && sinceTurn(toMin(h.time)) <= nowM && !answeredOn(data, h.id, date))
    .map(h => ({ h, key: sinceTurn(toMin(h.time)) }));
  const every = today.filter(h => h.type === 'every').map(h => ({ h, key: openSlot(h, nowM) }))
    .filter(x => x.key !== null && !answeredSince(data, x.h.id, date, turnAt(date, x.key).getTime()));
  const offers = data.habitOffers || {};
  const breaks = today.filter(h => h.type === 'break' && offers[h.id] && habitDay(new Date(offers[h.id])) === date && !answeredSince(data, h.id, date, offers[h.id]))
    .map(h => { const t = new Date(offers[h.id]); return { h, key: sinceTurn(t.getHours() * 60 + t.getMinutes()) }; });
  return [...timed, ...every, ...breaks].sort((a, b) => a.key - b.key).map(x => x.h);
}

/** Remember that a between-tasks habit was offered, so it waits at the top of Now until answered. */
export function offerBreak(data, id, now = new Date()) {
  if (!cleanHabits(data.habits).some(h => h.id === id)) return data;
  return { ...data, habitOffers: { ...(data.habitOffers || {}), [id]: now.getTime() } };
}

/** Saved offers, checked: habit id → when it was offered. */
export const cleanOffers = raw => Object.fromEntries(Object.entries(raw && typeof raw === 'object' ? raw : {})
  .filter(([k, v]) => typeof k === 'string' && k.length <= 30 && Number.isFinite(v) && v > 0).slice(0, MAX_HABITS));

/** The between-task habit to offer after a step of `stepMin` minutes, or null. The least-done one today goes first. */
/**
 * Minutes of steps done today since this habit last came up (offered, done or skipped), so a run of short steps
 * adds up to a break just like one long step.
 */
function workedSince(data, h, date) {
  const offered = (data.habitOffers || {})[h.id] || 0;
  const answered = Math.max(0, ...logOf(data).filter(l => l.habitId === h.id && l.date === date).map(l => l.at || 0));
  const since = Math.max(offered, answered, slotAt(date, DAY_TURN).getTime());
  return (Array.isArray(data.log) ? data.log : []).filter(l => l && l.at > since && habitDay(new Date(l.at)) === date)
    .reduce((sum, l) => sum + (Number(l.actual) || Number(l.est) || 0), 0);
}

export function breakFor(data, stepMin, now = new Date()) {
  const date = habitDay(now);
  if (modeOf(data, parseD(date)) === 'pause' || activePause(data, now)) return null;
  const fits = runningOn(data, date).filter(h => h.type === 'break' && h.days.includes(parseD(date).getDay()) && !resting(data, h, date) && stepMin + workedSince(data, h, date) >= h.after && doneOn(data, h.id, date) < h.perDay);
  return fits.sort((a, b) => doneOn(data, a.id, date) - doneOn(data, b.id, date))[0] || null;
}

/** Record a habit as done (or skipped, done=false) for the habit day of `now` (or the given date). */
export function logHabit(data, id, done, now = new Date(), date = habitDay(now)) {
  return { ...data, habitLog: [...logOf(data), { habitId: id, date, at: now.getTime(), done: !!done }] }; // trimmed (and counted into the totals) when loaded: stats.js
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
/**
 * An interval habit's one reminder to have waiting on a day: the next slot, but only once the last one that rang
 * has been answered (done or skipped). Unanswered, the next would just repeat the same set, so it waits: answering
 * (in the app or from the notification) schedules the one after. A slot that fell inside a pause still going on
 * stays as the reminder, to ring when the pause ends.
 */
function nextReminder(data, h, date, now) {
  const slots = slotsOf(h).map(m => ({ slot: m, at: slotAt(date, m) }));
  const rang = slots.filter(x => x.at <= now), last = rang[rang.length - 1];
  const windowOver = last && now.getTime() >= slotAt(date, toMin(h.until)).getTime() + h.every * MIN_MS;
  if (last && !windowOver && !answeredSince(data, h.id, date, last.at.getTime())) {
    const p = activePause(data, now);
    return p && last.at.getTime() >= p.from ? last : null;
  }
  return slots.find(x => x.at > now) || null;
}

export function habitNotifications(data, now = new Date(), hashId = s => s) {
  const out = [];
  const plain = h => (h.min ? `${h.min} min` : 'Tap Done when it is done');
  const push = (h, date, when, key, title, body) => out.push({ id: hashId(key), kind: 'habit', title, body,
    actionTypeId: 'HABIT', extra: { habitId: h.id, date }, schedule: { at: when, allowWhileIdle: true } });
  // A habit that follows a list names the set each reminder will be, counting the reminders before it as done.
  const note = (h, date, when, key, ahead = 0) => {
    if (!hasPlan(h)) return push(h, date, when, key, h.name, plain(h));
    const s = currentSet(data, h, date, ahead);
    if (s) push(h, date, when, key, s.name, setLabel(s));
  };
  for (const full of cleanHabits(data.habits)) {
    if (full.type === 'break') continue;
    const days = full.type === 'every' ? EVERY_NOTIFY_DAYS : NOTIFY_DAYS;
    for (let i = 0; i < days; i++) {
      const date = iso(addDays(startOfDay(now), i)), h = atLevel(full, levelOn(data, full, date));
      if (!h || !h.days.includes(parseD(date).getDay())) continue;
      if (h.type === 'time') {
        const when = slotAt(date, toMin(h.time)); // one that falls while away rings when the pause ends (notify.js)
        if (when > now && !answeredOn(data, h.id, date)) note(h, date, when, `habit:${h.id}:${date}`);
      } else {
        const next = nextReminder(data, h, date, now);
        if (next) note(h, date, next.at, `habit:${h.id}:${date}:${next.slot}`);
      }
    }
  }
  return out;
}

const BREAK_DELAY_MS = 1500, BREAK_ID_BASE = 2000000000;

/** A between-tasks break as a notification to show now (for when a step is ticked off outside the app, e.g. the widget). */
/** A between-tasks reminder's id: one per habit a day, so a later one replaces it and it can be cleared once done. */
export function breakId(h, date) {
  let x = 7;
  for (const c of `break:${h.id}:${date}`) x = (x * 31 + c.charCodeAt(0)) | 0;
  return BREAK_ID_BASE + (Math.abs(x) % 100000000);
}

export function breakNotification(data, h, now = new Date()) {
  const date = habitDay(now), s = hasPlan(h) && currentSet(data, h, date);
  return { id: breakId(h, date), title: s ? s.name : h.name, body: s ? setLabel(s) : h.min ? `Between tasks · ${h.min} min` : 'Between tasks',
    actionTypeId: 'HABIT', extra: { habitId: h.id, date }, schedule: { at: new Date(now.getTime() + BREAK_DELAY_MS), allowWhileIdle: true } };
}
