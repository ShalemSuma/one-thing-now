// Which task Now shows, switching to another one for a moment, and the trail you can swipe through.
import { openSteps } from './plan.js';
import { iso, addDays, parseD } from './dates.js';

const WEEK_DAYS = 7, TRAIL_MAX = 12;

const openTask = t => t && !t.done && openSteps(t).length > 0;

/** The task you switched to, if it is still open. */
export function activeTask(data) {
  const id = data.active && data.active.taskId;
  const t = id && data.tasks.find(x => x.id === id);
  return openTask(t) ? t : null;
}

/** Show this task on Now until it is finished (completeStep clears it then) or you go back to the plan. */
export const switchTo = (data, taskId, now = Date.now()) =>
  (openTask(data.tasks.find(t => t.id === taskId)) ? { ...data, active: { taskId, at: now } } : data);

export const backToPlan = data => ({ ...data, active: null });

/**
 * Tasks to switch to, grouped by when the plan has them: today, the rest of the week, later.
 * Excludes the one on screen. Each group keeps plan order.
 */
export function switchGroups(data, plan, currentId, today = iso(new Date())) {
  const weekEnd = iso(addDays(parseD(today), WEEK_DAYS - 1));
  const byId = new Map(data.tasks.map(t => [t.id, t]));
  const groups = { today: [], week: [], later: [] };
  for (const id of plan.order) {
    const t = byId.get(id);
    if (id === currentId || !openTask(t)) continue;
    const start = (plan.byId[id] && plan.byId[id].start) || '';
    const g = start && start <= today ? 'today' : start && start <= weekEnd ? 'week' : 'later';
    groups[g].push({ id, title: t.title, step: openSteps(t)[0].text, kind: t.kind === 'life' ? 'life' : 'work', list: t.list, due: t.due || '' });
  }
  return groups;
}

/**
 * What you can swipe to from the step on screen.
 * past: what you ticked off, newest first (any task). next: the rest of this task's open steps.
 */
export function trail(data, task) {
  const titles = new Map(data.tasks.map(t => [t.id, t.title]));
  const past = [...data.log].sort((a, b) => (b.at || 0) - (a.at || 0)).slice(0, TRAIL_MAX)
    .map(l => ({ text: l.text, title: titles.get(l.taskId) || '', at: l.at || 0, same: !!task && l.taskId === task.id }));
  const next = task ? openSteps(task).slice(1, TRAIL_MAX + 1).map(s => ({ text: s.text, est: s.est })) : [];
  return { past, next };
}

/** Keep a swipe position inside the trail: -past.length … next.length. */
export const clampLook = (look, tr) => Math.max(-tr.past.length, Math.min(tr.next.length, Math.round(Number(look) || 0)));
