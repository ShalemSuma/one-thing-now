// Pace learning and open-step helpers. Day-by-day planning lives in schedule.js.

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
/** Inbox tasks without a date are not planned yet: they wait in the Inbox until given a list or a date. */
export const isUnplanned = t => t.list === 'Inbox' && !t.due;
