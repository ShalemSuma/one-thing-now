// Upload the encrypted snapshot so Claude Code can see your tasks. Only when something changed,
// a little after you stop changing things, when the app goes to the background, and after Claude's edits land.
import { isNative } from './native.js';
import { parseSetup } from './inbox.js';
import { snapshotOf, snapshotHash, sealSnapshot, parseToken, SNAPSHOT_FILE } from './snapshot.js';

const HASH_KEY = 'otn.snap.hash', TIME_KEY = 'otn.snap.at', EDITS_KEY = 'otn.editlog';
const QUIET_MS = 20000, TIMEOUT_MS = 15000, EDITS_KEEP = 10;
let timer = null, running = false;

const readJson = (k, fallback) => { try { return JSON.parse(localStorage.getItem(k)) ?? fallback; } catch (e) { return fallback; } };

/** Remember what happened to Claude's last edits; it goes up with the snapshot so Claude can see skips. */
export function noteEdits(applied, skipped, at = Date.now()) {
  const log = [{ at, applied, skipped }, ...readJson(EDITS_KEY, [])].slice(0, EDITS_KEEP);
  localStorage.setItem(EDITS_KEY, JSON.stringify(log));
}

/** When the snapshot was last sent, or 0. */
export const lastSent = () => Number(localStorage.getItem(TIME_KEY)) || 0;

const ERRORS = {
  401: 'GitHub did not accept the token. Make a new one and paste it again.',
  403: 'The token cannot write gists. Give it Gists: Read and write.',
  404: 'The token cannot reach the inbox. Make it on the same GitHub account as the inbox, with Gists: Read and write.',
};

async function patch(url, token, body) {
  const headers = { Accept: 'application/vnd.github+json', Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'X-GitHub-Api-Version': '2022-11-28' };
  const Http = isNative && window.capacitorExports && window.capacitorExports.CapacitorHttp;
  if (Http) {
    try {
      const res = await Http.request({ method: 'PATCH', url, headers, data: body, connectTimeout: TIMEOUT_MS, readTimeout: TIMEOUT_MS });
      return res.status;
    } catch (e) { console.error('native PATCH failed, trying fetch', e); } // GitHub's API allows CORS, so fetch works too
  }
  return (await fetch(url, { method: 'PATCH', headers, body: JSON.stringify(body) })).status;
}

/**
 * Send the snapshot if it changed (or `force`). Returns a status line for Settings; '' when there was nothing to do.
 * Never throws.
 */
export async function uploadSnapshot(data, { force = false } = {}) {
  const setup = parseSetup(data.settings.inboxCode), token = parseToken(data.settings.syncToken);
  if (!setup || !token) return force ? 'Add the setup code and the GitHub token first.' : '';
  if (running) return '';
  running = true;
  try {
    const snap = { ...snapshotOf(data), edits: readJson(EDITS_KEY, []) };
    const hash = snapshotHash(snap);
    if (!force && hash === localStorage.getItem(HASH_KEY)) return '';
    const sealed = await sealSnapshot(snap, setup.key);
    const status = await patch(`https://api.github.com/gists/${setup.gist}`, token, { files: { [SNAPSHOT_FILE]: { content: JSON.stringify(sealed) } } });
    if (status !== 200) return ERRORS[status] || `Could not send your tasks (${status}).`;
    localStorage.setItem(HASH_KEY, hash);
    localStorage.setItem(TIME_KEY, String(snap.at));
    return `Sent ${snap.tasks.length} tasks to Claude Code.`;
  } catch (e) {
    console.error('snapshot upload failed', e);
    return 'Could not send your tasks. Are you online?';
  } finally {
    running = false;
  }
}

/** Upload once things have been quiet for a bit. */
export function scheduleUpload(getData) {
  clearTimeout(timer);
  timer = setTimeout(() => uploadSnapshot(getData()), QUIET_MS);
}

/** Upload now (the app is going to the background). */
export function uploadNow(data) {
  clearTimeout(timer);
  return uploadSnapshot(data);
}
