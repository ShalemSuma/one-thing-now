// App controller: state, routing, event delegation, lifecycle, live updates.
import * as store from './store.js';
import { reconcile, registerActions, notifyNow } from './notify.js';
import { plugin, isNative } from './native.js';
import { checkInbox } from './inboxsync.js';
import { scheduleUpload, uploadNow } from './snapshotsync.js';
import { markBooted, applyReady, checkForUpdate, healOnBoot, runningBuiltIn } from './updater.js';
import { icon } from './ui/icons.js';
import { snack, hideSnack, enableCardSwipe, enableRowSwipe, enableOverlayDrag, closeSheet, closeDrawer, transition, haptic, wait } from './ui/motion.js';
import { $ } from './ui/util.js';
import * as now from './ui/now.js';
import * as tasks from './ui/tasks.js';
import * as add from './ui/add.js';
import * as edit from './ui/edit.js';
import * as habits from './ui/habits.js';
import * as day from './ui/day.js';
import * as totals from './ui/totals.js';
import * as lists from './ui/lists.js';
import * as switcher from './ui/switch.js';
import * as folders from './ui/folders.js';
import * as settings from './ui/settings.js';
import * as drawer from './ui/drawer.js';
import * as ask from './ui/ask.js';
import * as fit from './ui/fit.js';
import * as stale from './ui/stale.js';
import * as morning from './ui/morning.js';
import * as files from './ui/files.js';
import * as waiting from './ui/waiting.js';
import { stopAll as stopMic } from './ui/mic.js';
import { syncWidget, quickMode, closeQuickAdd } from './widget.js';
import { completeStep } from './tasks.js';
import { logHabit, dueNow, breakFor, breakNotification, offerBreak } from './habits.js';
import { minsOf } from './plan.js';
import { activePause, startPause, endPause, PAUSE_DEFAULT } from './pause.js';
import { withPause, clock } from './ui/pauseview.js';

const VIEWS = { now, tasks, edit, habits, lists, day, totals, settings, ask, fit, morning };
// Now sits rightmost (closest to the thumb), Tasks next to it.
const TABS = [['habits', 'Habits', 'leaf'], ['lists', 'Lists', 'list'], ['tasks', 'Tasks', 'tasks'], ['now', 'Now', 'target']];
const NAV_OF = { edit: 'tasks', settings: 'tasks', ask: 'now', fit: 'now', morning: 'now' };
// The + button: the same place on every tab, adding what that tab holds.
const FAB = { now: ['sheet:open', 'Add task'], tasks: ['sheet:open', 'Add task'], habits: ['habit:new', 'Add a habit'], lists: ['clist:sheet', 'New list'] };
const RECONCILE_DELAY = 1500, UPDATE_EVERY_MS = 3 * 3600 * 1000, LAST_CHECK = 'otn.lastCheck';

// quick: running as the home-screen widget's add pop-up (only the add bar and the deadline question).
const app = { data: store.blank(), view: 'now', ui: {}, msg: null, quick: false };

let reconcileTimer = null;
const ctx = {
  say(text, err = false) { app.msg = { text, err }; const el = $('status'); if (el) { el.textContent = text; el.classList.toggle('err', err); } },
  /** Save without redrawing: for typing in a note, where a redraw would move the cursor. */
  saveQuiet(next) { app.data = next; store.save(next, m => ctx.say(m, true)); scheduleUpload(() => app.data); },
  commit(next) { app.data = next; store.save(next, m => ctx.say(m, true)); ctx.reconcile(); syncWidget(next); scheduleUpload(() => app.data); render(); },
  /** Commit a change and offer Undo in the snackbar. */
  undoable(next, message) {
    const prev = app.data;
    ctx.commit(next);
    snack(message, () => { ctx.commit(prev); snack('Undone.'); });
  },
  reconcile() { clearTimeout(reconcileTimer); reconcileTimer = setTimeout(() => reconcile(app.data), RECONCILE_DELAY); },
  go(view, opts = {}) {
    lists.flushBody(app, ctx);
    app.ui.look = 0;
    if (!opts.keepDraft && view !== 'edit') app.ui.draft = null;
    if (!opts.keepMsg) app.msg = null;
    if (app.view !== 'edit') app.ui.prevView = app.view;
    stopMic(app);
    Object.assign(app.ui, { setPage: null, pace: null, hedit: null, modeOpen: false, confirmDel: false, pendingImport: null, reasons: null, sheet: null, drawer: false });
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
  ...now.actions, ...switcher.actions, ...folders.actions, ...tasks.actions, ...add.actions, ...edit.actions, ...habits.actions, ...day.actions, ...lists.actions, ...settings.actions, ...drawer.actions, ...ask.actions, ...fit.actions, ...stale.actions, ...morning.actions, ...files.actions, ...waiting.actions,
  go: el => {
    // The Tasks tab always opens All (lists and tags stay in the menu).
    if (el.dataset.tab && el.dataset.v === 'tasks') { app.ui.filter = { kind: 'smart', value: 'all' }; app.ui.query = ''; }
    ctx.go(el.dataset.v);
  },
  'quick:close': () => closeQuick(),
};

function navHtml() {
  const cur = NAV_OF[app.view] || app.view, due = dueNow(app.data).length;
  return TABS.map(([v, label, ic]) => `<button data-act="go" data-v="${v}" data-tab="1" aria-current="${cur === v}">${icon(ic, 24)}${label}${v === 'habits' && due ? `<span class="badge calm">${due}</span>` : ''}</button>`).join('');
}

let quickClosing = false;
async function closeQuick() {
  if (quickClosing) return;
  quickClosing = true;
  stopMic(app);
  await closeQuickAdd(app.data, store.flush);
}

/** Pop-up mode: the add sheet, then the deadline question; closes itself when both are done. */
function renderQuick() {
  if (app.ui.qdone) { $('app').innerHTML = `<div class="qdone" role="status">${icon('check', 26)}<b>${app.ui.qdone}</b></div>`; $('nav').innerHTML = ''; return; }
  const asking = app.view === 'ask' && ask.hasQuestion(app);
  if (!app.ui.sheet && !asking) { $('app').innerHTML = ''; $('nav').innerHTML = ''; closeQuick(); return; }
  $('app').innerHTML = asking
    ? `<div class="scrim sheet-scrim" data-act="quick:close"></div><section class="sheet quickask" role="dialog" aria-label="Deadline">${ask.view(app)}</section>`
    : add.sheet(app);
  $('nav').innerHTML = '';
}

/** While paused, redraw the moment the pause runs out, so Now and the widget come back by themselves. */
let pauseTimer = null;
function armPauseEnd() {
  clearTimeout(pauseTimer);
  const p = activePause(app.data);
  if (p) pauseTimer = setTimeout(() => { render(); syncWidget(app.data); }, p.to - Date.now() + 500);
}

function render(opts = {}) {
  armPauseEnd();
  if (app.ui.sheet && $('qa')) app.ui.sheet = { ...app.ui.sheet, text: $('qa').value };
  if (app.quick) return renderQuick();
  const f = FAB[app.view], hidden = app.ui.sheet || (app.view === 'habits' && app.ui.hedit) || (app.view === 'lists' && app.ui.listOpen) || (app.view === 'now' && app.ui.nowList);
  const fab = f && !hidden ? `<button class="fab" data-act="${f[0]}" aria-label="${f[1]}">${icon('plus', 28)}</button>` : '';
  const page = withPause(VIEWS[app.view].view(app), activePause(app.data), app.view);
  $('app').innerHTML = `<main class="page">${page}</main>${fab}${add.sheet(app)}${drawer.drawer(app)}`;
  $('nav').innerHTML = navHtml();
  app.ui.seen = app.view === 'tasks' ? new Set([...document.querySelectorAll('.trow[data-id]')].map(li => li.dataset.id)) : null;
  if (opts.keepFocus) { const el = $(opts.keepFocus); if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } }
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
document.addEventListener('submit', e => { e.preventDefault(); const f = e.target.closest('[data-submit]'); if (f) run(f.dataset.submit, f); });
document.addEventListener('change', e => { const el = e.target.closest('[data-change]'); if (el) run(el.dataset.change, el); });
document.addEventListener('visibilitychange', () => { if (document.hidden) { lists.flushBody(app, ctx); store.flush(); } });
window.addEventListener('pagehide', () => store.flush());

async function onBack(App) {
  if (app.quick) return closeQuick();
  if (app.ui.sheet) { stopMic(app); await closeSheet(); app.ui.sheet = null; return render(); }
  if (app.ui.drawer) { await closeDrawer(); app.ui.drawer = false; return render(); }
  if (app.view === 'now' && app.ui.nowList) { lists.flushBody(app, ctx); app.ui.nowList = null; return render(); }
  if (app.view === 'now') return App.minimizeApp();
  if (app.view === 'lists' && app.ui.listOpen) { lists.flushBody(app, ctx); app.ui.listOpen = null; return render(); }
  if (settings.backFromPage(app, ctx)) return;
  if (app.view === 'totals') return ctx.go('day');
  ctx.go(app.view === 'edit' || app.view === 'settings' ? (app.ui.prevView === 'edit' ? 'tasks' : app.ui.prevView || 'tasks') : 'now');
}

enableRowSwipe((id, dir, li) => tasks.onSwipe(id, dir, li, app, ctx).catch(e => { console.error('swipe failed', e); render(); }));
enableCardSwipe(d => { if (app.view === 'now' && !app.ui.sheet) { app.ui.look = (app.ui.look || 0) + d; render(); } });
enableOverlayDrag({
  onSheetClose: () => { stopMic(app); app.ui.sheet = null; app.msg = null; render(); },
  onDrawerClose: () => { app.ui.drawer = false; render(); },
});
document.addEventListener('visibilitychange', () => { if (document.hidden) hideSnack(); });

const QDONE_MS = 900;
const WIDGET_CHEERS = ['Nice.', 'One less.', 'Done.', 'Good work.'];

/** The widget's Done button: tick the step it showed (only if it is still the current one), say so, close. */
async function doneFromWidget(stepId) {
  const c = now.current(app.data);
  if (c && c.s.id === stepId) {
    // The same between-tasks break Now offers (it waits at the top of Now); the widget closes, so it also comes as a notification.
    const brk = breakFor(app.data, minsOf(c.s));
    const done = completeStep(app.data, c.t.id, c.s.id, null);
    app.data = brk ? offerBreak(done, brk.id) : done;
    store.save(app.data);
    haptic('medium');
    app.ui.qdone = WIDGET_CHEERS[Math.floor(Math.random() * WIDGET_CHEERS.length)];
    if (brk) await notifyNow(breakNotification(app.data, brk));
  } else {
    app.ui.qdone = 'Already updated.';
  }
  render();
  await wait(QDONE_MS);
  closeQuick();
}

/** The widget's pause button: pause for an hour, or end the pause when paused. Reminders are redone before closing. */
async function pauseFromWidget() {
  const p = activePause(app.data);
  app.data = p ? endPause(app.data) : startPause(app.data, PAUSE_DEFAULT);
  store.save(app.data);
  haptic('medium');
  app.ui.qdone = p ? 'Welcome back.' : `Paused until ${clock(activePause(app.data).to)}`;
  render();
  await reconcile(app.data);
  await wait(QDONE_MS);
  closeQuick();
}

async function bootQuick(mode) {
  app.quick = true;
  document.documentElement.classList.add('quick');
  app.data = await store.load();
  if (mode.pause) { markBooted({ quick: true }); return pauseFromWidget(); }
  if (mode.doneStep) { markBooted({ quick: true }); return doneFromWidget(mode.doneStep); }
  add.openSheet(app);
  render();
  markBooted({ quick: true });
  setTimeout(() => $('qa') && $('qa').focus(), 80);
  const App = plugin('App');
  if (App) App.addListener('backButton', () => onBack(App));
}

async function boot() {
  const mode = await quickMode();
  if (mode) return bootQuick(mode);
  try { if (isNative && (await applyReady() || await healOnBoot())) return; } catch (e) { console.error('applying update failed', e); }
  app.data = await store.load();
  render();
  syncWidget(app.data);
  markBooted();
  const App = plugin('App');
  if (App) {
    App.addListener('backButton', () => onBack(App));
    App.addListener('pause', () => { store.flush(); uploadNow(app.data); });
    App.addListener('resume', async () => {
      await store.flush();
      // The speech popup and the mic permission prompt pause the app; reloading now would lose the words.
      if (app.ui.listening || app.ui.rec || app.ui.picking) { app.ui.picking = false; return; }
      try { if (await applyReady()) return; } catch (e) { console.error('applying update failed', e); }
      // The widget's pop-up may have added tasks while this screen was in the background.
      const fresh = await store.reload();
      if (fresh) app.data = fresh;
      render(); ctx.reconcile(); syncWidget(app.data); maybeCheckForUpdate(); pullInbox();
    });
  }
  const ln = plugin('LocalNotifications');
  if (ln) {
    try { const p = await ln.checkPermissions(); if (p.display === 'prompt' || p.display === 'prompt-with-rationale') await ln.requestPermissions(); } catch (e) { console.error('notification permission failed', e); }
    await registerActions();
    // A habit reminder's Done button records the habit; any other tap opens Now.
    ln.addListener('localNotificationActionPerformed', a => {
      const ex = (a && a.notification && a.notification.extra) || {};
      if (a && a.actionId === 'done' && ex.habitId) { ctx.commit(logHabit(app.data, ex.habitId, true, new Date(), ex.date)); snack('Habit done.'); return; }
      ctx.go(ex.open === 'morning' ? 'morning' : 'now'); // the 8:30 card opens the Morning screen
    });
  }
  reconcile(app.data);
  catchUpOrCheck();
  pullInbox();
}

/** Tasks sent from Claude Code. Skipped while something is being typed or edited; the next resume picks them up. */
async function pullInbox() {
  const typing = document.activeElement && /INPUT|TEXTAREA/.test(document.activeElement.tagName);
  const busy = app.ui.sheet || app.view === 'edit' || app.ui.drawer || typing;
  if (busy || !app.data.settings.inboxCode) return;
  const { msg } = await checkInbox(app, ctx);
  if (msg) snack(msg);
  uploadNow(app.data); // Claude sees the result (and any skipped edits) straight away; sends nothing if unchanged

}

/** On the version built into the APK, fetch the latest now and switch to it at once if nothing is open. */
async function catchUpOrCheck() {
  try {
    if (!(await runningBuiltIn())) return maybeCheckForUpdate();
    localStorage.setItem(LAST_CHECK, String(Date.now()));
    const msg = await checkForUpdate();
    const busy = app.ui.sheet || app.view === 'edit' || (document.activeElement && /INPUT|TEXTAREA/.test(document.activeElement.tagName));
    if (/downloaded/.test(msg) && !busy) { await store.flush(); await applyReady(); }
  } catch (e) { console.error('catch-up update failed', e); }
}

boot().catch(e => { window.__otnFailed = true; console.error('boot failed', e); });
