// Files attached to a task or to one of its steps (a tailored resume, a brief). Claude Code encrypts each file with
// the inbox key and puts it in a second secret gist (so checking the inbox never downloads them); the task keeps only
// a small description. The phone fetches a file the first time it is opened. Pure, apart from Web Crypto.
import { importKey } from './inbox.js';

export const MAX_FILES = 10;
export const MAX_BYTES = 5 * 1024 * 1024;
const NAME_MAX = 120, STEP_MAX = 40;
const ID_RE = /^[a-z0-9]{6,12}-[a-z0-9]{4,12}$/;
const USER_RE = /^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/;
const GIST_RE = /^[0-9a-f]{20,40}$/;
const BLOB_RE = /^([a-z0-9]{6,12}-[a-z0-9]{4,12})\.otn$/;
const DAY_MS = 86400000;

const TYPES = {
  pdf: 'application/pdf', doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  txt: 'text/plain', md: 'text/plain', csv: 'text/csv', html: 'text/html', json: 'application/json',
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', zip: 'application/zip',
};
const extOf = name => (/\.([A-Za-z0-9]{1,5})$/.exec(name) || ['', ''])[1].toLowerCase();

/** The type a file is opened as, from its name only. */
export const typeOf = name => TYPES[extOf(name)] || 'application/octet-stream';

/** A name that is safe to show and to save under: no folders, no control characters. */
export const safeName = v => String(v ?? '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX);

/** Validate one untrusted file description, or null. */
export function cleanFile(f) {
  if (!f || typeof f !== 'object') return null;
  const id = String(f.id || ''), name = safeName(f.name), user = String(f.user || ''), gist = String(f.gist || '');
  if (!ID_RE.test(id) || !name || !USER_RE.test(user) || !GIST_RE.test(gist)) return null;
  const n = Math.round(Number(f.size));
  return { id, name, type: typeOf(name), size: Number.isFinite(n) ? Math.min(MAX_BYTES, Math.max(0, n)) : 0,
    step: typeof f.step === 'string' ? f.step.slice(0, STEP_MAX) : '', user, gist };
}

/** A task's files: valid, no repeats, at most MAX_FILES. With stepIds, a link to a step the task lacks is dropped. */
export function cleanFiles(v, stepIds = null) {
  const seen = new Set();
  const ok = new Set(stepIds || []);
  return (Array.isArray(v) ? v : []).map(cleanFile)
    .filter(f => f && !seen.has(f.id) && seen.add(f.id))
    .slice(0, MAX_FILES)
    .map(f => (stepIds && f.step && !ok.has(f.step) ? { ...f, step: '' } : f));
}

/** Files from a tasks file name their step by number (1 = the first step). */
export const fromImport = (files, steps) => cleanFiles((Array.isArray(files) ? files : []).map(f => {
  const i = Number(f && f.step);
  return { ...f, step: Number.isInteger(i) && i >= 1 && i <= steps.length ? steps[i - 1].id : '' };
}));

/** The task's own files (no stepId), or the files of one step. */
export const filesFor = (t, stepId = '') => (Array.isArray(t && t.files) ? t.files : []).filter(f => (f.step || '') === stepId);

export const blobName = id => `${id}.otn`;
export const rawUrl = f => `https://gist.githubusercontent.com/${f.user}/${f.gist}/raw/${blobName(f.id)}`;

/** "<time in base 36>-<random>": unique, and says when it was uploaded. */
export const newFileId = (now = Date.now()) => `${now.toString(36)}-${Array.from(crypto.getRandomValues(new Uint8Array(6)), b => (b % 36).toString(36)).join('')}`;
export const fileAt = id => parseInt(String(id).split('-')[0], 36) || 0;

/** Blob files in the files gist that no task in the snapshot uses, uploaded well before the snapshot was taken. */
export function staleBlobs(names, snap, margin = DAY_MS) {
  const used = new Set((snap.tasks || []).flatMap(t => (Array.isArray(t.files) ? t.files : []).map(f => f.id)));
  return names.filter(n => { const m = BLOB_RE.exec(n); return m && !used.has(m[1]) && fileAt(m[1]) < snap.at - margin; });
}

export const fmtSize = b => (b < 1024 ? `${b} B` : b < 1024 * 1024 ? `${Math.round(b / 1024)} KB` : `${Math.round(b / 104857.6) / 10} MB`);

// Base64url in chunks: a spread over megabytes of bytes would overflow the stack.
const CHUNK = 0x8000;
export function bytesToB64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += CHUNK) s += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK));
  return btoa(s);
}
export const b64ToBytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));

/** Encrypt a file's bytes for the gist: JSON text { v, iv, ct } with standard base64. */
export async function sealBytes(bytes, key) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await importKey(key), bytes));
  return JSON.stringify({ v: 1, iv: bytesToB64(iv), ct: bytesToB64(ct) });
}

/** Gist text → the file's bytes. Throws if it is not a sealed file or the key is wrong. */
export async function openBytes(text, key) {
  let item;
  try { item = JSON.parse(text); } catch (e) { throw new Error('That is not a file from Claude Code.'); }
  if (!item || item.v !== 1 || typeof item.iv !== 'string' || typeof item.ct !== 'string') throw new Error('That is not a file from Claude Code.');
  return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64ToBytes(item.iv) }, await importKey(key), b64ToBytes(item.ct)));
}
