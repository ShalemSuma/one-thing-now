// Inbox from Claude Code: tasks sent from the computer arrive through a secret GitHub gist.
// The computer encrypts each batch (AES-GCM); only this phone, holding the key from the setup code, can read it.
// The gist id and key never leave the phone's settings (left out of backups).
import { parseImport } from './backup.js';
import { parseEdits, EDITS_FORMAT } from './edits.js';

export const GIST_FILE = 'inbox.json';
const CODE_RE = /^otn1:([0-9a-f]{20,40}):([A-Za-z0-9_-]{43})$/;
const MAX_SEEN = 300;

/** "otn1:<gist id>:<base64url key>" → { gist, key } or null. */
export function parseSetup(code) {
  const m = CODE_RE.exec(String(code || '').trim());
  return m ? { gist: m[1], key: m[2] } : null;
}

const b64 = {
  enc: bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''),
  dec: s => Uint8Array.from(atob(String(s).replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((String(s).length + 3) % 4)), c => c.charCodeAt(0)),
};
export const toB64 = b64.enc, fromB64 = b64.dec;

export const importKey = key => crypto.subtle.importKey('raw', fromB64(key), 'AES-GCM', false, ['encrypt', 'decrypt']);

/** Encrypt one batch of tasks JSON. Used by the computer-side script and by tests. */
export async function seal(text, key, id, at = Date.now()) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await importKey(key), new TextEncoder().encode(text)));
  return { id, at, iv: toB64(iv), ct: toB64(ct) };
}

export async function open(item, key) {
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(item.iv) }, await importKey(key), fromB64(item.ct));
  return new TextDecoder().decode(pt);
}

const validItem = x => x && typeof x.id === 'string' && x.id.length <= 64 && typeof x.iv === 'string' && typeof x.ct === 'string';

/** Untrusted gist file content → the items not yet imported, oldest first. */
export function newItems(content, seen) {
  let raw;
  try { raw = JSON.parse(content); } catch (e) { return []; }
  const items = raw && Array.isArray(raw.items) ? raw.items.filter(validItem) : [];
  const done = new Set(seen || []);
  return items.filter(x => !done.has(x.id)).sort((a, b) => (Number(a.at) || 0) - (Number(b.at) || 0));
}

export const remember = (seen, ids) => [...(seen || []), ...ids].slice(-MAX_SEEN);

const isEdits = text => { try { return JSON.parse(text).format === EDITS_FORMAT; } catch (e) { return false; } };

/**
 * Decrypt and parse the new items: new tasks, or edits to existing ones.
 * Bad items (wrong key, broken JSON) are reported and skipped, never retried.
 * Returns { tasks, edits, extras: { lists, plans, links }, ids, errors }.
 */
export async function unpack(items, key) {
  const out = { tasks: [], edits: [], extras: { lists: [], plans: [], links: [] }, ids: [], errors: 0 };
  for (const item of items) {
    out.ids.push(item.id);
    try {
      const text = await open(item, key);
      if (isEdits(text)) out.edits.push(...parseEdits(text));
      else {
        const r = parseImport(text);
        out.tasks.push(...r.tasks);
        out.extras = { lists: [...out.extras.lists, ...(r.lists || [])], plans: [...out.extras.plans, ...(r.plans || [])], links: [...out.extras.links, ...(r.links || [])] };
      }
    } catch (e) { console.error('inbox item skipped', item.id, e); out.errors += 1; }
  }
  return out;
}

/** Fetch the gist's inbox file text. `get(url)` returns { status, data }. */
export const fetchInbox = (gist, get) => fetchGistFile(gist, get, GIST_FILE);

/** Fetch one file of the gist, following GitHub's truncation of large files. */
export async function fetchGistFile(gist, get, name) {
  const res = await get(`https://api.github.com/gists/${gist}`);
  if (res.status === 404) throw new Error('Inbox not found. Check the setup code.');
  if (res.status !== 200) throw new Error(`Inbox check failed (${res.status}).`);
  const body = typeof res.data === 'string' ? JSON.parse(res.data) : res.data;
  const file = body && body.files && body.files[name];
  if (!file) return '';
  if (!file.truncated) return file.content || '';
  const raw = await get(file.raw_url);
  return raw.status === 200 ? String(raw.data) : '';
}

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/** The snack after a check. Empty when there is nothing to say (unless `loud`, from the Settings button). */
export function summary({ added, applied, skipped, errors, lists = 0, updated = 0, plans = 0, loud = false }) {
  const did = [added && `added ${plural(added, 'task', 'tasks')}`, lists && `${added ? '' : 'added '}${plural(lists, 'list', 'lists')}`, updated && `updated ${plural(updated, 'list', 'lists')}`, applied && `made ${plural(applied, 'change', 'changes')}`, plans && `set up ${plural(plans, 'habit', 'habits')}`].filter(Boolean);
  const main = did.length ? `${did.join(' and ').replace(/^./, c => c.toUpperCase())} from Claude Code.` : '';
  const notes = [skipped && `${skipped} skipped: you changed those tasks here first.`, errors && `${errors} could not be read; check the setup code.`].filter(Boolean);
  const text = [main, ...notes].filter(Boolean).join(' ');
  return text || (loud ? 'Nothing new from Claude Code.' : '');
}
