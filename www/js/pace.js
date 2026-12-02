// Pace learning without a timer: after Done, one tap says how long the step really took.
// The answer is stored as actual minutes, which the plan's pace factor (plan.js) learns from.

export const PACE = [
  { key: 'less', label: 'Quicker', f: 0.6 },
  { key: 'planned', label: 'As planned', f: 1 },
  { key: 'longer', label: 'Longer', f: 1.5 },
  { key: 'much', label: 'Way longer', f: 2.5 },
];
const MIN_ACTUAL = 1, MAX_ACTUAL = 600;

/** Minutes it took, from the answer and the minutes the app showed. Null for an unknown answer. */
export function paceMinutes(key, shownMin) {
  const p = PACE.find(x => x.key === key);
  if (!p || !(shownMin > 0)) return null;
  return Math.min(MAX_ACTUAL, Math.max(MIN_ACTUAL, Math.round(shownMin * p.f)));
}

/** Store the answer on the log entry made at `at` and on its step. Returns data unchanged if the entry is gone. */
export function recordPace(data, at, key, shownMin) {
  const actual = paceMinutes(key, shownMin);
  const entry = data.log.find(l => l.at === at);
  if (actual === null || !entry) return data;
  const sameStep = s => s.done && s.text === entry.text;
  return {
    ...data,
    log: data.log.map(l => (l === entry ? { ...l, actual } : l)),
    tasks: data.tasks.map(t => (t.id !== entry.taskId ? t : { ...t, steps: (t.steps || []).map(s => (sameStep(s) ? { ...s, actual } : s)) })),
  };
}
