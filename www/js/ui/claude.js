// Settings → Claude Code: the inbox setup code (Claude sends tasks and edits here) and the GitHub token
// that lets the phone send a copy of your tasks back, so Claude can see and edit them.
import { parseSetup } from '../inbox.js';
import { parseToken } from '../snapshot.js';
import { checkInbox } from '../inboxsync.js';
import { uploadSnapshot, lastSent } from '../snapshotsync.js';
import { icon } from './icons.js';
import { esc, val } from './util.js';

const TOKEN_URL = 'github.com/settings/personal-access-tokens/new';

function sentLine() {
  const at = lastSent();
  if (!at) return 'Not sent yet.';
  const d = new Date(at);
  return `Last sent ${d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}, ${d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}.`;
}

export function claudeCard(s, ui) {
  const on = !!parseSetup(s.inboxCode), synced = on && !!parseToken(s.syncToken);
  return `<div class="card">
    <label for="s-inbox">Setup code</label>
    <input id="s-inbox" type="password" autocomplete="off" placeholder="otn1:…" value="${esc(s.inboxCode)}">
    <div class="row" style="margin-top:10px"><button class="btn" data-act="set:inbox"${ui.inboxChecking ? ' disabled' : ''}>${icon('download', 18)}${ui.inboxChecking ? 'Checking…' : on ? 'Save and check now' : 'Save'}</button></div>
    <p class="small mut" style="margin-top:12px">${on ? 'Connected. ' : ''}Tasks and changes you ask Claude Code for on your computer arrive here whenever you open the app.</p>
    ${on ? `<label for="s-sync" style="margin-top:16px">GitHub token, so Claude can see your tasks</label>
    <input id="s-sync" type="password" autocomplete="off" placeholder="github_pat_…" value="${esc(s.syncToken)}">
    <div class="row" style="margin-top:10px"><button class="btn" data-act="set:sync"${ui.syncing ? ' disabled' : ''}>${icon('send', 18)}${ui.syncing ? 'Sending…' : synced ? 'Save and send now' : 'Save'}</button></div>
    <p class="small mut" style="margin-top:12px">${synced ? `${sentLine()} Sent again, encrypted, whenever your tasks change. ` : `Make one at <b>${TOKEN_URL}</b> with only Account permissions → Gists: Read and write. `}Both stay on this phone, never in backups.</p>` : ''}
  </div>`;
}

export const actions = {
  'set:inbox': async (el, app, ctx) => {
    const code = val('s-inbox').trim();
    if (code && !parseSetup(code)) { ctx.say('That setup code does not look right. Copy the whole line starting with otn1:', true); return window.scrollTo(0, 0); }
    ctx.commit({ ...app.data, settings: { ...app.data.settings, inboxCode: code } });
    if (!code) { ctx.say('Inbox turned off.'); return window.scrollTo(0, 0); }
    app.ui.inboxChecking = true; ctx.render();
    try { ctx.say((await checkInbox(app, ctx, { loud: true })).msg); } finally { app.ui.inboxChecking = false; ctx.render(); window.scrollTo(0, 0); }
  },
  'set:sync': async (el, app, ctx) => {
    const raw = val('s-sync').trim(), token = parseToken(raw);
    if (raw && !token) { ctx.say('That does not look like a GitHub token. It starts with github_pat_', true); return window.scrollTo(0, 0); }
    ctx.commit({ ...app.data, settings: { ...app.data.settings, syncToken: token || '' } });
    if (!token) { ctx.say('Claude Code can no longer see your tasks from now on.'); return window.scrollTo(0, 0); }
    app.ui.syncing = true; ctx.render();
    try {
      const msg = await uploadSnapshot(app.data, { force: true });
      ctx.say(msg, !/^Sent/.test(msg));
    } finally { app.ui.syncing = false; ctx.render(); window.scrollTo(0, 0); }
  },
};
