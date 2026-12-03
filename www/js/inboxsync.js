// Check the Claude Code inbox and add any new tasks. Runs at start and whenever the app comes back.
import { isNative } from './native.js';
import { parseSetup, fetchInbox, newItems, unpack, remember } from './inbox.js';
import { mergeTasks } from './backup.js';

const TIMEOUT_MS = 15000;
let running = false;

async function get(url) {
  const Http = isNative && window.capacitorExports && window.capacitorExports.CapacitorHttp;
  const headers = { Accept: 'application/vnd.github+json' };
  if (Http) {
    const res = await Http.get({ url, headers, responseType: 'text', connectTimeout: TIMEOUT_MS, readTimeout: TIMEOUT_MS });
    return { status: res.status, data: res.data };
  }
  const res = await fetch(url, { headers });
  return { status: res.status, data: await res.text() };
}

/**
 * Pull new batches into the task list. Returns a short status line, empty when there is nothing to say.
 * `loud` (the Settings button) also reports "nothing new" and errors.
 */
export async function checkInbox(app, ctx, { loud = false } = {}) {
  const setup = parseSetup(app.data.settings.inboxCode);
  if (!setup) return loud ? 'Add the setup code first.' : '';
  if (running) return '';
  running = true;
  try {
    const items = newItems(await fetchInbox(setup.gist, get), app.data.settings.inboxSeen);
    if (!items.length) return loud ? 'Nothing new from Claude Code.' : '';
    const { tasks, ids, errors } = await unpack(items, setup.key);
    const merged = mergeTasks(app.data, tasks);
    const settings = { ...merged.data.settings, inboxSeen: remember(app.data.settings.inboxSeen, ids) };
    const n = merged.added.length;
    const msg = n ? `Added ${n} task${n === 1 ? '' : 's'} from Claude Code.` : loud ? 'Nothing new from Claude Code.' : '';
    const note = errors ? ` ${errors} could not be read; check the setup code.` : '';
    ctx.commit({ ...merged.data, settings });
    return msg + note;
  } catch (e) {
    console.error('inbox check failed', e);
    return loud ? e.message || 'Could not reach the inbox. Are you online?' : '';
  } finally {
    running = false;
  }
}
