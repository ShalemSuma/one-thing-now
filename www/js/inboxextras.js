// What a tasks file from Claude Code can carry besides tasks: new lists, and which list a habit follows on each day.
//   "lists":      [{ "name": "Day A", "items": ["Squat ×3", "Push-up / Press ×3"], "replace": false }]
//   "habitPlans": [{ "habit": "Do a set", "days": { "mon": "Day A", "tue": "Day B" } }]
// Lists that already exist (same name, any case) are kept as they are, unless sent with "replace": true, which swaps
// their items (the list keeps its id, so habits that follow it still do). Habits and lists are matched by name.
import { addList, MAX_ITEMS } from './checklists.js';
import { uid } from './tasks.js';
import { cleanHabits } from './habits.js';

const MAX_LISTS = 20, MAX_PLANS = 10, NAME_MAX = 60, ITEM_MAX = 120;
const DAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const same = (a, b) => a.toLowerCase() === b.toLowerCase();

/** Validate the extras of an untrusted tasks file. */
export function parseExtras(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const lists = (Array.isArray(r.lists) ? r.lists : []).slice(0, MAX_LISTS)
    .map(l => ({ name: str(l && l.name, NAME_MAX), replace: !!(l && l.replace === true), items: (Array.isArray(l && l.items) ? l.items : []).map(i => str(i, ITEM_MAX)).filter(Boolean).slice(0, MAX_ITEMS) }))
    .filter(l => l.name);
  const plans = (Array.isArray(r.habitPlans) ? r.habitPlans : []).slice(0, MAX_PLANS).map(p => {
    const days = Array(7).fill('');
    for (const [k, v] of Object.entries((p && p.days && typeof p.days === 'object') ? p.days : {})) {
      const i = DAY_KEYS.indexOf(String(k).trim().toLowerCase().slice(0, 3));
      if (i >= 0) days[i] = str(v, NAME_MAX);
    }
    return { habit: str(p && p.habit, NAME_MAX), days };
  }).filter(p => p.habit && p.days.some(Boolean));
  return { lists, plans };
}

const withItems = (data, id, texts) => ({ ...data, checklists: data.checklists.map(x => (x.id === id
  ? { ...x, items: texts.map(text => ({ id: uid(), text, done: false })) } : x)) }); // one item per entry, commas and all

/** Add the new lists (or swap items), then point each named habit at its lists. Returns { data, listsAdded, listsReplaced, plansSet }. */
export function mergeExtras(data, { lists = [], plans = [] } = {}) {
  let next = data, listsAdded = 0, listsReplaced = 0;
  for (const l of lists) {
    const there = (next.checklists || []).find(x => x.type !== 'note' && same(x.name, l.name));
    if (there) {
      if (l.replace) { next = withItems(next, there.id, l.items); listsReplaced += 1; }
      continue;
    }
    const made = addList(next, l.name, 'check');
    if (!made.id) continue;
    next = withItems(made.data, made.id, l.items);
    listsAdded += 1;
  }
  const idOf = name => { const l = name && (next.checklists || []).find(x => x.type !== 'note' && same(x.name, name)); return l ? l.id : ''; };
  let plansSet = 0;
  const habits = cleanHabits(next.habits).map(h => {
    const p = plans.find(x => same(x.habit, h.name));
    if (!p) return h;
    plansSet += 1;
    return { ...h, plan: p.days.map(idOf) };
  });
  return { data: plansSet ? { ...next, habits: cleanHabits(habits) } : next, listsAdded, listsReplaced, plansSet };
}
