// Inbox from Claude Code: tasks sent from the computer arrive through a secret GitHub gist.
// The computer encrypts each batch (AES-GCM); only this phone, holding the key from the setup code, can read it.
// The gist id and key never leave the phone's settings (left out of backups).
import { parseImport } from './backup.js';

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

const importKey = key => crypto.subtle.importKey('raw', fromB64(key), 'AES-GCM', false, ['encrypt', 'decrypt']);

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

/**
 * Decrypt and parse the new items. Bad items (wrong key, broken JSON) are reported and skipped, never retried.
 * Returns { tasks, ids, errors }.
 */
export async function unpack(items, key) {
  const out = { tasks: [], ids: [], errors: 0 };
  for (const item of items) {
    out.ids.push(item.id);
    try { out.tasks.push(...parseImport(await open(item, key)).tasks); } catch (e) { console.error('inbox item skipped', item.id, e); out.errors += 1; }
  }
  return out;
}

/** Fetch the gist's inbox file text. `get(url)` returns { status, data }. */
export async function fetchInbox(gist, get) {
  const res = await get(`https://api.github.com/gists/${gist}`);
  if (res.status === 404) throw new Error('Inbox not found. Check the setup code.');
  if (res.status !== 200) throw new Error(`Inbox check failed (${res.status}).`);
  const body = typeof res.data === 'string' ? JSON.parse(res.data) : res.data;
  const file = body && body.files && body.files[GIST_FILE];
  if (!file) return '';
  if (!file.truncated) return file.content || '';
  const raw = await get(file.raw_url);
  return raw.status === 200 ? String(raw.data) : '';
}
