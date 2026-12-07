// Folders inside folders: a task's list is a path such as "Work/Verite/Pensions".
// Each top folder has its own colour (folderColour); the folders inside it take shades of it (toneOf).
export const SEP = '/';
export const MAX_DEPTH = 4;
const PART_MAX = 40;
const INBOX = 'Inbox';

/** " Work / Verite //x " → "Work/Verite/x": trimmed parts, no empty ones, at most MAX_DEPTH deep. */
export const cleanPath = v => String(v ?? '').split(SEP).map(p => p.trim().slice(0, PART_MAX).trim()).filter(Boolean).slice(0, MAX_DEPTH).join(SEP);

export const parts = path => (path ? path.split(SEP) : []);
export const leaf = path => parts(path).slice(-1)[0] || '';
export const parentOf = path => parts(path).slice(0, -1).join(SEP);
export const pathLabel = path => parts(path).join(' › ');

/** Is a task in this list inside `folder` (the folder itself or any folder within it)? */
export const inFolder = (list, folder) => list === folder || String(list).startsWith(folder + SEP);

/** Every folder's parents are folders too. Keeps the order, parents first. */
export function withAncestors(lists) {
  const out = [];
  for (const l of lists) {
    const p = parts(l);
    p.forEach((_, i) => { const a = p.slice(0, i + 1).join(SEP); if (!out.includes(a)) out.push(a); });
  }
  return out;
}

/**
 * The folders as a tree, flattened for display: [{ path, name, depth, hasKids, count }], parents before children,
 * siblings in the order they were made. The Inbox is left out (it has its own place). count: open tasks inside.
 */
export function folderTree(data) {
  const lists = withAncestors(data.lists).filter(l => l !== INBOX);
  const open = data.tasks.filter(t => !t.done);
  const kids = p => lists.filter(l => parentOf(l) === p);
  const walk = (p, depth) => kids(p).flatMap(path => [
    { path, name: leaf(path), depth, hasKids: kids(path).length > 0, count: open.filter(t => inFolder(t.list, path)).length },
    ...walk(path, depth + 1),
  ]);
  return walk('', 0);
}

const sameName = (a, b) => a.toLowerCase() === b.toLowerCase();
const taken = (lists, path) => lists.some(l => sameName(l, path));

/** Make a folder inside `parent` ('' for the top). Returns { data, path } or { error }. */
export function addFolder(data, parent, name) {
  const n = cleanPath(String(name || '').replace(/\//g, ' '));
  if (!n) return { error: 'Give the folder a name.' };
  if (parent === INBOX) return { error: 'The Inbox cannot hold folders.' };
  if (parts(parent).length >= MAX_DEPTH) return { error: `Folders go ${MAX_DEPTH} deep at most.` };
  const path = parent ? `${parent}${SEP}${n}` : n;
  if (taken(data.lists, path)) return { error: `"${n}" is already there.` };
  return { data: { ...data, lists: [...data.lists, path] }, path };
}

const moved = (list, from, to) => (inFolder(list, from) ? to + list.slice(from.length) : list);

/** Rename a folder; its subfolders and tasks follow. Returns { data, path } or { error }. */
export function renameFolder(data, path, name) {
  if (path === INBOX) return { error: 'The Inbox keeps its name.' };
  const n = cleanPath(String(name || '').replace(/\//g, ' '));
  if (!n) return { error: 'Give the folder a name.' };
  const parent = parentOf(path), to = parent ? `${parent}${SEP}${n}` : n;
  if (to === path) return { data, path };
  if (taken(data.lists.filter(l => !inFolder(l, path)), to)) return { error: `"${n}" is already there.` };
  return {
    data: { ...data, lists: data.lists.map(l => moved(l, path, to)), tasks: data.tasks.map(t => (inFolder(t.list, path) ? { ...t, list: moved(t.list, path, to) } : t)) },
    path: to,
  };
}

/** Delete a folder and the folders inside it. Their tasks move up to the parent (the Inbox for a top folder). */
export function deleteFolder(data, path) {
  if (path === INBOX || !path) return data;
  const home = parentOf(path) || INBOX;
  return {
    ...data,
    lists: data.lists.filter(l => !inFolder(l, path)),
    tasks: data.tasks.map(t => (inFolder(t.list, path) ? { ...t, list: home } : t)),
  };
}

/**
 * What a typed folder (~verite) means: an exact path, else the first folder with that name, else a new
 * top-level folder of that name.
 */
export function findFolder(lists, typed) {
  const want = cleanPath(typed);
  if (!want) return '';
  return lists.find(l => sameName(l, want)) || lists.find(l => sameName(leaf(l), want)) || want;
}

/** A short name for chips and rows: the folder and the one it is in ("Verite › Pensions"). */
export const shortLabel = path => parts(path).slice(-2).join(' › ');

export const TONES = 3;

/**
 * Which shade of its colour a folder gets: 0 for top folders (and the Inbox), 1..TONES for the folders
 * inside a top folder, in the order they were made. Folders deeper down take their parent's shade.
 */
export function toneOf(lists, path) {
  const p = parts(path);
  if (p.length < 2) return 0;
  const sub = p.slice(0, 2).join(SEP), top = p[0];
  const siblings = withAncestors([...lists, sub]).filter(l => parentOf(l) === top);
  return (siblings.indexOf(sub) % TONES) + 1;
}

export const COLOURS = 6;

/** Which colour a task's folder wears: 1..COLOURS by its top folder, in the order they were made; 0 for the Inbox. */
export function folderColour(lists, path) {
  const top = parts(path)[0] || INBOX;
  if (top === INBOX) return 0;
  const tops = withAncestors([...(lists || []), top]).filter(l => l !== INBOX && !parentOf(l));
  return (tops.indexOf(top) % COLOURS) + 1;
}

const OLD_TOPS = ['Work', 'Personal'];
const lift = path => { const p = parts(path); return p.length > 1 && OLD_TOPS.includes(p[0]) ? p.slice(1).join(SEP) : path; };

/**
 * One-time move away from the Work and Personal top folders: their folders become top folders
 * ("Work/Verite" → "Verite"). Work or Personal itself stays only while a task sits right in it.
 * The old Work folders come first, so they keep the first colour (work's old teal).
 */
export function liftKindFolders(lists, tasks) {
  const direct = new Set(tasks.map(t => t.list));
  const keep = l => !OLD_TOPS.includes(l) || direct.has(l);
  const fromWork = l => inFolder(l, 'Work') && l !== 'Work';
  const ordered = [...lists.filter(fromWork), ...lists.filter(l => !fromWork(l))].filter(keep).map(lift);
  return { lists: [...new Set(ordered)], tasks: tasks.map(t => ({ ...t, list: lift(t.list) })) };
}

/**
 * The folders for the side menu: active ones (with open tasks, or brand new and still empty) as a tree, and
 * finished ones (every task in them done) apart, most recently finished first, so done work does not pile up
 * in the menu. A finished folder comes back as soon as it gets an open task.
 */
export function splitFolders(data) {
  const tree = folderTree(data);
  const inside = path => data.tasks.filter(t => inFolder(t.list, path));
  const isFinished = f => f.count === 0 && inside(f.path).length > 0;
  const active = tree.filter(f => !isFinished(f));
  const lastDone = path => Math.max(0, ...inside(path).map(t => t.doneAt || 0));
  return {
    active: active.map(f => ({ ...f, hasKids: active.some(k => parentOf(k.path) === f.path) })),
    finished: tree.filter(f => isFinished(f) && !tree.some(p => p.path === parentOf(f.path) && isFinished(p))) // a finished folder holds its finished subfolders
      .map(f => ({ ...f, done: inside(f.path).length })).sort((a, b) => lastDone(b.path) - lastDone(a.path)),
  };
}

const byWhen = (a, b) => (a.due || '9999').localeCompare(b.due || '9999') || (a.time || '99').localeCompare(b.time || '99') || (b.stakes || 2) - (a.stakes || 2);

/** The tasks grouped by top folder: [{ path, tasks }], the Inbox first, then folders in the order they were made. */
export function byTopFolder(tasks, lists) {
  const top = t => parts(t.list)[0] || INBOX;
  const order = [...new Set([INBOX, ...lists.map(l => parts(l)[0]).filter(Boolean), ...tasks.map(top)])];
  return order.map(path => ({ path, tasks: tasks.filter(t => top(t) === path).sort(byWhen) })).filter(g => g.tasks.length);
}
