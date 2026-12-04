// Pure task operations. Every function returns new data; nothing is mutated.
import { iso, addDays, parseD, startOfDay } from './dates.js';
import { advance } from './recur.js';
import { openSteps, minsOf } from './plan.js';
import { inFolder, parentOf, withAncestors } from './folders.js';

export const uid = () => Math.random().toString(36).slice(2, 10);
export const TINY_START_MAX = 3;

export function newTask(o = {}) {
  return { id: uid(), title: '', list: 'Inbox', tags: [], due: '', time: '', remind: 'none', repeat: 'none', kind: 'work', stakes: 2, anxious: false, noDeadline: false, est: 15, checklist: '', notes: '', done: false, doneAt: null, created: Date.now(), steps: [], ...o };
}

/** Anxious tasks always start with a 2-minute "just open it" step. */
export function withTinyStart(t) {
  if (!t.anxious || !t.steps.length) return t;
  const first = t.steps.find(s => !s.done);
  if (!first || first.est <= TINY_START_MAX) return t;
  return { ...t, steps: [{ id: uid(), text: `Open what you need for "${first.text}" and just look at it`, est: 2, done: false, actual: null }, ...t.steps] };
}

export function upsertTask(data, t) {
  const exists = data.tasks.some(x => x.id === t.id);
  const lists = data.lists.includes(t.list) ? data.lists : withAncestors([...data.lists, t.list]);
  return { ...data, lists, tasks: exists ? data.tasks.map(x => (x.id === t.id ? t : x)) : [...data.tasks, t] };
}

/** The task you switched to stays on Now until that task is finished, deleted, or you go back to the plan. */
const pinAfter = (data, taskId, ended) => (data.active && data.active.taskId === taskId && ended ? null : data.active || null);

export const deleteTask = (data, id) => ({ ...data, tasks: data.tasks.filter(t => t.id !== id), active: pinAfter(data, id, true) });

function finishTask(data, t, now) {
  const next = t.repeat && t.repeat !== 'none' ? advance(t, data.holidays) : null;
  return next || { ...t, done: true, doneAt: now };
}

/** Complete one step (or a step-less task). Logs actual minutes for pace learning. */
export function completeStep(data, taskId, stepId, actualMin, now = Date.now()) {
  const t = data.tasks.find(x => x.id === taskId);
  if (!t) return data;
  const step = openSteps(t).find(s => s.id === stepId);
  if (!step) return data;
  const entry = { taskId, text: step.text, est: minsOf(step), actual: actualMin || null, date: iso(new Date(now)), at: now };
  let updated = t.steps.length ? { ...t, steps: t.steps.map(s => (s.id === stepId ? { ...s, done: true, actual: actualMin || null } : s)) } : t;
  const ended = !openSteps(updated).length || !t.steps.length;
  if (ended) updated = finishTask(data, updated, now);
  return { ...data, tasks: data.tasks.map(x => (x.id === taskId ? updated : x)), log: [...data.log, entry], active: pinAfter(data, taskId, ended) };
}

/** Tick a whole task done from a list (all remaining steps). */
export function completeTask(data, taskId, now = Date.now()) {
  const t = data.tasks.find(x => x.id === taskId);
  if (!t) return data;
  const entry = { taskId, text: t.title, est: 0, actual: null, date: iso(new Date(now)), at: now };
  const updated = finishTask(data, { ...t, steps: t.steps.map(s => ({ ...s, done: true })) }, now);
  return { ...data, tasks: data.tasks.map(x => (x.id === taskId ? updated : x)), log: [...data.log, entry], active: pinAfter(data, taskId, true) };
}

export const reopenTask = (data, id) => ({ ...data, tasks: data.tasks.map(t => (t.id === id ? { ...t, done: false, doneAt: null, dropped: false, steps: t.steps.map(s => ({ ...s, done: false })) } : t)) });

export function replaceStep(data, taskId, stepId, parts) {
  return { ...data, tasks: data.tasks.map(t => (t.id !== taskId ? t : { ...t, steps: t.steps.length ? t.steps.flatMap(s => (s.id === stepId ? parts : [s])) : parts })) };
}

/** Smart lists, TickTick style. `filter` is {kind:'smart'|'list'|'tag', value}. */
export function filterTasks(tasks, filter, query = '', now = startOfDay(new Date())) {
  const today = iso(now), tomorrow = iso(addDays(now, 1)), week = iso(addDays(now, 7));
  const q = query.trim().toLowerCase();
  const smart = {
    today: t => t.due && t.due <= today,
    tomorrow: t => t.due === tomorrow,
    week: t => t.due && t.due <= week,
    inbox: t => t.list === 'Inbox',
    all: () => true,
  };
  const match = filter.kind === 'list' ? t => inFolder(t.list, filter.value) : filter.kind === 'tag' ? t => t.tags.includes(filter.value) : smart[filter.value] || smart.all;
  return tasks.filter(t => !t.done && match(t) && (!q || `${t.title} ${t.notes} ${t.tags.join(' ')} ${t.steps.map(s => s.text).join(' ')}`.toLowerCase().includes(q)))
    .sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999') || (a.time || '99').localeCompare(b.time || '99') || b.stakes - a.stakes);
}

export function groupLabel(t, now = startOfDay(new Date())) {
  if (!t.due) return 'No deadline';
  const d = parseD(t.due);
  if (d < now) return 'Still open'; // past its date: named gently, never red
  if (t.due === iso(now)) return 'Today';
  if (t.due === iso(addDays(now, 1))) return 'Tomorrow';
  if (d <= addDays(now, 7)) return 'Next 7 days';
  return 'Later';
}

/** Push a task to tomorrow (TickTick's left-swipe "date" action). */
export function postponeTask(data, id, now = startOfDay(new Date())) {
  const due = iso(addDays(now, 1));
  return { ...data, tasks: data.tasks.map(t => (t.id === id ? { ...t, due } : t)) };
}

/** A task planned by Gemini into a real task. Sheet overrides (date, stakes) win. */
export function taskFromPlan(p, overrides = {}) {
  // What was set with the sheet's buttons wins over what the model planned.
  const due = overrides.date || p.due, time = overrides.time || p.time;
  const list = overrides.list || p.list || (p.kind === 'life' ? 'Personal' : 'Work');
  const kind = overrides.kind || p.kind;
  const steps = p.steps.map(x => ({ id: uid(), text: x.text, est: x.est, done: false, actual: null }));
  return withTinyStart(newTask({ title: p.title, due, time, tags: p.tags, list, kind, stakes: overrides.stakes || p.stakes,
    anxious: p.anxious, repeat: due ? p.repeat : 'none', remind: time ? 'at' : due ? 'morning' : 'none', steps }));
}

/**
 * Whether a folder counts as work or personal time: like its most recent task, else like the folder it is in,
 * else by the top folder's name.
 */
export function listKind(data, list) {
  const last = data.tasks.filter(t => t.list === list).sort((a, b) => (b.created || 0) - (a.created || 0))[0];
  if (last) return last.kind === 'life' ? 'life' : 'work';
  const up = parentOf(list);
  if (up) return listKind(data, up);
  return /^(personal|home|life|family|health|study|errands)$/i.test(list) ? 'life' : 'work';
}
