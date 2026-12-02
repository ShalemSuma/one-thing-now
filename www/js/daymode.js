// How today feels: a normal day, a low-energy day (half the time, short steps first) or a pause day (nothing planned).
// Stored per date in data.days next to the evening review, so it ends by itself at midnight.
import { iso } from './dates.js';

export const MODES = ['normal', 'low', 'pause'];
export const LOW_FACTOR = 0.5, LOW_STEP_MAX = 15;

export const modeOf = (data, day = new Date()) => {
  const m = data.days && data.days[iso(day)] && data.days[iso(day)].mode;
  return MODES.includes(m) ? m : 'normal';
};

export function setMode(data, mode, day = new Date()) {
  const d = iso(day), rec = (data.days && data.days[d]) || {};
  const { mode: _old, ...rest } = rec;
  const next = MODES.includes(mode) && mode !== 'normal' ? { ...rest, mode } : rest;
  return { ...data, days: { ...(data.days || {}), [d]: next } };
}

/** Today's budget for one kind of work, given the mode. */
export const roomToday = (budget, mode) => (mode === 'pause' ? 0 : mode === 'low' ? Math.round(budget * LOW_FACTOR) : budget);
