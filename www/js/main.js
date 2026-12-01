// App controller: state, routing, event delegation, lifecycle.
import * as store from './store.js';
import { reconcile } from './notify.js';
import { plugin } from './native.js';
import { listen } from './voice.js';
import { $ } from './ui/util.js';
import * as now from './ui/now.js';
import * as tasks from './ui/tasks.js';
import * as add from './ui/add.js';
import * as edit from './ui/edit.js';
import * as park from './ui/park.js';
import * as day from './ui/day.js';
import * as settings from './ui/settings.js';

const VIEWS = { now, tasks, add, edit, park, day, settings };
const NAV_OF = { edit: 'tasks', settings: 'tasks' };
const RECONCILE_DELAY = 1500, TICK_MS = 1000;

const app = { data: store.blank(), view: 'now', ui: {}, msg: null };

let reconcileTimer = null;
const ctx = {
  say(text, err = false) { app.msg = { text, err }; const el = $('status'); if (el) { el.textContent = text; el.classList.toggle('err', err); } },
  commit(next) { app.data = next; store.save(next, m => ctx.say(m, true)); ctx.reconcile(); render(); },
  reconcile() { clearTimeout(reconcileTimer); reconcileTimer = setTimeout(() => reconcile(app.data), RECONCILE_DELAY); },
  go(view, opts = {}) {
    if (!opts.keepDraft && view !== 'edit') app.ui.draft = null;
    app.ui.confirmDel = false; app.ui.pendingImport = null; app.ui.reasons = null;
    app.view = VIEWS[view] ? view : 'now';
    render(); window.scrollTo(0, 0);
    if (app.view === 'settings') settings.refreshPerm(app, ctx);
  },
  render: opts => render(opts),
};

const ACTIONS = {
  ...now.actions, ...tasks.actions, ...add.actions, ...edit.actions, ...park.actions, ...day.actions, ...settings.actions,
  go: el => { app.msg = null; if (el.dataset.f) app.ui.filter = { kind: 'smart', value: el.dataset.f }; ctx.go(el.dataset.v); },
  voice: async el => {
    const target = $(el.dataset.target); if (!target) return;
    el.disabled = true; el.textContent = 'Listening…';
    try {
      const text = await listen();
      if (text) { target.value = target.value ? `${target.value.trim()} ${text}` : text; if (el.dataset.target === 'qa') app.ui.qa = target.value; }
    } catch (e) { ctx.say(e.message, true); }
    finally { el.disabled = false; el.textContent = 'Speak'; }
  },
};

function render(opts = {}) {
  if (app.view === 'add' && $('qa')) app.ui.qa = $('qa').value;
  $('app').innerHTML = VIEWS[app.view].view(app);
  const navView = NAV_OF[app.view] || app.view;
  document.querySelectorAll('#nav button').forEach(b => b.setAttribute('aria-current', b.dataset.v === navView));
  const pk = $('nav-park'); if (pk) pk.textContent = app.data.parking.length ? `Park (${app.data.parking.length})` : 'Park';
  if (opts.keepFocus) { const el = $(opts.keepFocus); if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } }
  now.tick(app.data);
}

async function run(name, el) {
  const fn = ACTIONS[name];
  if (!fn) return;
  try { await fn(el, app, ctx); } catch (e) { console.error(`action ${name} failed`, e); ctx.say('Something went wrong. Try again.', true); }
}

document.addEventListener('click', e => { const el = e.target.closest('[data-act]'); if (el) run(el.dataset.act, el); });
document.addEventListener('input', e => { const el = e.target.closest('[data-input]'); if (el) run(el.dataset.input, el); });
document.addEventListener('change', e => { if (e.target.id === 's-import') run('set:file', e.target); });
document.addEventListener('visibilitychange', () => { if (document.hidden) store.flush(); });
window.addEventListener('pagehide', () => store.flush());
ctx.flush = () => store.flush();
document.addEventListener('submit', e => { e.preventDefault(); if (e.target.id === 'parkf') run('park:add', e.target); });

async function boot() {
  app.data = await store.load();
  render();
  setInterval(() => now.tick(app.data), TICK_MS);
  const App = plugin('App');
  if (App) {
    App.addListener('backButton', () => { if (app.view === 'now') App.minimizeApp(); else ctx.go(app.view === 'edit' || app.view === 'settings' ? 'tasks' : 'now'); });
    App.addListener('pause', () => store.flush());
    App.addListener('resume', () => { render(); ctx.reconcile(); });
  }
  const ln = plugin('LocalNotifications');
  if (ln) {
    try { const p = await ln.checkPermissions(); if (p.display === 'prompt' || p.display === 'prompt-with-rationale') await ln.requestPermissions(); } catch (e) { console.error('notification permission failed', e); }
    ln.addListener('localNotificationActionPerformed', () => ctx.go('now'));
  }
  reconcile(app.data);
}
boot();
