// Tasks that have waited a while past their date get one gentle question:
// a new date, a smaller first step, or letting it go. Asked once per task (t.nudged).
import { iso, addDays, startOfDay } from './dates.js';
import { openSteps, minsOf } from './plan.js';
import { uid } from './tasks.js';

export const STALE_DAYS = 3;
const TINY_EST = 2;

export function firstStale(tasks, now = new Date()) {
  const cutoff = iso(addDays(startOfDay(now), -STALE_DAYS));
  return tasks.filter(t => !t.done && !t.nudged && !t.wait && t.due && t.due < cutoff).sort((a, b) => a.due.localeCompare(b.due))[0] || null;
}

const update = (data, id, fn) => ({ ...data, tasks: data.tasks.map(t => (t.id === id ? fn(t) : t)) });

/** Close without counting it as done work: no log entry, so it never shows up as a "completed" step. */
export const letGo = (data, id, now = Date.now()) => update(data, id, t => ({ ...t, done: true, doneAt: now, dropped: true, nudged: true }));

/** Stop asking about this task; with a date, move it there. */
export const settle = (data, id, due = '') => update(data, id, t => ({ ...t, nudged: true, ...(due ? { due } : {}) }));

/** Put a two-minute "just open it" step in front of what is left. */
export const smaller = (data, id) => update(data, id, t => {
  const first = openSteps(t)[0];
  const rest = t.steps.length ? t.steps : [{ id: uid(), text: t.title, est: minsOf(t), done: false, actual: null }];
  const tiny = { id: uid(), text: `Open what you need for "${first ? first.text : t.title}" and just look at it`, est: TINY_EST, done: false, actual: null };
  const at = rest.findIndex(s => !s.done);
  return { ...t, nudged: true, steps: [...rest.slice(0, Math.max(0, at)), tiny, ...rest.slice(Math.max(0, at))] };
});
