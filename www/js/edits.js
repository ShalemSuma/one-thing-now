// Edits sent from Claude Code: change, finish, reopen or delete tasks the computer saw in the last snapshot.
// Each edit carries `seen`, the task's fingerprint in that snapshot. If the task changed on the phone since,
// the edit is skipped so nothing you did on the phone is overwritten.
import { completeTask, deleteTask, reopenTask, uid } from './tasks.js';
import { openSteps } from './plan.js';
import { isIsoDate } from './dates.js';
import { cleanPath, withAncestors } from './folders.js';
import { cleanFile, cleanFiles, MAX_FILES } from './files.js';
import { cleanWait, startWaiting } from './waiting.js';

export const EDITS_FORMAT = 'one-thing-now-edits';
const MAX_EDITS = 100, MAX_STEPS = 60;
const OPS = ['update', 'steps', 'done', 'reopen', 'delete', 'attach', 'detach'];
// Adding or removing a file overwrites nothing you did on the phone, so these skip the conflict check.
const FILE_OPS = ['attach', 'detach'];
const FIELDS = {
  title: v => typeof v === 'string' && v.trim() && v.trim().length <= 200,
  notes: v => typeof v === 'string' && v.length <= 5000,
  list: v => typeof v === 'string' && !!cleanPath(v),
  stakes: v => [1, 2, 3].includes(v),
  due: v => v === '' || isIsoDate(v),
  time: v => v === '' || /^([01]\d|2[0-3]):[0-5]\d$/.test(v),
  tags: v => Array.isArray(v) && v.length <= 5 && v.every(x => typeof x === 'string'),
  // Waiting on someone: { on: "Priya", back: "YYYY-MM-DD" } (the check-in day), or null to stop waiting.
  wait: v => v === null || (!!v && typeof v === 'object' && typeof v.on === 'string' && !!v.on.trim() && !!cleanWait(v)),
};

/** FNV-1a: a short, stable hash of a string (not for security). */
export function hashText(text) {
  let h = 0x811c9dc5;
  for (const ch of text) { h ^= ch.codePointAt(0); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, '0');
}

/** A short hash of what a person would see as the task's content. Same on phone and computer. */
// A wait is added only when there is one, so tasks nobody is waiting on keep the fingerprint they always had.
export const fingerprint = t => hashText(JSON.stringify([t.title, t.list, t.tags, t.due, t.time, t.stakes, t.notes, !!t.done, t.repeat, t.checklist,
  (t.steps || []).map(s => [s.id, s.text, s.est, !!s.done]), ...(t.wait ? [[t.wait.on, t.wait.back, t.wait.nudges]] : [])]));

function checkOp(e, n) {
  const bad = msg => { throw new Error(`Edit ${n}: ${msg}`); };
  if (!e || typeof e !== 'object') bad('not an object');
  if (!OPS.includes(e.op)) bad(`unknown op "${e.op}" (use ${OPS.join(', ')})`);
  if (typeof e.id !== 'string' || !e.id || e.id.length > 40) bad('missing task id');
  if (!FILE_OPS.includes(e.op) && (typeof e.seen !== 'string' || !/^[0-9a-f]{8}$/.test(e.seen))) bad('missing seen (the task fingerprint from the snapshot)');
  if (FILE_OPS.includes(e.op) && (!Array.isArray(e.files) || !e.files.length || e.files.length > MAX_FILES)) bad(`files must be a list of 1-${MAX_FILES}`);
  if (e.op === 'attach') e.files.forEach((f, i) => { if (!cleanFile(f)) bad(`file ${i + 1} is not valid`); });
  if (e.op === 'detach') e.files.forEach((f, i) => { if (typeof f !== 'string') bad(`file ${i + 1} must be a file id`); });
  if (e.op === 'update') {
    const set = e.set && typeof e.set === 'object' ? e.set : bad('update needs set');
    const keys = Object.keys(set);
    if (!keys.length) bad('set is empty');
    keys.forEach(k => { if (!FIELDS[k]) bad(`cannot set ${k}`); if (!FIELDS[k](set[k])) bad(`${k} is not valid`); });
  }
  if (e.op === 'steps') {
    if (!Array.isArray(e.steps) || !e.steps.length || e.steps.length > MAX_STEPS) bad(`steps must be a list of 1-${MAX_STEPS}`);
    e.steps.forEach((s, i) => { if (!s || typeof s.text !== 'string' || !s.text.trim()) bad(`step ${i + 1} needs text`); });
  }
  return e;
}

/** Read an edits file. Throws a readable Error naming the first bad edit. */
export function parseEdits(text) {
  let raw;
  try { raw = JSON.parse(String(text).trim().replace(/^```[a-z]*\s*/i, '').replace(/\s*```$/, '')); } catch (e) { throw new Error('That is not an edits file (not JSON).'); }
  if (!raw || raw.format !== EDITS_FORMAT || !Array.isArray(raw.edits)) throw new Error(`That is not an edits file (format must be "${EDITS_FORMAT}").`);
  if (!raw.edits.length || raw.edits.length > MAX_EDITS) throw new Error(`An edits file holds 1-${MAX_EDITS} edits.`);
  return raw.edits.map((e, i) => checkOp(e, i + 1));
}

/** Step minutes like an import: 0 is a quick step, else 2-60; missing is 15. */
const stepEst = v => { const n = Math.round(Number(v)); return v == null || v === '' || !Number.isFinite(n) ? 15 : n <= 0 ? 0 : Math.min(60, Math.max(2, n)); };
const cleanTag = x => x.toLowerCase().replace(/[^\p{L}\p{N}_-]/gu, '');

function updated(t, set) {
  const v = k => (k in set ? (typeof set[k] === 'string' ? set[k].trim() : set[k]) : t[k]);
  const due = v('due'), time = due ? v('time') : '';
  const dated = 'due' in set || 'time' in set;
  return { ...t, title: v('title'), notes: v('notes'), list: 'list' in set ? cleanPath(set.list) : t.list, stakes: v('stakes'), due, time,
    tags: 'tags' in set ? [...new Set(set.tags.map(cleanTag).filter(Boolean))] : t.tags,
    remind: dated ? (time ? 'at' : due ? 'morning' : 'none') : t.remind, noDeadline: due ? false : t.noDeadline };
}

function withSteps(t, steps) {
  const old = new Map(t.steps.map(s => [s.id, s]));
  return { ...t, steps: steps.map(s => {
    const prev = typeof s.id === 'string' && old.get(s.id);
    return { id: prev ? prev.id : uid(), text: s.text.trim().slice(0, 200), est: stepEst(s.est), done: s.done === true, actual: prev ? prev.actual : null };
  }) };
}

const replace = (data, t) => ({ ...data, tasks: data.tasks.map(x => (x.id === t.id ? t : x)), lists: data.lists.includes(t.list) ? data.lists : withAncestors([...data.lists, t.list]) });

/** One edit on a task that passed the conflict check. Returns new data, or a reason string to skip. */
function applyOne(data, t, e, now) {
  switch (e.op) {
    case 'update': {
      const { wait, ...rest } = e.set;
      const next = Object.keys(rest).length ? replace(data, updated(t, rest)) : data;
      if (!('wait' in e.set)) return next;
      if (!wait) return { ...next, tasks: next.tasks.map(x => (x.id === t.id ? { ...x, wait: null } : x)) };
      return t.done ? 'task is done (reopen it first)' : startWaiting(next, t.id, wait.on, wait.back, new Date(now));
    }
    case 'steps': {
      const next = withSteps(t, e.steps);
      return !t.done && !openSteps(next).length ? 'no open step left (use done)' : replace(data, next);
    }
    case 'attach': return replace(data, { ...t, files: cleanFiles([...(t.files || []).filter(f => !e.files.some(n => n.id === f.id)), ...e.files], t.steps.map(s => s.id)) });
    case 'detach': return replace(data, { ...t, files: (t.files || []).filter(f => !e.files.includes(f.id)) });
    case 'done': return t.done ? 'already done' : completeTask(data, t.id, now);
    case 'reopen': return t.done ? reopenTask(data, t.id) : 'already open';
    default: return deleteTask(data, t.id);
  }
}

/**
 * Apply edits in order. Returns { data, applied, skipped: [{ id, op, reason }] }.
 * An edit is applied only if the task still matches what the computer saw (or what an earlier edit in this batch left).
 */
export function applyEdits(data, edits, now = Date.now()) {
  const ours = new Map(); // id → { seen: Set of accepted fingerprints, last: fingerprint our edit produced }
  const skipped = [], applied = [];
  let out = data;
  for (const e of edits) {
    const t = out.tasks.find(x => x.id === e.id);
    const skip = reason => skipped.push({ id: e.id, op: e.op, reason });
    if (!t) { skip('not found'); continue; }
    const cur = fingerprint(t), mine = ours.get(e.id);
    const fresh = FILE_OPS.includes(e.op) || e.seen === cur || (mine && mine.last === cur && mine.seen.has(e.seen));
    if (!fresh) { skip('changed on the phone'); continue; }
    const next = applyOne(out, t, e, now);
    if (typeof next === 'string') { skip(next); continue; }
    out = next;
    const after = out.tasks.find(x => x.id === e.id);
    ours.set(e.id, { seen: new Set([...(mine ? mine.seen : []), e.seen, cur]), last: after ? fingerprint(after) : '' });
    applied.push({ id: e.id, op: e.op });
  }
  return { data: out, applied, skipped };
}
