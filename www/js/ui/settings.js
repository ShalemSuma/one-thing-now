// Settings: Gemini, reminders, time, holidays, backup, updates.
import { speedFactor, FACTOR } from '../plan.js';
import { permissionState, requestPermission, openExactSetting } from '../notify.js';
import { exportBackup, parseBackup } from '../backup.js';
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
      <p class="small mut" style="margin-top:10px">Shared by all tasks of that kind. The plan fills each day up to this, earliest deadline first, and warns when something won't fit.</p>
      ${f.n < FACTOR.minSamples ? '' : `<p class="small mut" style="margin-top:10px">From earlier timed steps, you take ${f.f.toFixed(2)}× the estimate.</p>`}</div>
    <p class="ghead">Sri Lanka holidays</p>
    <div class="card"><label for="s-hol" class="small mut" style="font-weight:400">One per line: YYYY-MM-DD name. Weekends are always skipped for work tasks.</label><textarea id="s-hol" rows="6">${esc(app.data.holidays)}</textarea></div>
    <div class="pad" style="margin-top:14px"><button class="btn pri wide" data-act="set:save">Save settings</button></div>
    <p class="ghead">Backup</p>
    <div class="card"><div class="row"><button class="btn" data-act="set:export">${icon('download', 18)}Export</button><button class="btn" data-act="set:pick">Import</button><input id="s-import" type="file" hidden></div>
    ${app.ui.pendingImport ? `<div class="confirm" style="margin:12px 0 0"><p>Replace everything with the backup (${app.ui.pendingImport.tasks.length} tasks)?</p><div class="row"><button class="btn danger" data-act="set:importyes">Replace</button><button class="btn" data-act="set:importno">Keep current</button></div></div>` : ''}</div>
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

export const actions = {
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
    try { app.ui.pendingImport = parseBackup(await file.text()); ctx.render(); } catch (e) { ctx.say(e.message, true); }
    el.value = '';
  },
  'set:importyes': (el, app, ctx) => { const d = app.ui.pendingImport; app.ui.pendingImport = null; ctx.say(`Restored ${d.tasks.length} tasks.`); ctx.commit({ ...d, settings: { ...d.settings, aiKey: app.data.settings.aiKey } }); },
  'set:importno': (el, app, ctx) => { app.ui.pendingImport = null; ctx.render(); },
  'set:update': async (el, app, ctx) => {
    app.ui.checking = true; ctx.render();
    try { ctx.say(await checkForUpdate()); } catch (e) { console.error('update check failed', e); ctx.say('Could not check for updates. Are you online?', true); }
    finally { app.ui.checking = false; ctx.render(); window.scrollTo(0, 0); }
  },
};
