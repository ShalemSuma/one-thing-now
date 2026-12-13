// Side drawer (TickTick style): smart lists, your lists, tags, settings.
import { filterTasks } from '../tasks.js';
import { splitFolders, leaf, pathLabel } from '../folders.js';
import { icon } from './icons.js';
import { esc } from './util.js';
import { closeDrawer } from './motion.js';

export const SMART = { today: ['Today', 'today'], tomorrow: ['Tomorrow', 'sunrise'], week: ['Next 7 days', 'week'], inbox: ['Inbox', 'inbox'], waiting: ['Waiting on', 'hourglass'], all: ['All', 'all'] };
export const DEFAULT_FILTER = { kind: 'smart', value: 'all' }; // the Tasks tab shows everything
const TAGS_OPEN = 'otn.tagsOpen'; // remembered on this phone
const flag = (key, dflt) => { try { const v = localStorage.getItem(key); return v === null ? dflt : v === '1'; } catch (e) { return dflt; } };
const setFlag = (key, on) => { try { localStorage.setItem(key, on ? '1' : '0'); } catch (e) { console.error('could not remember the menu', e); } };
const tagsOpen = () => flag(TAGS_OPEN, false);
const FOLDERS_OPEN = 'otn.foldersOpen', DONE_OPEN = 'otn.finishedOpen';
const foldersOpen = () => flag(FOLDERS_OPEN, true), finishedOpen = () => flag(DONE_OPEN, false);
const SHUT_KEY = 'otn.foldersShut'; // folded folders, remembered on this phone
const shutFolders = () => { try { const v = JSON.parse(localStorage.getItem(SHUT_KEY)); return Array.isArray(v) ? v : []; } catch (e) { return []; } };

export function filterTitle(f) {
  if (f.kind === 'smart') return (SMART[f.value] || SMART.all)[0];
  return f.kind === 'tag' ? `#${f.value}` : leaf(f.value);
}

const count = (app, f) => filterTasks(app.data.tasks, f).length;

function item(app, f, label, ic) {
  const cur = app.ui.filter || DEFAULT_FILTER;
  const on = app.view === 'tasks' && cur.kind === f.kind && cur.value === f.value;
  const n = count(app, f);
  return `<button class="ditem" aria-current="${on}" data-act="drawer:pick" data-k="${f.kind}" data-val="${esc(f.value)}">${icon(ic)}<span>${esc(label)}</span><span class="n">${n || ''}</span></button>`;
}

/** One folder row: indented by depth, a fold arrow if it has folders inside, the count includes them. */
function folderRow(app, f, shut) {
  const cur = app.ui.filter || DEFAULT_FILTER;
  const on = app.view === 'tasks' && cur.kind === 'list' && cur.value === f.path;
  const fold = f.hasKids ? `<button class="ffold${shut.includes(f.path) ? ' shut' : ''}" data-act="drawer:fold" data-path="${esc(f.path)}" aria-label="${shut.includes(f.path) ? 'Show' : 'Hide'} folders in ${esc(f.name)}" aria-expanded="${!shut.includes(f.path)}">${icon('chevron', 16)}</button>` : '<span class="ffold"></span>';
  return `<div class="frow${hiddenBy(f.path, shut) ? ' hid' : ''}" data-path="${esc(f.path)}" style="--d:${f.depth}">${fold}<button class="ditem" aria-current="${on}" data-act="drawer:pick" data-k="list" data-val="${esc(f.path)}">${icon('folder')}<span>${esc(f.name)}</span><span class="n">${f.count || ''}</span></button></div>`;
}

const hiddenBy = (path, shut) => shut.some(s => path.startsWith(s + '/'));

/** A finished folder (all its tasks done): where it is and how many done tasks it keeps. Tap to see them. */
function finishedRow(app, f) {
  const cur = app.ui.filter || DEFAULT_FILTER;
  const on = app.view === 'tasks' && cur.kind === 'list' && cur.value === f.path;
  return `<div class="frow" style="--d:0"><span class="ffold"></span><button class="ditem fdone" aria-current="${on}" data-act="drawer:pick" data-k="list" data-val="${esc(f.path)}">${icon('check')}<span>${esc(pathLabel(f.path))}</span><span class="n">${f.done}</span></button></div>`;
}

/** Folders: the live ones as a tree, then the finished ones folded away under Finished. The whole section folds too. */
function folderSection(app) {
  const { active, finished } = splitFolders(app.data), shut = shutFolders(), open = foldersOpen();
  const head = `<div class="dhead"><button class="dfold dfh${open ? '' : ' shut'}" data-act="drawer:folders" aria-expanded="${open}">${icon('chevron', 16)}Folders<span class="n">${active.length}</span></button>
    <button class="dplus" data-act="drawer:newfolder" aria-label="New folder">${icon('plus', 18)}</button></div>`;
  if (!open) return head;
  const done = finished.length ? `<button class="dfold dsub${finishedOpen() ? '' : ' shut'}" data-act="drawer:finished" aria-expanded="${finishedOpen()}">${icon('chevron', 16)}Finished<span class="n">${finished.length}</span></button>
    ${finishedOpen() ? finished.map(f => finishedRow(app, f)).join('') : ''}` : '';
  return `${head}${active.map(f => folderRow(app, f, shut)).join('')}${done}`;
}

export function drawer(app) {
  if (!app.ui.drawer) return '';
  const tags = [...new Set(app.data.tasks.filter(t => !t.done).flatMap(t => t.tags))].sort();
  // Only the first draw slides in; redraws while it is open (folding a folder, a sync) keep it still.
  const still = app.ui.drawer === 'shown' ? ' still' : '';
  return `<div class="scrim drawer-scrim${still}" data-act="drawer:close"></div>
  <aside class="drawer${still}" aria-label="Lists">
    <h2>Tasks</h2>
    ${Object.entries(SMART).filter(([k]) => k !== 'waiting' || count(app, { kind: 'smart', value: k }) || (app.ui.filter && app.ui.filter.value === k))
      .map(([k, [l, ic]]) => item(app, { kind: 'smart', value: k }, l, ic)).join('')}
    ${folderSection(app)}
    ${tags.length ? `<button class="dfold${tagsOpen() ? '' : ' shut'}" data-act="drawer:tags" aria-expanded="${tagsOpen()}">${icon('chevron', 16)}Tags<span class="n">${tags.length}</span></button>
      ${tagsOpen() ? tags.map(t => item(app, { kind: 'tag', value: t }, t, 'tag')).join('') : ''}` : ''}
    <div style="margin-top:auto;padding-top:16px"><button class="ditem" data-act="drawer:morning" aria-current="${app.view === 'morning'}">${icon('sunrise')}<span>Morning</span></button><button class="ditem" data-act="drawer:review" aria-current="${app.view === 'day' || app.view === 'totals'}">${icon('moon')}<span>Review</span></button><button class="ditem" data-act="drawer:settings">${icon('settings')}<span>Settings</span></button></div>
  </aside>`;
}

const FOLD_MS = 170;

/** Fold or unfold without redrawing: the arrow turns and the folders inside slide away or back. */
function foldInPlace(btn, shut) {
  const shutNow = shut.includes(btn.dataset.path);
  btn.classList.toggle('shut', shutNow);
  btn.setAttribute('aria-expanded', String(!shutNow));
  document.querySelectorAll('.drawer .frow[data-path]').forEach(row => {
    const hide = hiddenBy(row.dataset.path, shut), hidden = row.classList.contains('hid');
    if (hide === hidden) return;
    if (!row.animate) { row.classList.toggle('hid', hide); return; }
    if (hide) {
      const h = row.offsetHeight;
      row.animate([{ height: `${h}px`, opacity: 1 }, { height: '0px', opacity: 0 }], { duration: FOLD_MS, easing: 'ease-in' }).onfinish = () => row.classList.add('hid');
    } else {
      row.classList.remove('hid');
      row.animate([{ height: '0px', opacity: 0 }, { height: `${row.offsetHeight}px`, opacity: 1 }], { duration: FOLD_MS, easing: 'ease-out' });
    }
  });
}

/** Redraw with the drawer where it is: no slide-in, same scroll position. */
function redrawInPlace(ctx) {
  const el = document.querySelector('.drawer'), top = el ? el.scrollTop : 0;
  ctx.render();
  const again = document.querySelector('.drawer');
  if (again) again.scrollTop = top;
}

export const actions = {
  'drawer:open': (el, app, ctx) => { app.ui.drawer = true; ctx.render(); app.ui.drawer = 'shown'; },
  'drawer:close': async (el, app, ctx) => { await closeDrawer(); app.ui.drawer = false; ctx.render(); },
  'drawer:pick': async (el, app, ctx) => { if (app.ui.drawer) await closeDrawer(); app.ui.drawer = false; app.ui.filter = { kind: el.dataset.k, value: el.dataset.val }; app.ui.query = ''; app.ui.showDone = undefined; ctx.go('tasks'); },
  'drawer:tags': (el, app, ctx) => { setFlag(TAGS_OPEN, !tagsOpen()); redrawInPlace(ctx); },
  'drawer:folders': (el, app, ctx) => { setFlag(FOLDERS_OPEN, !foldersOpen()); redrawInPlace(ctx); },
  'drawer:finished': (el, app, ctx) => { setFlag(DONE_OPEN, !finishedOpen()); redrawInPlace(ctx); },
  'drawer:fold': (el, app, ctx) => {
    const path = el.dataset.path, shut = shutFolders();
    const next = shut.includes(path) ? shut.filter(p => p !== path) : [...shut, path];
    try { localStorage.setItem(SHUT_KEY, JSON.stringify(next)); } catch (e) { console.error('could not remember folded folders', e); }
    foldInPlace(el, next);
  },
  'drawer:newfolder': async (el, app, ctx) => { await closeDrawer(); app.ui.drawer = false; app.ui.sheet = { kind: 'folder', mode: 'new', path: '' }; app.msg = null; ctx.render(); setTimeout(() => { const i = document.getElementById('fd-name'); if (i) i.focus(); }, 60); },
  'drawer:morning': async (el, app, ctx) => { await closeDrawer(); app.ui.drawer = false; ctx.go('morning'); },
  'drawer:review': async (el, app, ctx) => { await closeDrawer(); app.ui.drawer = false; ctx.go('day'); },
  'drawer:settings': async (el, app, ctx) => { await closeDrawer(); app.ui.drawer = false; ctx.go('settings'); },
};
