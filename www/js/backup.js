// Export / import a JSON backup.
import { plugin } from './native.js';
import { iso } from './dates.js';
import { normalize } from './store.js';
import { newTask, upsertTask, uid } from './tasks.js';
import { parseExtras } from './inboxextras.js';
import { fromImport } from './files.js';

/** The format Claude (or anything else) produces to add tasks without touching the rest. */
export const TASKS_FORMAT = 'one-thing-now-tasks';
const MAX_IMPORT = 100;

export async function exportBackup(data) {
  const name = `tasks-backup-${iso(new Date())}.json`;
  const json = JSON.stringify({ ...data, settings: { ...data.settings, aiKey: '', inboxCode: '', syncToken: '' } }, null, 1);
  const fs = plugin('Filesystem'), share = plugin('Share');
  if (fs && share) {
    const { uri } = await fs.writeFile({ path: name, data: json, directory: 'CACHE', encoding: 'utf8' });
    await share.share({ title: 'Tasks backup', files: [uri] });
    return 'Choose where to keep the backup (Drive, email, Files).';
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
  a.download = name; a.click();
  return 'Backup downloaded.';
}

const stripFence = text => String(text).trim().replace(/^```[a-z]*\s*/i, '').replace(/\s*```$/, '');

/** Step minutes from a file: 0 means a quick step; anything else is 2-60; missing or junk is 15. */
const importEst = v => {
  const n = Math.round(Number(v));
  if (v === null || v === undefined || v === '' || !Number.isFinite(n)) return 15;
  return n <= 0 ? 0 : Math.min(60, Math.max(2, n));
};

/** Fill in what a hand-written or generated task leaves out, then validate it like stored data. */
function fromGenerated(raw) {
  const t = raw && typeof raw === 'object' ? raw : {};
  const due = typeof t.due === 'string' ? t.due : '';
  const steps = (Array.isArray(t.steps) ? t.steps : []).map(s => ({ id: uid(), text: String((s && s.text) || '').trim(), est: importEst(s && (s.est ?? s.minutes)), done: false, actual: null }));
  return newTask({
    title: String(t.title || '').trim(), list: String(t.list || '').trim() || 'Inbox',
    tags: (Array.isArray(t.tags) ? t.tags : []).map(x => String(x).toLowerCase().replace(/[^\p{L}\p{N}_-]/gu, '')).filter(Boolean).slice(0, 5),
    due, time: typeof t.time === 'string' ? t.time : '', stakes: [1, 2, 3].includes(t.stakes) ? t.stakes : 2, anxious: t.anxious === true,
    notes: typeof t.notes === 'string' ? t.notes : '', remind: due ? (t.time ? 'at' : 'morning') : 'none', steps,
    files: fromImport(t.files, steps),
  });
}

/** Which list each task asked for by name ("checklist": "Groceries"), attached once the lists are in. */
const listLinks = raw => raw
  .filter(t => t && typeof t.title === 'string' && t.title.trim() && typeof t.checklist === 'string' && t.checklist.trim())
  .map(t => ({ title: t.title.trim().slice(0, 200), checklist: t.checklist.trim().slice(0, 60) }));

/**
 * Read an import: a full backup ({ kind: 'backup', data, tasks }) or a tasks file / pasted list
 * ({ kind: 'tasks', tasks }). Throws a readable Error otherwise.
 */
export function parseImport(text) {
  let raw;
  try { raw = JSON.parse(stripFence(text)); } catch (e) { throw new Error('That is not a Tasks file (not JSON).'); }
  const list = Array.isArray(raw) ? raw : raw && Array.isArray(raw.tasks) ? raw.tasks : null;
  if (!list) throw new Error('That file has no tasks in it.');
  const isBackup = !Array.isArray(raw) && raw.format !== TASKS_FORMAT && (raw.settings || raw.version) && list.every(t => t && t.id);
  if (isBackup) { const data = normalize(raw); return { kind: 'backup', data, tasks: data.tasks }; }
  const tasks = normalize({ tasks: list.slice(0, MAX_IMPORT).map(fromGenerated) }).tasks.filter(t => t.title && t.title !== 'Untitled');
  const { lists, plans } = parseExtras(Array.isArray(raw) ? {} : raw);
  if (!tasks.length && !lists.length && !plans.length) throw new Error('That file has no tasks in it.');
  return { kind: 'tasks', tasks, lists, plans, links: listLinks(list.slice(0, MAX_IMPORT)) };
}

/** Kept for full-backup callers. */
export function parseBackup(text) {
  const r = parseImport(text);
  if (r.kind !== 'backup') throw new Error('That file is a task list, not a full backup.');
  return r.data;
}

/** Add tasks to what is there. Skips ids already present and open tasks with the same title (a second import). */
export function mergeTasks(data, tasks) {
  const ids = new Set(data.tasks.map(t => t.id));
  const titles = new Set(data.tasks.filter(t => !t.done).map(t => t.title.trim().toLowerCase()));
  const added = tasks.filter(t => !ids.has(t.id) && !titles.has(t.title.trim().toLowerCase()));
  return { data: added.reduce(upsertTask, data), added, skipped: tasks.length - added.length };
}
