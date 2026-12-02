// Settings: Gemini, reminders, time, holidays, backup, updates.
import { speedFactor, FACTOR } from '../plan.js';
import { permissionState, requestPermission, openExactSetting } from '../notify.js';
import { exportBackup, parseImport, mergeTasks } from '../backup.js';
import { startAsk } from './ask.js';
import { WIDGET_BGS } from '../widget.js';
import { testKey } from '../ai.js';
import { checkForUpdate } from '../updater.js';
import { BUILD } from '../version.js';
import { icon } from './icons.js';
import { esc, val, status, topbar, BACK } from './util.js';

const MIN_CAP = 15, MAX_CAP = 600;
const clampCap = (v, def) => Math.min(MAX_CAP, Math.max(MIN_CAP, Number(v) || def));

function aiCard(s) {
  return `<div class="card">
    <label for="s-key">Gemini API key</label>
    <input id="s-key" type="password" autocomplete="off" placeholder="Paste your key" value="${esc(s.aiKey)}">
    <div class="row" style="margin-top:10px"><button class="btn" data-act="set:test">${icon('key', 18)}Test and save</button></div>
    <p class="small mut" style="margin-top:12px">Powers Plan, smarter splits and voice. Free from <b>aistudio.google.com</b> → Get API key. Stays on this phone, never in backups.</p>
  </div>`;
}

export function view(app) {
  const s = app.data.settings, f = speedFactor(app.data.log), p = app.ui.perm || {};
  const notif = !p.available ? 'Reminders work in the installed Android app.'
    : p.display !== 'granted' ? '<button class="btn" data-act="set:perm">Allow notifications</button>'
    : p.exact !== 'granted' ? '<span>Notifications on.</span> <button class="btn" data-act="set:exact">Allow exact-time alarms</button>' : 'Notifications and exact alarms are on.';
  return `${topbar('Settings', { left: BACK('tasks') })}
    ${status(app.msg)}
    <p class="ghead">AI</p>${aiCard(s)}
    <p class="ghead">Reminders</p><div class="card"><div class="row">${notif}</div></div>
    <p class="ghead">Time you have</p>
    <div class="card"><div class="grid2"><div><label for="s-work">Work minutes a day</label><input id="s-work" type="number" inputmode="numeric" value="${s.workMin}"></div>
      <div><label for="s-life">Personal minutes a day</label><input id="s-life" type="number" inputmode="numeric" value="${s.lifeMin}"></div></div>
      <label class="toggle"><input type="checkbox" data-act="set:workfirst"${s.workFirst !== false ? ' checked' : ''}><span><b>Work first</b><span class="small mut">On a day with both, work steps come before personal ones.</span></span></label>
      <p class="small mut" style="margin-top:10px">Shared by all tasks of that kind. The plan fills each day up to this, earliest deadline first, and warns when something won't fit.</p>
      ${f.n < FACTOR.minSamples ? '' : `<p class="small mut" style="margin-top:10px">From earlier timed steps, you take ${f.f.toFixed(2)}× the estimate.</p>`}</div>
    <p class="ghead">Sri Lanka holidays</p>
    <div class="card"><label for="s-hol" class="small mut" style="font-weight:400">One per line: YYYY-MM-DD name. Weekends are always skipped for work tasks.</label><textarea id="s-hol" rows="6">${esc(app.data.holidays)}</textarea></div>
    <div class="pad" style="margin-top:14px"><button class="btn pri wide" data-act="set:save">Save settings</button></div>
    <p class="ghead">Home-screen widget</p>
    <div class="card"><label for="s-walpha">Background opacity <span class="mut" id="s-walpha-v">${s.widgetAlpha}%</span></label>
      <input id="s-walpha" type="range" min="20" max="100" step="2" value="${s.widgetAlpha}" data-input="set:walpha">
      <p class="small mut" style="margin:12px 0 6px">Background</p>
      <div class="row">${Object.entries({ midnight: 'Dark', soft: 'Soft blue', accent: 'Blue' }).map(([k, label]) => `<button class="swatch" aria-pressed="${s.widgetBg === k}" data-act="set:wbg" data-bg="${k}" style="--sw:${WIDGET_BGS[k]}"><i></i>${label}</button>`).join('')}</div>
      <p class="small mut" style="margin-top:10px">Changes show on the widget within a second.</p></div>
    <p class="ghead">Backup and import</p>
    <div class="card">
      <button class="act" data-act="set:export">${icon('upload', 22)}<span><b>Save a backup</b><span class="small mut">All your tasks in one file. Keep it in Drive, email or Files. Your Gemini key is left out.</span></span></button>
      <button class="act" data-act="set:pick">${icon('download', 22)}<span><b>Add tasks from a file</b><span class="small mut">A backup, or a task list from Claude. Adds to what you have; replacing everything is only offered for a full backup.</span></span></button>
      <input id="s-import" type="file" hidden>
    ${importConfirm(app.ui.pendingImport)}</div>
    <p class="ghead">App</p>
    <div class="card"><p>Version 1.0.${BUILD}. Updates download by themselves and load the next time you open the app.</p>
      <p class="small mut">If a version needs a fresh install: <b>github.com/ShalemSuma/one-thing-now/releases</b>, download the .apk, open it.</p>
      <button class="btn" data-act="set:update"${app.ui.checking ? ' disabled' : ''}>${icon('download', 18)}${app.ui.checking ? 'Checking…' : 'Check for updates'}</button></div>`;
}

export async function refreshPerm(app, ctx) { app.ui.perm = await permissionState(); if (app.view === 'settings') ctx.render(); }

const readSettings = app => {
  const s = app.data.settings;
  return { ...s, workMin: clampCap(val('s-work'), s.workMin), lifeMin: clampCap(val('s-life'), s.lifeMin), aiKey: val('s-key').trim() };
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
  'set:save': (el, app, ctx) => { ctx.say('Saved.'); ctx.commit({ ...app.data, holidays: val('s-hol'), settings: readSettings(app) }); window.scrollTo(0, 0); },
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
    ctx.commit({ ...p.data, settings: { ...p.data.settings, aiKey: app.data.settings.aiKey } });
  },
  'set:importno': (el, app, ctx) => { app.ui.pendingImport = null; ctx.render(); },
  'set:update': async (el, app, ctx) => {
    app.ui.checking = true; ctx.render();
    try { ctx.say(await checkForUpdate()); } catch (e) { console.error('update check failed', e); ctx.say('Could not check for updates. Are you online?', true); }
    finally { app.ui.checking = false; ctx.render(); window.scrollTo(0, 0); }
  },
};
