// The phone's half of two-way sync: an encrypted copy of your tasks that Claude Code on the computer can read.
// Same key as the inbox; written to the same secret gist with a gist-only GitHub token kept on the phone.
// Never includes the Gemini key, the setup code or the token.
import { seal, open } from './inbox.js';
import { fingerprint, hashText } from './edits.js';

export const SNAPSHOT_FILE = 'snapshot.json';
export const SNAPSHOT_FORMAT = 'one-thing-now-snapshot';
export const DONE_KEEP_DAYS = 30;
const LOG_KEEP = 30, DAY_MS = 86400000;
const TOKEN_RE = /^(github_pat_[A-Za-z0-9_]{20,255}|ghp_[A-Za-z0-9]{36})$/;

/** A pasted GitHub token, or null if it does not look like one. */
export const parseToken = v => { const s = String(v || '').trim(); return TOKEN_RE.test(s) ? s : null; };

/** What the computer gets to see: open tasks, tasks done in the last month, lists, notes, recent ticks. */
export function snapshotOf(data, now = Date.now()) {
  const since = now - DONE_KEEP_DAYS * DAY_MS;
  const tasks = data.tasks.filter(t => !t.done || Number(t.doneAt) >= since).map(t => ({ ...t, fp: fingerprint(t) }));
  const log = [...data.log].sort((a, b) => (b.at || 0) - (a.at || 0)).slice(0, LOG_KEEP);
  return { format: SNAPSHOT_FORMAT, at: now, tasks, lists: data.lists, checklists: data.checklists || [], log, active: data.active || null };
}

/** True when nothing but the time differs, so there is no need to upload again. */
export const snapshotHash = snap => hashText(JSON.stringify({ ...snap, at: 0 }));
export const sameSnapshot = (a, b) => !!a && !!b && snapshotHash(a) === snapshotHash(b);

export const sealSnapshot = (snap, key) => seal(JSON.stringify(snap), key, 'snapshot', snap.at);

/** Gist file text → the snapshot. Throws if missing, unreadable or not a snapshot. */
export async function openSnapshot(text, key) {
  let item;
  try { item = JSON.parse(text); } catch (e) { throw new Error('No snapshot yet.'); }
  if (!item || typeof item.iv !== 'string' || typeof item.ct !== 'string') throw new Error('No snapshot yet.');
  const snap = JSON.parse(await open(item, key));
  if (!snap || snap.format !== SNAPSHOT_FORMAT || !Array.isArray(snap.tasks)) throw new Error('The snapshot is not in the expected format.');
  return snap;
}
