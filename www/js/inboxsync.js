// Check the Claude Code inbox: add new tasks and apply edits. Runs at start and whenever the app comes back.
import { isNative } from './native.js';
import { parseSetup, fetchInbox, newItems, unpack, remember, summary } from './inbox.js';
import { mergeTasks } from './backup.js';
import { mergeExtras, linkLists } from './inboxextras.js';
import { applyEdits } from './edits.js';
import { noteEdits } from './snapshotsync.js';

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
 * Pull new batches into the task list. Returns { msg, changed }: a short status line (empty when there is
 * nothing to say) and whether anything was added or edited. `loud` (the Settings button) also reports
 * "nothing new" and errors.
 */
export async function checkInbox(app, ctx, { loud = false } = {}) {
  const setup = parseSetup(app.data.settings.inboxCode);
  if (!setup) return { msg: loud ? 'Add the setup code first.' : '', changed: false };
  if (running) return { msg: '', changed: false };
  running = true;
  try {
    const items = newItems(await fetchInbox(setup.gist, get), app.data.settings.inboxSeen);
    if (!items.length) return { msg: loud ? 'Nothing new from Claude Code.' : '', changed: false };
    const { tasks, edits, extras, ids, errors } = await unpack(items, setup.key);
    const more = mergeExtras(app.data, extras);
    const merged = mergeTasks(more.data, tasks);
    const linked = linkLists(merged.data, extras.links);
    const edited = edits.length ? applyEdits(linked.data, edits) : { data: linked.data, applied: [], skipped: [] };
    if (edits.length) noteEdits(edited.applied, edited.skipped);
    const settings = { ...edited.data.settings, inboxSeen: remember(app.data.settings.inboxSeen, ids) };
    ctx.commit({ ...edited.data, settings });
    const counts = { added: merged.added.length, applied: edited.applied.length, skipped: edited.skipped.length, errors, lists: more.listsAdded, updated: more.listsReplaced, plans: more.plansSet };
    return { msg: summary({ ...counts, loud }), changed: counts.added + counts.applied + counts.lists + counts.updated + counts.plans + linked.linked > 0 || edits.length > 0 };
  } catch (e) {
    console.error('inbox check failed', e);
    return { msg: loud ? e.message || 'Could not reach the inbox. Are you online?' : '', changed: false };
  } finally {
    running = false;
  }
}
