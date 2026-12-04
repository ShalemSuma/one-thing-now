// What colour a list wears on the Lists tab, and why. Colour means the same here as elsewhere in the app:
//   owner 'task'  → the task's work/personal colour (with its folder's shade)
//   owner 'habit' → the habit green (a habit follows this list on some day)
//   owner 'none'  → grey: just a list you keep
// `today` marks the lists you need today (accent); `progress` is the ticked share of a started checklist. Pure.
import { cleanHabits, habitDay } from './habits.js';
import { parseD } from './dates.js';

const ownerTask = (data, id) => data.tasks.find(t => t.checklist === id && !t.done) || null;

/** { owner: 'task'|'habit'|'none', task, today, progress } for a list. */
export function listLook(data, l, now = new Date()) {
  const date = habitDay(now), weekday = parseD(date).getDay();
  const task = ownerTask(data, l.id);
  const habits = cleanHabits(data.habits).filter(h => Array.isArray(h.plan) && h.plan.includes(l.id));
  const owner = task ? 'task' : habits.length ? 'habit' : 'none';
  const habitToday = habits.some(h => h.days.includes(weekday) && h.plan[weekday] === l.id);
  const taskToday = !!(task && task.due && task.due <= date);
  const items = l.type === 'note' ? [] : l.items || [];
  const ticked = items.filter(i => i.done).length;
  const progress = ticked && ticked < items.length ? ticked / items.length : null;
  return { owner, task, today: habitToday || taskToday, progress };
}

/** What a list belongs to: its open task (or null) and the habits that follow it, with their weekdays (Sunday 0). */
export function belongsTo(data, l) {
  const habits = cleanHabits(data.habits).filter(h => Array.isArray(h.plan) && h.plan.includes(l.id))
    .map(h => ({ h, days: h.plan.map((id, k) => (id === l.id && h.days.includes(k) ? k : -1)).filter(k => k >= 0) }));
  return { task: ownerTask(data, l.id), habits };
}
