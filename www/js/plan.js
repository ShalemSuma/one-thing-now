// Backwards planning from hard deadlines, pace learning, and ranking.
import { parseD, addDays, countDays, stepBack, holidaySet, startOfDay } from './dates.js';

export const FACTOR = { min: 0.5, max: 3, samples: 15, minSamples: 3 };
export const STAKE_WEIGHT = 1.5;

/** Median of recent actual/estimate ratios, clamped. Returns {f, n}. */
export function speedFactor(log) {
  const ratios = (log || []).filter(l => l.actual >= 1 && l.est > 0).slice(-FACTOR.samples).map(l => l.actual / l.est).sort((a, b) => a - b);
  if (ratios.length < FACTOR.minSamples) return { f: 1, n: ratios.length };
  const f = ratios[Math.floor(ratios.length / 2)];
  return { f: Math.min(FACTOR.max, Math.max(FACTOR.min, f)), n: ratios.length };
}

export const openSteps = t => (t.steps && t.steps.length ? t.steps.filter(s => !s.done) : (t.done ? [] : [{ id: t.id, text: t.title, est: t.est || 15 }]));
export const isOpen = t => !t.done && openSteps(t).length > 0;

export function bufferDays(total) { return total > 20 ? 3 : total > 5 ? 2 : 1; }

export function plan(t, { log, holidays, settings }, now = startOfDay(new Date())) {
  const hs = holidaySet(holidays);
  const dl = parseD(t.due);
  const f = speedFactor(log).f;
  const left = openSteps(t).reduce((a, s) => a + (s.est || 15), 0) * f;
  const cap = t.kind === 'work' ? settings.workMin : settings.lifeMin;
  const total = countDays(now, dl, t.kind, hs);
  const buffer = bufferDays(total);
  const need = Math.max(1, Math.ceil(left / cap));
  const target = stepBack(dl, buffer, t.kind, hs);
  const startBy = stepBack(addDays(target, 1), need, t.kind, hs);
  const slack = startBy < now ? -countDays(addDays(startBy, 1), now, t.kind, hs) : countDays(now, startBy, t.kind, hs) - 1;
  const status = dl < now || slack < 0 ? 'late' : slack <= 2 ? 'soon' : 'go';
  return { left: Math.round(left), need, buffer, target, startBy, slack, status };
}

/** Open, dated tasks ordered by slack adjusted for consequences, then deadline. */
export function rank(data, now) {
  const score = x => x.p.slack - (x.t.stakes - 1) * STAKE_WEIGHT;
  return data.tasks.filter(t => isOpen(t) && t.due)
    .map(t => ({ t, p: plan(t, data, now) }))
    .sort((a, b) => score(a) - score(b) || a.t.due.localeCompare(b.t.due));
}

const startedFirst = (a, b) => {
  const started = t => (t.steps || []).some(x => x.done);
  return started(b) - started(a) || b.stakes - a.stakes || (a.created || 0) - (b.created || 0);
};

/** With nothing dated waiting: an undated task to work on. Keeps momentum (started first), then stakes, then oldest. */
export function nextUndated(data) {
  return data.tasks.filter(t => isOpen(t) && !t.due).sort(startedFirst)[0] || null;
}

/** Every open task in the order the app would suggest them: urgent dated ones, then undated. */
export function upNext(data, now) {
  return [...rank(data, now).map(x => x.t), ...data.tasks.filter(t => isOpen(t) && !t.due).sort(startedFirst)];
}
