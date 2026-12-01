// Settings: capacity, holidays, reminders permission, Claude API key, backup.
import { speedFactor, FACTOR } from '../plan.js';
import { permissionState, requestPermission, openExactSetting } from '../notify.js';
import { exportBackup, parseBackup } from '../backup.js';
import { esc, val, status } from './util.js';

const MIN_CAP = 15, MAX_CAP = 600;
const clampCap = (v, def) => Math.min(MAX_CAP, Math.max(MIN_CAP, Number(v) || def));

export function view(app) {
  const f = speedFactor(app.data.log), p = app.ui.perm || {};
  const notif = !p.available ? 'Reminders work in the installed Android app.'
    : p.display !== 'granted' ? '<button data-act="set:perm">Allow notifications</button>'
    : p.exact !== 'granted' ? 'Notifications on. <button data-act="set:exact">Allow exact-time alarms</button>' : 'Notifications and exact alarms are on.';
  return `<div class="head"><h1>Settings</h1><button class="link" data-act="go" data-v="tasks">Back</button></div>
    <p class="mut">Your pace: ${f.n < FACTOR.minSamples ? `learning (${f.n}/${FACTOR.minSamples} timed steps)` : `steps take you ${f.f.toFixed(2)}× the estimate`}.</p>
    <h3>Reminders</h3><p>${notif}</p>
    <h3>Time you have</h3>
    <div class="grid2"><div><label for="s-work">Focus minutes per work day</label><input id="s-work" type="number" inputmode="numeric" value="${app.data.settings.workMin}"></div>
    <div><label for="s-life">Minutes per day for personal tasks</label><input id="s-life" type="number" inputmode="numeric" value="${app.data.settings.lifeMin}"></div></div>
    <label for="s-hol">Sri Lanka holidays (YYYY-MM-DD name, one per line). Weekends are always skipped for work.</label>
    <textarea id="s-hol" rows="8">${esc(app.data.holidays)}</textarea>
    <h3>Claude API key (optional)</h3>
    <p class="mut small">Leave empty to use the free "Ask in Claude app" button. A key enables one-tap planning and is billed by Anthropic separately from your subscription. Stored only on this phone, never in backups.</p>
    <input id="s-key" type="password" autocomplete="off" placeholder="sk-ant-…" value="${esc(app.data.settings.apiKey)}" aria-label="API key">
    <div class="row" style="margin-top:12px"><button class="pri" data-act="set:save">Save settings</button></div>
    <h3>Backup</h3>
    <div class="row"><button data-act="set:export">Export backup</button><label class="btn" for="s-import">Import backup</label><input id="s-import" type="file" accept="application/json,.json" hidden></div>
    ${app.ui.pendingImport ? `<div class="confirm"><p>Replace everything with the backup (${app.ui.pendingImport.tasks.length} tasks)?</p><div class="row"><button class="danger" data-act="set:importyes">Replace</button><button data-act="set:importno">Keep current</button></div></div>` : ''}
    ${status(app.msg)}`;
}

export async function refreshPerm(app, ctx) { app.ui.perm = await permissionState(); if (app.view === 'settings') ctx.render(); }

export const actions = {
  'set:save': (el, app, ctx) => {
    const s = app.data.settings;
    ctx.say('Saved.');
    ctx.commit({ ...app.data, holidays: val('s-hol'), settings: { workMin: clampCap(val('s-work'), s.workMin), lifeMin: clampCap(val('s-life'), s.lifeMin), apiKey: val('s-key').trim() } });
  },
  'set:perm': async (el, app, ctx) => { await requestPermission(); await refreshPerm(app, ctx); ctx.reconcile(); },
  'set:exact': async (el, app, ctx) => { await openExactSetting(); await refreshPerm(app, ctx); },
  'set:export': async (el, app, ctx) => { try { ctx.say(await exportBackup(app.data)); } catch (e) { console.error('export failed', e); ctx.say('Could not export the backup.', true); } },
  'set:file': async (el, app, ctx) => {
    const file = el.files && el.files[0]; if (!file) return;
    try { app.ui.pendingImport = parseBackup(await file.text()); ctx.render(); } catch (e) { ctx.say(e.message, true); }
    el.value = '';
  },
  'set:importyes': (el, app, ctx) => { const d = app.ui.pendingImport; app.ui.pendingImport = null; ctx.say(`Restored ${d.tasks.length} tasks.`); ctx.commit({ ...d, settings: { ...d.settings, apiKey: app.data.settings.apiKey } }); },
  'set:importno': (el, app, ctx) => { app.ui.pendingImport = null; ctx.render(); },
};
