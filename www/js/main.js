// App controller: state, routing, event delegation, lifecycle, live updates.
import * as store from './store.js';
import { reconcile } from './notify.js';
import { plugin, isNative } from './native.js';
import { markBooted, applyReady, checkForUpdate } from './updater.js';
import { icon } from './ui/icons.js';
import { snack, hideSnack, enableRowSwipe, enableOverlayDrag, closeSheet, closeDrawer, transition } from './ui/motion.js';
import { $ } from './ui/util.js';
import * as now from './ui/now.js';
import * as tasks from './ui/tasks.js';
import * as add from './ui/add.js';
import * as edit from './ui/edit.js';
import * as park from './ui/park.js';
import * as day from './ui/day.js';
import * as settings from './ui/settings.js';
import * as drawer from './ui/drawer.js';
import * as rt from './ui/roundtrip.js';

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
  /** Commit a change and offer Undo in the snackbar. */
  undoable(next, message) {
    const prev = app.data;
    ctx.commit(next);
    snack(message, () => { ctx.commit(prev); snack('Undone.'); });
  },
  reconcile() { clearTimeout(reconcileTimer); reconcileTimer = setTimeout(() => reconcile(app.data), RECONCILE_DELAY); },
  go(view, opts = {}) {
    if (!opts.keepDraft && view !== 'edit') app.ui.draft = null;
    if (!opts.keepMsg) app.msg = null;
    if (app.view !== 'edit') app.ui.prevView = app.view;
    Object.assign(app.ui, { confirmDel: false, pendingImport: null, reasons: null, sheet: null, drawer: false, waiting: false });
    const changed = app.view !== view;
    app.view = VIEWS[view] ? view : 'now';
    if (changed) app.ui.seen = null;
    transition(() => { render(); window.scrollTo(0, 0); });
    if (app.view === 'settings') settings.refreshPerm(app, ctx);
  },
  render: opts => render(opts),
  flush: () => store.flush(),
};

const ACTIONS = {
  ...now.actions, ...tasks.actions, ...add.actions, ...edit.actions, ...park.actions, ...day.actions, ...settings.actions, ...drawer.actions, ...rt.actions,
  go: el => ctx.go(el.dataset.v),
};

function navHtml() {
  const cur = NAV_OF[app.view] || app.view, parked = app.data.parking.length;
  return TABS.map(([v, label, ic]) => `<button data-act="go" data-v="${v}" aria-current="${cur === v}">${icon(ic, 24)}${label}${v === 'park' && parked ? `<span class="badge">${parked}</span>` : ''}</button>`).join('');
}

function render(opts = {}) {
  if (app.ui.sheet && $('qa')) app.ui.sheet = { ...app.ui.sheet, text: $('qa').value };
  if ($('parkin')) app.ui.parkText = $('parkin').value;
  const fab = FAB_ON.includes(app.view) && !app.ui.sheet && !app.ui.waiting ? `<button class="fab" data-act="sheet:open" aria-label="Add task">${icon('plus', 28)}</button>` : '';
  $('app').innerHTML = `<main class="page">${VIEWS[app.view].view(app)}</main>${fab}${add.sheet(app)}${rt.panel(app)}${drawer.drawer(app)}`;
  $('nav').innerHTML = navHtml();
  app.ui.seen = app.view === 'tasks' ? new Set([...document.querySelectorAll('.trow[data-id]')].map(li => li.dataset.id)) : null;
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
  try {
    const msg = await checkForUpdate();
    if (/fresh install/.test(msg)) snack('A new version needs a one-time install. Open Settings → App for the link.');
  } catch (e) { console.error('background update check failed', e); }
}

document.addEventListener('click', e => { const el = e.target.closest('[data-act]'); if (el) run(el.dataset.act, el); });
document.addEventListener('input', e => { const el = e.target.closest('[data-input]'); if (el) run(el.dataset.input, el); });
document.addEventListener('change', e => { if (e.target.id === 's-import') run('set:file', e.target); });
document.addEventListener('submit', e => { e.preventDefault(); if (e.target.id === 'parkf') run('park:add', e.target); });
document.addEventListener('visibilitychange', () => { if (document.hidden) store.flush(); });
window.addEventListener('pagehide', () => store.flush());

async function onBack(App) {
  if (app.ui.waiting) { await closeSheet(); app.ui.waiting = false; return render(); }
  if (app.ui.sheet) { await closeSheet(); app.ui.sheet = null; return render(); }
  if (app.ui.drawer) { await closeDrawer(); app.ui.drawer = false; return render(); }
  if (app.view === 'now') return App.minimizeApp();
  ctx.go(app.view === 'edit' || app.view === 'settings' ? (app.ui.prevView === 'edit' ? 'tasks' : app.ui.prevView || 'tasks') : 'now');
}

/** Coming back from the Claude app: look for the copied reply (Android only allows this once we have focus). */
const RT_DELAYS = [350, 1200];
function checkRoundTrip() {
  if (!rt.pending()) return;
  RT_DELAYS.forEach(ms => setTimeout(() => { if (rt.pending()) rt.check(app, ctx).catch(e => console.error('round trip check failed', e)); }, ms));
}
window.addEventListener('focus', checkRoundTrip);

enableRowSwipe((id, dir, li) => tasks.onSwipe(id, dir, li, app, ctx).catch(e => { console.error('swipe failed', e); render(); }));
enableOverlayDrag({
  onSheetClose: () => { app.ui.sheet = null; app.msg = null; render(); },
  onDrawerClose: () => { app.ui.drawer = false; render(); },
});
document.addEventListener('visibilitychange', () => { if (document.hidden) hideSnack(); });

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
      // The speech popup pauses the app; redrawing now would wipe the box the words are about to land in.
      if (app.ui.listening) return;
      try { if (await applyReady()) return; } catch (e) { console.error('applying update failed', e); }
      render(); ctx.reconcile(); maybeCheckForUpdate();
      checkRoundTrip();
    });
  }
  const ln = plugin('LocalNotifications');
  if (ln) {
    try { const p = await ln.checkPermissions(); if (p.display === 'prompt' || p.display === 'prompt-with-rationale') await ln.requestPermissions(); } catch (e) { console.error('notification permission failed', e); }
    ln.addListener('localNotificationActionPerformed', () => ctx.go('now'));
  }
  reconcile(app.data);
  maybeCheckForUpdate();
  if (rt.pending()) { app.ui.waiting = true; render(); checkRoundTrip(); }
}
boot();
