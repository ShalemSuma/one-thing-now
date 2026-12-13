// Waiting on someone: once you have done your part, the task leaves Now and the plan. On the check-in day it comes
// back once, as a question ("Heard back from Priya?"), not as work. After two nudges it asks whether you are still
// waiting, so nothing comes back for ever. Stored on the task as wait: { on, back, since, nudges }. Pure.
import { iso, addDays, startOfDay, isIsoDate } from './dates.js';

export const DEFAULT_WAIT_DAYS = 3, ASK_AFTER = 2, NAME_MAX = 60;
const NUDGES_MAX = 99;
/** The check-in choices offered when you start waiting or give them more time. */
export const WAIT_CHOICES = [['Tomorrow', 1], ['In 3 days', 3], ['In a week', 7]];

export const backIn = (days, now = new Date()) => iso(addDays(startOfDay(now), days));
const cleanName = v => String(v ?? '').trim().slice(0, NAME_MAX) || 'them';

/** A saved wait, checked; null when there is none or it is junk. */
export function cleanWait(w) {
  if (!w || typeof w !== 'object' || !isIsoDate(w.back)) return null;
  const n = Math.round(Number(w.nudges));
  return { on: cleanName(w.on), back: w.back, since: isIsoDate(w.since) ? w.since : w.back, nudges: Number.isFinite(n) && n > 0 ? Math.min(NUDGES_MAX, n) : 0 };
}

/** Waiting, and the check-in day has not come yet. */
export const isAway = (t, todayIso) => !!(t && !t.done && t.wait && t.wait.back > todayIso);
/** Two nudges and still nothing: ask whether to keep waiting at all. */
export const askAgain = t => !!(t && t.wait && t.wait.nudges >= ASK_AFTER);

const open = data => (data.tasks || []).filter(t => t && !t.done && t.wait);
const byBack = (a, b) => a.wait.back.localeCompare(b.wait.back) || (a.created || 0) - (b.created || 0);

/** Every open task you are waiting on, soonest check-in first. */
export const waitingTasks = data => open(data).sort(byBack);

/** Check-ins whose day has come, oldest first. */
export const checkins = (data, now = new Date()) => {
  const today = iso(startOfDay(now));
  return open(data).filter(t => t.wait.back <= today).sort(byBack);
};

const update = (data, id, fn) => ({ ...data, tasks: data.tasks.map(t => (t.id === id ? fn(t) : t)) });
/** A check-in date: the one given if valid and not before tomorrow, else the default. */
const backOr = (back, now) => {
  const first = backIn(1, now);
  return isIsoDate(back) ? (back < first ? first : back) : backIn(DEFAULT_WAIT_DAYS, now);
};

/** You have done your part: wait on someone until a check-in day (3 days from now unless given). */
export function startWaiting(data, id, on, back = '', now = new Date()) {
  const wait = { on: cleanName(on), back: backOr(back, now), since: iso(startOfDay(now)), nudges: 0 };
  const next = update(data, id, t => ({ ...t, wait }));
  return data.active && data.active.taskId === id ? { ...next, active: null } : next;
}

/** They got back to you: the task rejoins the plan at its next step. */
export const heardBack = (data, id) => update(data, id, t => ({ ...t, wait: null }));

/** You nudged them: counted, and the check-in moves on. */
export const nudged = (data, id, now = new Date(), days = DEFAULT_WAIT_DAYS) =>
  update(data, id, t => (t.wait ? { ...t, wait: { ...t.wait, nudges: t.wait.nudges + 1, back: backIn(days, now) } } : t));

/** Give them more time without a nudge. An invalid date changes nothing. */
export function waitLonger(data, id, back, now = new Date()) {
  if (!isIsoDate(back)) return data;
  return update(data, id, t => (t.wait ? { ...t, wait: { ...t.wait, back: backOr(back, now) } } : t));
}
