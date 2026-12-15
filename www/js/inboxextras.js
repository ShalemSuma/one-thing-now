// What a tasks file from Claude Code can carry besides tasks: new lists, and which list a habit follows on each day.
//   "lists":      [{ "name": "Day A", "items": ["Squat ×3", { "text": "Flat, Borella", "url": "https://…" }],
//                    "section": "Exercise", "replace": false, "sync": false }]
//   "habitPlans": [{ "habit": "Do a set", "days": { "mon": "Day A", "tue": "Day B" } }]
//   a task may say "checklist": "Day A" to have that list attached (see linkLists).
// Lists that already exist (same name, any case) are kept as they are, unless sent with "replace": true, which swaps
// their items (the list keeps its id, so habits that follow it still do), or "sync": true, which makes the list match
// the items sent while keeping the tick (and id) of every item that was already there (same link, or same words).
// Habits and lists are matched by name.
import { addList, setSection, cleanUrl, cleanAdded, MAX_ITEMS } from './checklists.js';
import { iso, startOfDay } from './dates.js';
import { uid } from './tasks.js';
import { cleanHabits } from './habits.js';

const MAX_LISTS = 20, MAX_PLANS = 10, NAME_MAX = 60, ITEM_MAX = 120, SECTION_MAX = 40;
const DAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const same = (a, b) => a.toLowerCase() === b.toLowerCase();

// An item may say when it was first found ("added": a date or an ISO time); without one it is dated the day it arrives.
const parseItem = i => {
  if (typeof i === 'string') return { text: str(i, ITEM_MAX), url: '' };
  const added = cleanAdded(i && i.added);
  return { text: str(i && i.text, ITEM_MAX), url: cleanUrl(i && i.url), ...(added ? { added } : {}) };
};

/** Validate the extras of an untrusted tasks file. */
export function parseExtras(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const lists = (Array.isArray(r.lists) ? r.lists : []).slice(0, MAX_LISTS)
    .map(l => ({
      name: str(l && l.name, NAME_MAX), replace: !!(l && l.replace === true),
      items: (Array.isArray(l && l.items) ? l.items : []).map(parseItem).filter(i => i.text).slice(0, MAX_ITEMS),
      ...(l && l.sync === true ? { sync: true } : {}),
      ...(str(l && l.section, SECTION_MAX) ? { section: str(l.section, SECTION_MAX) } : {}),
    }))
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

const fresh = (today) => ({ text, url, added }) => ({ id: uid(), text, done: false, ...(url ? { url } : {}), added: added || today });

/** The item already on the list that a sent item stands for: same link, or (without links) the same words. */
const keeper = (old, sent) => old.find(o => (sent.url ? o.url === sent.url : !o.url && same(o.text, sent.text)));

/** Items already there keep their tick, id and date (a date is filled in only where there was none). */
const synced = (old, sent, today) => sent.map(s => {
  const o = keeper(old, s);
  return o ? { ...o, text: s.text, ...(s.url ? { url: s.url } : {}), added: o.added || s.added || today } : fresh(today)(s);
});

const withItems = (data, id, items) => ({ ...data, checklists: data.checklists.map(x => (x.id === id ? { ...x, items } : x)) });

function placeList(data, l, today) {
  const there = (data.checklists || []).find(x => x.type !== 'note' && same(x.name, l.name));
  if (there) {
    const changed = l.sync ? withItems(data, there.id, synced(there.items, l.items, today))
      : l.replace ? withItems(data, there.id, l.items.map(fresh(today))) : null;
    const next = changed && l.section ? setSection(changed, there.id, l.section) : changed;
    return { data: next || data, added: 0, replaced: next ? 1 : 0 };
  }
  const made = addList(data, l.name, 'check');
  if (!made.id) return { data, added: 0, replaced: 0 };
  const filled = withItems(made.data, made.id, l.items.map(fresh(today)));
  return { data: l.section ? setSection(filled, made.id, l.section) : filled, added: 1, replaced: 0 };
}

/** Add the new lists (or swap / sync items), then point each named habit at its lists. Returns { data, listsAdded, listsReplaced, plansSet }. */
export function mergeExtras(data, { lists = [], plans = [] } = {}, now = new Date()) {
  let next = data, listsAdded = 0, listsReplaced = 0;
  const today = iso(startOfDay(now));
  for (const l of lists) {
    const r = placeList(next, l, today);
    next = r.data; listsAdded += r.added; listsReplaced += r.replaced;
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

/**
 * Attach lists to tasks by name, after the lists and tasks are in. `links` is [{ title, checklist }]: each open task
 * with that title (any case) gets the named list. A task sent again (skipped as a duplicate) is linked too.
 * Returns { data, linked }.
 */
export function linkLists(data, links = []) {
  let linked = 0;
  const tasks = data.tasks.map(t => {
    if (t.done) return t;
    const link = links.find(k => same(k.title.trim(), t.title.trim()));
    const l = link && (data.checklists || []).find(x => same(x.name, link.checklist));
    if (!l || t.checklist === l.id) return t;
    linked += 1;
    return { ...t, checklist: l.id };
  });
  return { data: linked ? { ...data, tasks } : data, linked };
}
