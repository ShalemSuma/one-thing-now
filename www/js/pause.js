// Pause everything: out for a while, so no tasks, no habits and no reminders until you are back.
// Stored as spans of time in data.pauses ([{ from, to }] in ms, oldest first); the last one is open while `to`
// is still ahead. Anything due while away (habits, reminders) waits for the end of the pause. Time away is kept
// (a few days of it) so the day's blocks can give up the time that was spent away. Pure.

export const PAUSE_DEFAULT = 60;
export const PAUSE_CHOICES = [30, 60, 120, 180];
export const PAUSE_MAX = 12 * 60;
const MIN = 60000, KEEP_MS = 3 * 864e5, MAX_SPAN = 24 * 3600e3;

const num = v => (Number.isFinite(Number(v)) ? Number(v) : NaN);

/** Validated spans from the last three days, oldest first. */
export function cleanPauses(raw, now = new Date()) {
  const cut = now.getTime() - KEEP_MS;
  return (Array.isArray(raw) ? raw : [])
    .filter(p => p && typeof p === 'object')
    .map(p => ({ from: num(p.from), to: num(p.to) }))
    .filter(p => p.to > p.from && p.to - p.from <= MAX_SPAN && p.to > cut)
    .sort((a, b) => a.from - b.from);
}

const spans = data => (Array.isArray(data.pauses) ? data.pauses : []);
const clampMins = m => Math.min(PAUSE_MAX, Math.max(5, Math.round(Number(m)) || PAUSE_DEFAULT));

/** The pause going on now, or null. */
export function activePause(data, now = new Date()) {
  const t = now.getTime();
  return spans(data).find(p => p.from <= t && t < p.to) || null;
}

const withActive = (data, now, fn) => {
  const a = activePause(data, now);
  return { ...data, pauses: spans(data).map(p => (p === a ? fn(p) : p)).filter(p => p.to > p.from) };
};

/** Pause everything for `mins` from now. Already paused: the pause now ends `mins` from now instead. */
export function startPause(data, mins = PAUSE_DEFAULT, now = new Date()) {
  const t = now.getTime(), to = t + clampMins(mins) * MIN;
  if (activePause(data, now)) return withActive(data, now, p => ({ ...p, to }));
  return { ...data, pauses: cleanPauses([...spans(data), { from: t, to }], now) };
}

/** Back now: the pause ends here (a pause ended at once leaves nothing behind). */
export const endPause = (data, now = new Date()) => withActive(data, now, p => ({ ...p, to: now.getTime() }));

/** A little longer. */
export const extendPause = (data, mins, now = new Date()) => withActive(data, now, p => ({ ...p, to: p.to + clampMins(mins) * MIN }));

/** A moment that falls while away moves to the end of that pause. */
export function deferred(pauses, when) {
  const t = when.getTime(), p = (pauses || []).find(x => x.from <= t && t < x.to);
  return p ? new Date(p.to) : when;
}

/** Minutes spent away between two moments (ms). */
export const awayMinutes = (pauses, from, to) => (pauses || [])
  .reduce((a, p) => a + Math.max(0, Math.min(to, p.to) - Math.max(from, p.from)), 0) / MIN;
