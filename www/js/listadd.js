// Adding to a checklist from the add bar, anywhere in the app (and the home-screen widget):
//   "+groceries milk, eggs"           the + word names the list (loosely: "+groc" is enough); a new name makes a new list
//   "add milk, eggs to the groceries list"   plain words, but only for a list that already exists
// Returns { listId, name, items } or null when the text is an ordinary task.
import { splitItems } from './checklists.js';

const norm = s => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
const PLUS = /(^|\s)\+([\p{L}\p{N}_-]+)/u;
const PHRASE = /^(?:add |put )?(.+?)\s+(?:to|on|onto|in|into)\s+(?:the |my )?(.+?)\s*$/i;

/** The list a typed name points to: same name, then one starting with it, then one containing it. */
function findList(lists, name) {
  const n = norm(name);
  if (!n) return null;
  return lists.find(l => norm(l.name) === n) || lists.find(l => norm(l.name).startsWith(n)) || lists.find(l => norm(l.name).includes(n)) || null;
}

/** An existing list named exactly this (an optional trailing "list" ignored). */
function exactList(lists, name) {
  const n = norm(name), bare = norm(String(name).replace(/\s+list$/i, ''));
  return lists.find(l => norm(l.name) === n || norm(l.name) === bare) || null;
}

export function listAddOf(text, checklists = []) {
  const s = String(text || '').trim();
  if (!s) return null;
  // Ordinary lists before templates: "+groceries" means this week's list, not the template it came from.
  const lists = checklists.filter(l => l.type !== 'note' && !l.template).concat(checklists.filter(l => l.type !== 'note' && l.template));
  const m = s.match(PLUS);
  if (m) {
    const rest = (s.slice(0, m.index) + ' ' + s.slice(m.index + m[0].length)).trim();
    const l = findList(lists, m[2]);
    return { listId: l ? l.id : null, name: l ? l.name : m[2].replace(/[-_]/g, ' '), items: splitItems(rest) };
  }
  const p = s.match(PHRASE);
  const l = p && exactList(lists, p[2]);
  return l ? { listId: l.id, name: l.name, items: splitItems(p[1]) } : null;
}
