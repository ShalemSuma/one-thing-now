// App controller: state, routing, event delegation, lifecycle, live updates.
import * as store from './store.js';
import { reconcile } from './notify.js';
import { plugin, isNative } from './native.js';
import { markBooted, applyReady, checkForUpdate } from './updater.js';
import { icon } from './ui/icons.js';
import { $ } from './ui/util.js';
import * as now from './ui/now.js';
import * as tasks from './ui/tasks.js';
import * as add from './ui/add.js';
import * as edit from './ui/edit.js';
import * as park from './ui/park.js';
import * as day from './ui/day.js';
import * as settings from './ui/settings.js';
import * as drawer from './ui/drawer.js';

const VIEWS = { now, tasks, edit, park, day, settings };
const TABS = [['now', 'Now', 'target'], ['tasks', 'Tasks', 'tasks'], ['park', 'Park', 'note'], ['day', 'Review', 'moon']];
const NAV_OF = { edit: 'tasks', settings: 'tasks' };
const FAB_ON = ['now', 'tasks'];
const RECONCILE_DELAY = 1500, TICK_MS = 1000, UPDATE_EVERY_MS = 3 * 3600 * 1000, LAST_CHECK = 'otn.lastCheck';

const app = { data: store.blank(), view: 'now', ui: {}, msg: null };

let reconcileTimer = null;
const ctx = {
  say(text, err = false) { app.msg = { text, err }; const el = $('status'); if (el) { el.textContent = text; el.classList.toggle('err', err); } },
  commit(next) { app.data = next; store.save(next, m => ctx.say(m, true)); ctx.reconcile(); render(); },
  reconcile() { clearTimeout(reconcileTimer); reconcileTimer = setTimeout(() => reconcile(app.data), RECONCILE_DELAY); },
  go(view, opts = {}) {
    if (!opts.keepDraft && view !== 'edit') app.ui.draft = null;
    if (!opts.keepMsg) app.msg = null;
    if (app.view !== 'edit') app.ui.prevView = app.view;
    Object.assign(app.ui, { confirmDel: false, pendingImport: null, reasons: null, sheet: null, drawer: false });
    app.view = VIEWS[view] ? view : 'now';
    render(); window.scrollTo(0, 0);
    if (app.view === 'settings') settings.refreshPerm(app, ctx);
  },
  render: opts => render(opts),
  flush: () => store.flush(),
};

const ACTIONS = {
  ...now.actions, ...tasks.actions, ...add.actions, ...edit.actions, ...park.actions, ...day.actions, ...settings.actions, ...drawer.actions,
  go: el => ctx.go(el.dataset.v),
};

function navHtml() {
  const cur = NAV_OF[app.view] || app.view, parked = app.data.parking.length;
  return TABS.map(([v, label, ic]) => `<button data-act="go" data-v="${v}" aria-current="${cur === v}">${icon(ic, 24)}${label}${v === 'park' && parked ? `<span class="badge">${parked}</span>` : ''}</button>`).join('');
}

function render(opts = {}) {
  if (app.ui.sheet && $('qa')) app.ui.sheet = { ...app.ui.sheet, text: $('qa').value };
  const fab = FAB_ON.includes(app.view) && !app.ui.sheet ? `<button class="fab" data-act="sheet:open" aria-label="Add task">${icon('plus', 28)}</button>` : '';
  $('app').innerHTML = `<main class="page">${VIEWS[app.view].view(app)}</main>${fab}${add.sheet(app)}${drawer.drawer(app)}`;
  $('nav').innerHTML = navHtml();
  if (opts.keepFocus) { const el = $(opts.keepFocus); if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } }
  now.tick(app.data);
}

async function run(name, el) {
  const fn = ACTIONS[name];
  if (!fn) return;
  try { await fn(el, app, ctx); } catch (e) { console.error(`action ${name} failed`, e); ctx.say('Something went wrong. Try again.', true); }
}

/** Download a newer version in the background, at most every few hours. */
async function maybeCheckForUpdate() {
  if (!isNative || Date.now() - Number(localStorage.getItem(LAST_CHECK) || 0) < UPDATE_EVERY_MS) return;
  localStorage.setItem(LAST_CHECK, String(Date.now()));
  try { await checkForUpdate(); } catch (e) { console.error('background update check failed', e); }
}

document.addEventListener('click', e => { const el = e.target.closest('[data-act]'); if (el) run(el.dataset.act, el); });
document.addEventListener('input', e => { const el = e.target.closest('[data-input]'); if (el) run(el.dataset.input, el); });
document.addEventListener('change', e => { if (e.target.id === 's-import') run('set:file', e.target); });
document.addEventListener('submit', e => { e.preventDefault(); if (e.target.id === 'parkf') run('park:add', e.target); });
document.addEventListener('visibilitychange', () => { if (document.hidden) store.flush(); });
window.addEventListener('pagehide', () => store.flush());

function onBack(App) {
  if (app.ui.sheet || app.ui.drawer) { app.ui.sheet = null; app.ui.drawer = false; return render(); }
  if (app.view === 'now') return App.minimizeApp();
  ctx.go(app.view === 'edit' || app.view === 'settings' ? (app.ui.prevView === 'edit' ? 'tasks' : app.ui.prevView || 'tasks') : 'now');
}

async function boot() {
  try { if (isNative && await applyReady()) return; } catch (e) { console.error('applying update failed', e); }
  app.data = await store.load();
  render();
  markBooted();
  setInterval(() => now.tick(app.data), TICK_MS);
  const App = plugin('App');
  if (App) {
    App.addListener('backButton', () => onBack(App));
    App.addListener('pause', () => store.flush());
    App.addListener('resume', async () => {
      await store.flush();
      try { if (await applyReady()) return; } catch (e) { console.error('applying update failed', e); }
      render(); ctx.reconcile(); maybeCheckForUpdate();
    });
  }
  const ln = plugin('LocalNotifications');
  if (ln) {
    try { const p = await ln.checkPermissions(); if (p.display === 'prompt' || p.display === 'prompt-with-rationale') await ln.requestPermissions(); } catch (e) { console.error('notification permission failed', e); }
    ln.addListener('localNotificationActionPerformed', () => ctx.go('now'));
  }
  reconcile(app.data);
  maybeCheckForUpdate();
}
boot();
