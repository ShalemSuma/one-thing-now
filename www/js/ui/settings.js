// Settings: Gemini, reminders, your day's blocks, holidays, backup, updates.
import { speedFactor, FACTOR } from '../plan.js';
import { permissionState, requestPermission, openExactSetting } from '../notify.js';
import { exportBackup, parseImport, mergeTasks } from '../backup.js';
import { startAsk } from './ask.js';
import { WIDGET_BGS } from '../widget.js';
import { testKey } from '../ai.js';
import { checkForUpdate, updateLog } from '../updater.js';
import { claudeCard, actions as claudeActions } from './claude.js';
import { BUILD } from '../version.js';
import { icon } from './icons.js';
import { esc, status, topbar, BACK } from './util.js';
import { blocksCard, readBlocks, blockActions } from './blocks.js';

function aiCard(s) {
  return `<div class="card">
    <label for="s-key">Gemini API key</label>
    <input id="s-key" type="password" autocomplete="off" placeholder="Paste your key" value="${esc(s.aiKey)}">
    <div class="row" style="margin-top:10px"><button class="btn" data-act="set:test">${icon('key', 18)}Test and save</button></div>
    <p class="small mut" style="margin-top:12px">Powers Plan, smarter splits and voice. Free from <b>aistudio.google.com</b> → Get API key. Stays on this phone, never in backups.</p>
  </div>`;
}

/** The sections, each its own page. sub: a short status line on the index. */
const PAGES = [
  ['ai', 'AI (Gemini)', 'sparkles', s => (s.aiKey ? 'Key saved' : 'Not set up')],
  ['claude', 'Claude Code', 'send', s => (!s.inboxCode ? 'Not connected' : s.syncToken ? 'Connected, sees your tasks' : 'Connected, sends tasks')],
  ['reminders', 'Reminders', 'bell', (s, p) => (!p.available ? 'In the Android app' : p.display !== 'granted' ? 'Notifications off' : p.exact !== 'granted' ? 'Exact alarms off' : 'On')],
  ['day', 'Your day', 'clock', s => `${s.blocks.length} block${s.blocks.length === 1 ? '' : 's'} · ${s.workFirst !== false ? 'work first' : 'deadline first'}`],
  ['holidays', 'Sri Lanka holidays', 'calendar', (s, p, data) => `${String(data.holidays).split('\n').filter(l => /^\d{4}-\d{2}-\d{2}/.test(l.trim())).length} days`],
  ['widget', 'Home-screen widget', 'target', s => `${{ midnight: 'Dark', soft: 'Soft blue', accent: 'Blue' }[s.widgetBg] || 'Dark'} · ${s.widgetAlpha}%`],
  ['backup', 'Backup and import', 'upload', () => 'Save or add tasks from a file'],
  ['app', 'App', 'download', () => `Version 1.0.${BUILD}`],
];

function index(app) {
  const s = app.data.settings, p = app.ui.perm || {};
  return `${topbar('Settings', { left: BACK('tasks') })}
    ${status(app.msg)}
    <ul class="list setlist">${PAGES.map(([k, title, ic, sub]) => `<li><button class="setrowi" data-act="set:page" data-p="${k}">${icon(ic)}<span class="tx"><b>${title}</b><span class="small mut">${esc(sub(s, p, app.data))}</span></span>${icon('right', 18)}</button></li>`).join('')}</ul>`;
}

function notifHtml(p) {
  return !p.available ? 'Reminders work in the installed Android app.'
    : p.display !== 'granted' ? '<button class="btn" data-act="set:perm">Allow notifications</button>'
    : p.exact !== 'granted' ? '<span>Notifications on.</span> <button class="btn" data-act="set:exact">Allow exact-time alarms</button>' : 'Notifications and exact alarms are on.';
}

const saveBtn = '<div class="pad" style="margin-top:14px"><button class="btn pri wide" data-act="set:save">Save</button></div>';

const BODIES = {
  ai: (app, s) => aiCard(s),
  claude: (app, s) => claudeCard(s, app.ui),
  reminders: (app, s, p) => `<div class="card"><div class="row">${notifHtml(p)}</div></div>`,
  day: (app, s) => {
    const f = speedFactor(app.data.log);
    return `${blocksCard(s)}
    <div class="card" style="margin-top:10px">
      <label class="toggle" style="margin-top:0"><input type="checkbox" data-act="set:workfirst"${s.workFirst !== false ? ' checked' : ''}><span><b>Work first</b><span class="small mut">On a day with both, work steps come before personal ones.</span></span></label>
      ${f.n < FACTOR.minSamples ? '' : `<p class="small mut" style="margin-top:10px">From what you said after Done, steps take you ${f.f.toFixed(2)}× the estimate. Plans use this.</p>`}</div>${saveBtn}`;
  },
  holidays: app => `<div class="card"><label for="s-hol" class="small mut" style="font-weight:400">One per line: YYYY-MM-DD name. Weekends are always skipped for work tasks.</label><textarea id="s-hol" rows="12">${esc(app.data.holidays)}</textarea></div>${saveBtn}`,
  widget: (app, s) => `<div class="card"><label for="s-walpha">Background opacity <span class="mut" id="s-walpha-v">${s.widgetAlpha}%</span></label>
      <input id="s-walpha" type="range" min="20" max="100" step="2" value="${s.widgetAlpha}" data-input="set:walpha">
      <p class="small mut" style="margin:12px 0 6px">Background</p>
      <div class="row">${Object.entries({ midnight: 'Dark', soft: 'Soft blue', accent: 'Blue' }).map(([k, label]) => `<button class="swatch" aria-pressed="${s.widgetBg === k}" data-act="set:wbg" data-bg="${k}" style="--sw:${WIDGET_BGS[k]}"><i></i>${label}</button>`).join('')}</div>
      <p class="small mut" style="margin-top:10px">Changes show on the widget within a second.</p></div>`,
  backup: app => `<div class="card">
      <button class="act" data-act="set:export">${icon('upload', 22)}<span><b>Save a backup</b><span class="small mut">All your tasks in one file. Keep it in Drive, email or Files. Your keys are left out.</span></span></button>
      <button class="act" data-act="set:pick">${icon('download', 22)}<span><b>Add tasks from a file</b><span class="small mut">A backup, or a task list from Claude. Adds to what you have; replacing everything is only offered for a full backup.</span></span></button>
      <input id="s-import" type="file" hidden>
    ${importConfirm(app.ui.pendingImport)}</div>`,
  app: app => `<div class="card"><p>Version 1.0.${BUILD}. Updates download by themselves and load the next time you open the app.</p>
      <p class="small mut">If a version needs a fresh install: <b>github.com/ShalemSuma/one-thing-now/releases</b>, download the .apk, open it.</p>
      <button class="btn" data-act="set:update"${app.ui.checking ? ' disabled' : ''}>${icon('download', 18)}${app.ui.checking ? 'Checking…' : 'Check for updates'}</button>${historyHtml()}</div>`,
};

export function view(app) {
  const page = PAGES.find(x => x[0] === app.ui.setPage);
  if (!page) return index(app);
  const s = app.data.settings, p = app.ui.perm || {};
  return `${topbar(page[1], { left: { act: 'set:page', icon: 'back', label: 'All settings' } })}
    ${status(app.msg)}
    ${BODIES[page[0]](app, s, p)}`;
}

/** Back from a section goes to the list of sections. True when it handled the back press. */
export function backFromPage(app, ctx) {
  if (app.view !== 'settings' || !app.ui.setPage) return false;
  app.ui.setPage = null; app.ui.pendingImport = null; app.msg = null; ctx.render(); window.scrollTo(0, 0);
  return true;
}

const when = at => new Date(at).toLocaleString([], { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const historyHtml = () => {
  const log = updateLog();
  return log.length ? `<p class="small mut" style="margin-top:12px"><b>Update history</b><br>${log.map(e => `${esc(when(e.at))}: ${esc(String(e.what))}`).join('<br>')}</p>` : '';
};

export async function refreshPerm(app, ctx) { app.ui.perm = await permissionState(); if (app.view === 'settings') ctx.render(); }

/** Settings from the fields on screen; anything on another page keeps its saved value. */
const readSettings = app => {
  const s = app.data.settings, key = document.getElementById('s-key');
  return { ...s, blocks: readBlocks(s), aiKey: key ? key.value.trim() : s.aiKey };
};

/** Adding is the safe default; replacing is only offered for a full backup. */
function importConfirm(p) {
  if (!p) return '';
  const n = p.tasks.length, plural = n === 1 ? '' : 's';
  const replace = p.kind === 'backup' ? `<button class="btn danger" data-act="set:importyes">Replace everything</button>` : '';
  const what = p.kind === 'backup' ? `This backup has ${n} task${plural}. Add them to your list, or replace everything with it?` : `Add ${n} task${plural} to your list? Your other tasks stay.`;
  return `<div class="confirm" style="margin:12px 0 0"><p>${what}</p><div class="row"><button class="btn pri" data-act="set:importadd">Add ${n} task${plural}</button>${replace}<button class="btn" data-act="set:importno">Cancel</button></div></div>`;
}

/** Merge imported tasks into the list, then ask for any deadlines they lack. Shared with the add bar. */
export function addImported(app, ctx, tasks) {
  const { data, added, skipped } = mergeTasks(app.data, tasks);
  const note = skipped ? ` (${skipped} already there)` : '';
  if (!added.length) return ctx.say(`Nothing new to add${note}.`);
  ctx.undoable(data, `Added ${added.length} task${added.length === 1 ? '' : 's'}${note}.`);
  if (!startAsk(app, ctx, added.map(t => t.id), { keepMsg: true })) {
    app.ui.filter = { kind: 'smart', value: 'all' };
    ctx.go('tasks', { keepMsg: true });
  }
}

let alphaTimer = null;

export const actions = {
  ...claudeActions,
  ...blockActions,
  'set:walpha': (el, app, ctx) => {
    const v = Number(el.value);
    const label = document.getElementById('s-walpha-v'); if (label) label.textContent = `${v}%`;
    app.data = { ...app.data, settings: { ...app.data.settings, widgetAlpha: v } };
    clearTimeout(alphaTimer);
    alphaTimer = setTimeout(() => ctx.commit(app.data), 250); // save once the slider settles
  },
  'set:workfirst': (el, app, ctx) => {
    ctx.say(el.checked ? 'Work comes first.' : 'Earliest deadline comes first.');
    ctx.commit({ ...app.data, settings: { ...app.data.settings, workFirst: el.checked } });
  },
  'set:wbg': (el, app, ctx) => ctx.commit({ ...app.data, settings: { ...app.data.settings, widgetBg: el.dataset.bg } }),
  'set:page': (el, app, ctx) => {
    if (!el.dataset.p) return backFromPage(app, ctx);
    app.ui.setPage = el.dataset.p; app.msg = null; ctx.render(); window.scrollTo(0, 0);
  },
  'set:save': (el, app, ctx) => {
    const hol = document.getElementById('s-hol');
    ctx.say('Saved.'); ctx.commit({ ...app.data, holidays: hol ? hol.value : app.data.holidays, settings: readSettings(app) }); window.scrollTo(0, 0);
  },
  'set:test': async (el, app, ctx) => {
    const settings = readSettings(app);
    try { ctx.say(await testKey(settings.aiKey)); ctx.commit({ ...app.data, settings }); } catch (e) { ctx.say(e.message, true); }
    window.scrollTo(0, 0);
  },
  'set:perm': async (el, app, ctx) => { await requestPermission(); await refreshPerm(app, ctx); ctx.reconcile(); },
  'set:exact': async (el, app, ctx) => { await openExactSetting(); await refreshPerm(app, ctx); },
  'set:export': async (el, app, ctx) => { try { ctx.say(await exportBackup(app.data)); } catch (e) { console.error('export failed', e); ctx.say('Could not export the backup.', true); } window.scrollTo(0, 0); },
  // Picking a file pauses the app; the resume redraw replaces the input before 'change' fires,
  // so the listener goes on this exact element rather than relying on a document-level one.
  'set:pick': (el, app, ctx) => {
    const input = document.getElementById('s-import'); if (!input) return;
    app.ui.picking = true;
    input.onchange = () => { app.ui.picking = false; actions['set:file'](input, app, ctx); };
    input.click();
  },
  'set:file': async (el, app, ctx) => {
    const file = el.files && el.files[0]; if (!file) return;
    try { app.ui.pendingImport = parseImport(await file.text()); ctx.render(); } catch (e) { ctx.say(e.message, true); }
    el.value = '';
  },
  'set:importadd': (el, app, ctx) => { const p = app.ui.pendingImport; app.ui.pendingImport = null; addImported(app, ctx, p.tasks); },
  'set:importyes': (el, app, ctx) => {
    const p = app.ui.pendingImport; if (!p || p.kind !== 'backup') return;
    app.ui.pendingImport = null;
    ctx.say(`Restored ${p.data.tasks.length} tasks.`);
    ctx.commit({ ...p.data, settings: { ...p.data.settings, aiKey: app.data.settings.aiKey, inboxCode: app.data.settings.inboxCode, inboxSeen: app.data.settings.inboxSeen, syncToken: app.data.settings.syncToken } });
  },
  'set:importno': (el, app, ctx) => { app.ui.pendingImport = null; ctx.render(); },
  'set:update': async (el, app, ctx) => {
    app.ui.checking = true; ctx.render();
    try { ctx.say(await checkForUpdate()); } catch (e) { console.error('update check failed', e); ctx.say('Could not check for updates. Are you online?', true); }
    finally { app.ui.checking = false; ctx.render(); window.scrollTo(0, 0); }
  },
};
