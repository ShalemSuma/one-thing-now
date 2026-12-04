// Open-step helpers. Day-by-day planning lives in schedule.js.

export const DEFAULT_EST = 15;
/** A step's minutes. 0 is a real answer (a quick task); only a missing estimate falls back to the default. */
export const minsOf = s => (s && Number.isFinite(s.est) && s.est >= 0 ? s.est : DEFAULT_EST);
export const openSteps = t => (t.steps && t.steps.length ? t.steps.filter(s => !s.done) : (t.done ? [] : [{ id: t.id, text: t.title, est: minsOf(t) }]));
export const isOpen = t => !t.done && openSteps(t).length > 0;
/** Quick: the next step takes 0 minutes (remind someone, send a detail). Done first, before anything else. */
export const isQuick = t => { const s = openSteps(t)[0]; return !!s && s.est === 0; };
/** Inbox tasks without a date are not planned yet: they wait in the Inbox until given a list or a date. Quick ones are planned at once. */
export const isUnplanned = t => t.list === 'Inbox' && !t.due && !isQuick(t);
