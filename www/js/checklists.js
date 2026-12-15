// Lists of items (shopping, packing): stand-alone, or attached to a task. Pure and immutable.
import { uid, newTask, upsertTask } from './tasks.js';
import { iso, addDays, startOfDay, isIsoDate } from './dates.js';
import { shortDay } from './morning.js';

/** The day an item was added: a YYYY-MM-DD, or the day of a full ISO time; '' when missing or junk. */
export const cleanAdded = v => { const d = typeof v === 'string' ? v.slice(0, 10) : ''; return isIsoDate(d) ? d : ''; };
const dayOf = now => iso(startOfDay(now));

/** "Today", "Yesterday", "Thu 10 Dec", or "10 Dec 2025" for another year; '' with no date. */
export function addedLabel(added, now = new Date()) {
  if (!cleanAdded(added)) return '';
  const today = dayOf(now);
  if (added === today) return 'Today';
  if (added === iso(addDays(startOfDay(now), -1))) return 'Yesterday';
  if (added.slice(0, 4) === today.slice(0, 4)) return shortDay(added);
  const [y, , d] = added.split('-');
  return `${Number(d)} ${shortDay(added).split(' ')[2]} ${y}`;
}

export const MAX_ITEMS = 200, MAX_LISTS = 100;
const NAME_MAX = 60, ITEM_MAX = 120;
export const BODY_MAX = 20000;
export const LIST_TYPES = ['check', 'note'];
const SECTION_MAX = 40;

const str = (v, max) => String(v ?? '').trim().slice(0, max);
const URL_MAX = 500;
/** A web link an item can carry (a listing, a product page). Only https; anything else is dropped. */
export const cleanUrl = v => { const u = str(v, URL_MAX); return /^https:\/\/[^\s"'<>]+$/i.test(u) ? u : ''; };
const cleanItem = i => {
  if (!i || typeof i !== 'object' || !str(i.text, ITEM_MAX)) return null;
  const url = cleanUrl(i.url);
  const added = cleanAdded(i.added);
  return { id: str(i.id, 40) || uid(), text: str(i.text, ITEM_MAX), done: !!i.done, ...(url ? { url } : {}), ...(added ? { added } : {}) };
};

/** Validate untrusted lists (storage, a backup). */
export const cleanChecklists = raw => (Array.isArray(raw) ? raw : [])
  .filter(l => l && typeof l === 'object' && l.id).slice(0, MAX_LISTS)
  .map(l => ({ id: str(l.id, 40), name: str(l.name, NAME_MAX) || 'Untitled list', type: l.type === 'note' ? 'note' : 'check',
    items: (Array.isArray(l.items) ? l.items : []).map(cleanItem).filter(Boolean).slice(0, MAX_ITEMS),
    body: typeof l.body === 'string' ? l.body.slice(0, BODY_MAX) : '', ...(l.template ? { template: true } : {}),
    ...(str(typeof l.section === 'string' ? l.section : '', SECTION_MAX) ? { section: str(l.section, SECTION_MAX) } : {}) }));

/** "milk, eggs\nbread" → ['milk', 'eggs', 'bread']. */
export const splitItems = text => String(text ?? '').split(/[,\n]/).map(x => x.trim().slice(0, ITEM_MAX)).filter(Boolean);

export const listOf = (data, id) => (data.checklists || []).find(l => l.id === id) || null;
export const tally = l => (isNote(l) ? { done: 0, total: 0 } : { done: l ? l.items.filter(i => i.done).length : 0, total: l ? l.items.length : 0 });

const mapList = (data, id, fn) => ({ ...data, checklists: (data.checklists || []).map(l => (l.id === id ? fn(l) : l)) });

/** A new list: 'check' (items to tick) or 'note' (free text to keep, nothing to tick). */
export function addList(data, name, type = 'check') {
  const n = str(name, NAME_MAX);
  if (!n || (data.checklists || []).length >= MAX_LISTS) return { data, id: null };
  const id = uid();
  return { data: { ...data, checklists: [...(data.checklists || []), { id, name: n, type: type === 'note' ? 'note' : 'check', items: [], body: '' }] }, id };
}

export const setBody = (data, id, body) => mapList(data, id, l => ({ ...l, body: String(body ?? '').slice(0, BODY_MAX) }));
export const isNote = l => !!l && l.type === 'note';

export const addItems = (data, id, text, now = new Date()) => mapList(data, id, l => ({
  ...l, items: [...l.items, ...splitItems(text).map(t => ({ id: uid(), text: t, done: false, added: dayOf(now) }))].slice(0, MAX_ITEMS),
}));
export const toggleItem = (data, id, itemId) => mapList(data, id, l => ({ ...l, items: l.items.map(i => (i.id === itemId ? { ...i, done: !i.done } : i)) }));
/** Change an item's words (a blank leaves it as it was). */
export const editItem = (data, id, itemId, text) => (str(text, ITEM_MAX)
  ? mapList(data, id, l => ({ ...l, items: l.items.map(i => (i.id === itemId ? { ...i, text: str(text, ITEM_MAX) } : i)) })) : data);
export const removeItem = (data, id, itemId) => mapList(data, id, l => ({ ...l, items: l.items.filter(i => i.id !== itemId) }));
export const clearTicked = (data, id) => mapList(data, id, l => ({ ...l, items: l.items.filter(i => !i.done) }));
export const untickAll = (data, id) => mapList(data, id, l => ({ ...l, items: l.items.map(i => ({ ...i, done: false })) }));
export const renameList = (data, id, name) => (str(name, NAME_MAX) ? mapList(data, id, l => ({ ...l, name: str(name, NAME_MAX) })) : data);

/** Delete a list; tasks that had it attached simply lose the link. */
export const deleteList = (data, id) => ({
  ...data,
  checklists: (data.checklists || []).filter(l => l.id !== id),
  tasks: data.tasks.map(t => (t.checklist === id ? { ...t, checklist: '' } : t)),
});

/** Attach a list to a task (or detach with ''). An unknown id detaches. */
export const attachList = (data, taskId, id) => {
  const ok = id && listOf(data, id) ? id : '';
  return { ...data, tasks: data.tasks.map(t => (t.id === taskId ? { ...t, checklist: ok } : t)) };
};

export const tasksWith = (data, id) => data.tasks.filter(t => t.checklist === id && !t.done);

/** Keep a list as a template (or stop): something like a packing list you start fresh each time. */
export const setTemplate = (data, id, on) => mapList(data, id, l => {
  const { template, ...rest } = l;
  return on ? { ...rest, template: true } : rest;
});

/** A fresh copy of a template, all unticked, with new ids. Returns { data, id }; id is null if there is no such list. */
export function useTemplate(data, id, now = new Date()) {
  const t = listOf(data, id);
  if (!t || (data.checklists || []).length >= MAX_LISTS) return { data, id: null };
  const { template, ...rest } = t;
  const copy = { ...rest, id: uid(), items: t.items.map(i => ({ id: uid(), text: i.text, done: false, added: dayOf(now) })) };
  return { data: { ...data, checklists: [...data.checklists, copy] }, id: copy.id };
}

/**
 * Turn an item into a task and take it off the list. The task goes in the same folder as the task the list
 * belongs to, or the Inbox. Returns { data, taskId }; taskId is null if the item is not there.
 */
export function itemToTask(data, id, itemId) {
  const l = listOf(data, id), item = l && l.items.find(i => i.id === itemId);
  if (!item) return { data, taskId: null };
  const owner = data.tasks.find(t => t.checklist === id);
  const t = newTask({ title: item.text, list: owner ? owner.list : 'Inbox' });
  return { data: removeItem(upsertTask(data, t), id, itemId), taskId: t.id };
}

// Sections: a named, folding group on the Lists tab.
const same = (a, b) => a.toLowerCase() === b.toLowerCase();
const without = (l, key) => { const { [key]: _, ...rest } = l; return rest; };

/** Section names in order of first use. */
export const sectionsOf = lists => lists.reduce((out, l) => (l.section && !out.some(x => same(x, l.section)) ? [...out, l.section] : out), []);

/** The spelling an existing section already uses, so "exercise" joins "Exercise". */
const spelling = (lists, name) => sectionsOf(lists).find(x => same(x, name)) || name;

/** Put a list in a section; an empty name takes it out. */
export function setSection(data, id, name) {
  const n = str(name, SECTION_MAX), others = (data.checklists || []).filter(l => l.id !== id);
  return mapList(data, id, l => (n ? { ...l, section: spelling(others, n) } : without(l, 'section')));
}

/** Rename a section (every list in it). An empty name ungroups them; an existing name merges the two. */
export function renameSection(data, from, to) {
  const n = str(to, SECTION_MAX), lists = data.checklists || [];
  const target = n && spelling(lists.filter(l => !l.section || !same(l.section, from)), n);
  return { ...data, checklists: lists.map(l => (l.section && same(l.section, from) ? (target ? { ...l, section: target } : without(l, 'section')) : l)) };
}

