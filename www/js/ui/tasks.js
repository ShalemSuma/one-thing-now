// Task list (TickTick style): collapsible date sections, priority-coloured checkboxes, date on the right.
import { filterTasks, groupLabel, completeTask, reopenTask, postponeTask } from '../tasks.js';
import { completeRow, collapse, swipeBg } from './motion.js';
import { parseD, fmtTime, iso, addDays, startOfDay } from '../dates.js';
import { tally } from '../checklists.js';
import { icon } from './icons.js';
import { DEFAULT_FILTER, filterTitle } from './drawer.js';
import { esc, val, status, topbar, MENU, folderClass } from './util.js';
import { staleCard } from './stale.js';
import { shortDay } from '../morning.js';
import { isAway } from '../waiting.js';
import { inFolder, shortLabel, parentOf, leaf, parts, MAX_DEPTH, byTopFolder } from '../folders.js';

// By date (the sections below) or by folder, remembered on this phone. Folder view only where it means something:
// the smart lists (All, Today, …), not inside a folder or a tag.
const BY_KEY = 'otn.tasksBy';
const byFolder = () => { try { return localStorage.getItem(BY_KEY) === 'folder'; } catch (e) { return false; } };
const canGroup = f => f.kind === 'smart';

const GROUP_ORDER = ['Still open', 'Today', 'Tomorrow', 'Next 7 days', 'Later', 'No deadline', 'Waiting on'];
const isFolderView = f => f.kind === 'list' && f.value !== 'Inbox';
const DONE_SHOWN = 30;
// In the All view, far-off groups start folded so the backlog does not shout.
const FOLDED_IN_ALL = ['Later', 'No deadline'];
const shutOf = app => app.ui.shut || ((app.ui.filter || DEFAULT_FILTER).value === 'all' ? FOLDED_IN_ALL : []);

export function whenLabel(t, now = startOfDay(new Date())) {
  if (isAway(t, iso(now))) return { text: `Back ${shortDay(t.wait.back).replace(/ \w+$/, '')}`, cls: 'wait' }; // its check-in day, not its date
  if (!t.due) return { text: '', cls: '' };
  const d = parseD(t.due), time = t.time ? fmtTime(t.time) : '';
  if (t.due === iso(now)) return { text: time || 'Today', cls: 'today' };
  if (t.due === iso(addDays(now, 1))) return { text: `Tomorrow${time ? ' ' + time : ''}`, cls: '' };
  const short = d <= addDays(now, 6) && d > now ? d.toLocaleDateString(undefined, { weekday: 'short' }) : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  return { text: short, cls: d < now ? 'over' : '' };
}

/** A small mark on tasks with a list of items attached: ticked of total. */
function listMark(t, lists) {
  const l = t.checklist && lists.find(x => x.id === t.checklist);
  if (!l) return '';
  const { done, total } = tally(l);
  return `<span>${icon('list', 13)}${total ? `${done}/${total}` : ''}</span>`;
}

export function row(t, { folder = null, enter = null, lists = [], folders = [] } = {}) {
  const kc = folderClass(t, folders);
  const w = whenLabel(t);
  const doneSteps = t.steps.filter(s => s.done).length;
  const meta = [
    t.steps.length ? `<span>${icon('check', 13)}${doneSteps}/${t.steps.length}</span>` : '',
    listMark(t, lists),
    t.files && t.files.length ? `<span>${icon('clip', 13)}${t.files.length}</span>` : '',
    t.repeat !== 'none' ? `<span>${icon('repeat', 13)}</span>` : '',
    t.remind !== 'none' && t.due ? `<span>${icon('bell', 13)}</span>` : '',
    t.stakes === 3 && !t.done ? `<span class="hi" aria-label="High stakes">${icon('flag', 13)}</span>` : '',
    t.list !== 'Inbox' && t.list !== folder ? `<span class="${kc}"><i class="ldot"></i>${esc(shortLabel(t.list))}</span>` : '',
    ...t.tags.map(x => `<span class="pill">${esc(x)}</span>`),
    t.anxious ? '<span class="pill warm">go small</span>' : '',
    t.dropped ? '<span class="pill">let go</span>' : '',
    t.wait && !t.done ? `<span class="pill wait">${icon('hourglass', 13)}${esc(t.wait.on)}</span>` : '',
  ].filter(Boolean).join('');
  const cb = t.done ? `<button class="cb on" aria-label="Reopen ${esc(t.title)}" data-act="tasks:reopen" data-id="${t.id}"></button>`
    : `<button class="cb ${kc}" aria-label="Complete ${esc(t.title)}" data-act="tasks:complete" data-id="${t.id}"></button>`;
  const anim = enter === null ? '' : ` enter" style="--i:${enter}`;
  return `<li class="trow${t.done ? ' done' : ''}${anim}" data-id="${t.id}">${t.done ? '' : swipeBg()}<div class="fg">${cb}<button class="tmain" data-act="edit:open" data-id="${t.id}">
    <span class="tx"><span class="ttitle">${esc(t.title)}</span>${meta ? `<span class="meta">${meta}</span>` : ''}</span>
    ${w.text ? `<span class="when ${w.cls}">${esc(w.text)}</span>` : ''}</button></div></li>`;
}

/**
 * One top folder in the By folder view. Folders start folded, so all of them fit on the screen; tapping one opens it
 * and folds the one that was open. Folded, it shows when its next task is due. The arrow opens the folder itself.
 */
function folderGroup(app, path, items, counter) {
  const open = app.ui.openFolder === path;
  const seen = app.ui.seen, enterOf = t => (seen && seen.has(t.id) ? null : counter.n++);
  const dot = path === 'Inbox' ? icon('inbox', 16) : `<i class="ldot ${folderClass({ list: path }, app.data.lists)}"></i>`;
  const next = open ? null : whenLabel(items[0]);
  return `<div class="sechead fgroup"><button class="sec hfold${open ? '' : ' shut'}" data-act="tasks:folder" data-path="${esc(path)}" aria-expanded="${open}">${icon('chevron', 16)}${dot}${esc(leaf(path))}${next && next.text ? `<span class="fnext ${next.cls}">${esc(next.text)}</span>` : ''}<span class="n">${items.length}</span></button>
    <button class="ib" data-act="drawer:pick" data-k="list" data-val="${esc(path)}" aria-label="Open ${esc(leaf(path))}">${icon('right', 18)}</button></div>
    ${open ? `<ul class="list">${items.map(t => row(t, { folder: path, enter: enterOf(t), lists: app.data.checklists || [], folders: app.data.lists })).join('')}</ul>` : ''}`;
}

/** Date or folder: two chips at the top of the smart lists. */
const groupSwitch = on => `<div class="chiprow bytoggle" role="group" aria-label="Group tasks">
  <button class="chip" aria-pressed="${!on}" data-act="tasks:by" data-by="date">${icon('calendar', 15)}By date</button>
  <button class="chip" aria-pressed="${on}" data-act="tasks:by" data-by="folder">${icon('folder', 15)}By folder</button></div>`;

function section(app, name, items, extraCls = '', counter = { n: 0 }) {
  const shut = shutOf(app).includes(name);
  const seen = app.ui.seen;
  const enterOf = t => (seen && seen.has(t.id) ? null : counter.n++);
  return `<button class="sec ${extraCls}${shut ? ' shut' : ''}" data-act="tasks:fold" data-g="${esc(name)}" aria-expanded="${!shut}">${icon('chevron', 16)}${esc(name)}<span class="n">${items.length}</span></button>
    ${shut ? '' : `<ul class="list">${items.map(t => row(t, { folder: (app.ui.filter || DEFAULT_FILTER).kind === 'list' ? app.ui.filter.value : null, enter: enterOf(t), lists: app.data.checklists || [], folders: app.data.lists })).join('')}</ul>`}`;
}

/** Under a folder's title: the way back up, and the folders inside it. */
function folderBar(app, path) {
  const up = parentOf(path);
  const crumb = up ? `<button class="link sm crumb" data-act="drawer:pick" data-k="list" data-val="${esc(up)}">${icon('back', 14)}${esc(leaf(up))}</button>` : '';
  const kids = app.data.lists.filter(l => parentOf(l) === path);
  const chips = kids.map(k => `<button class="chip" data-act="drawer:pick" data-k="list" data-val="${esc(k)}">${icon('folder', 15)}${esc(leaf(k))}</button>`).join('');
  const add = parts(path).length < MAX_DEPTH ? `<button class="chip" data-act="folder:new" data-path="${esc(path)}">${icon('plus', 14)}Folder</button>` : '';
  return `<div class="fbar">${crumb}<div class="chiprow">${chips}${add}</div></div>`;
}

export function view(app) {
  const f = app.ui.filter || DEFAULT_FILTER;
  const list = filterTasks(app.data.tasks, f, app.ui.query || '');
  const grouping = canGroup(f) && !app.ui.query, folderMode = grouping && byFolder();
  const groups = GROUP_ORDER.map(g => [g, list.filter(t => groupLabel(t) === g)]).filter(([, ts]) => ts.length);
  const done = app.data.tasks.filter(t => t.done && (f.kind !== 'list' || inFolder(t.list, f.value))).sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0)).slice(0, DONE_SHOWN);
  const searching = app.ui.searching || app.ui.query;
  // A finished folder (nothing open, only done tasks): its done tasks are what you came for, so they start unfolded.
  const showDone = app.ui.showDone ?? (isFolderView(f) && !list.length);
  const counter = { n: 0 };
  const isFolder = f.kind === 'list' && f.value !== 'Inbox';
  const right = `<button class="ib" data-act="tasks:search-toggle" aria-label="Search">${icon('search')}</button>${isFolder ? `<button class="ib" data-act="folder:menu" data-path="${esc(f.value)}" aria-label="Folder options">${icon('more')}</button>` : ''}`;
  const undated = app.data.tasks.filter(t => !t.done && !t.due).length;
  const more = !app.ui.query && undated && f.kind === 'smart' && ['today', 'tomorrow', 'week'].includes(f.value)
    ? `<p><button class="btn pri" data-act="ask:open">${icon('calendar', 18)}Add deadlines</button></p><p><button class="link" data-act="drawer:pick" data-k="smart" data-val="all">See all ${undated} without a deadline</button></p>` : '';
  const empty = app.ui.query ? `<div class="empty">${icon('check', 56)}<b>No matches</b>Try another word.</div>`
    : more ? `<div class="empty">${icon('check', 56)}<b>Nothing due</b>Your other tasks have no deadline.${more}</div>`
    : `<div class="empty">${icon('check', 56)}<b>All clear</b>Tap + to add something.</div>`;
  return `${topbar(filterTitle(f), { left: MENU, right })}
    ${searching ? `<div class="search">${icon('search', 18)}<input id="q" type="search" placeholder="Search tasks" value="${esc(app.ui.query || '')}" data-input="tasks:search" aria-label="Search tasks"></div>` : ''}
    ${isFolder ? folderBar(app, f.value) : ''}
    ${status(app.msg)}
    ${app.ui.query ? '' : staleCard(app)}
    ${grouping && list.length ? groupSwitch(folderMode) : ''}
    ${(folderMode ? byTopFolder(list, app.data.lists).map(g => folderGroup(app, g.path, g.tasks, counter)) : groups.map(([g, ts]) => section(app, g, ts, '', counter))).join('') || empty}
    ${done.length ? section({ ...app, ui: { ...app.ui, shut: showDone ? [] : ['Completed'] } }, 'Completed', done, '', counter).replace('tasks:fold', 'tasks:done-toggle') : ''}`;
}

export const actions = {
  'tasks:fold': (el, app, ctx) => {
    const g = el.dataset.g, shut = shutOf(app);
    app.ui.shut = shut.includes(g) ? shut.filter(x => x !== g) : [...shut, g];
    ctx.render();
  },
  'tasks:folder': (el, app, ctx) => {
    const path = el.dataset.path;
    app.ui.openFolder = app.ui.openFolder === path ? null : path;
    ctx.render();
    const head = [...document.querySelectorAll('[data-act="tasks:folder"]')].find(b => b.dataset.path === path);
    if (head && app.ui.openFolder) head.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  },
  'tasks:by': (el, app, ctx) => {
    try { localStorage.setItem(BY_KEY, el.dataset.by === 'folder' ? 'folder' : 'date'); } catch (e) { console.error('could not remember the grouping', e); }
    ctx.render();
  },
  'tasks:done-toggle': (el, app, ctx) => { app.ui.showDone = el.getAttribute('aria-expanded') !== 'true'; ctx.render(); },
  'tasks:search-toggle': (el, app, ctx) => { app.ui.searching = !app.ui.searching; if (!app.ui.searching) app.ui.query = ''; ctx.render({ keepFocus: app.ui.searching ? 'q' : null }); },
  'tasks:search': (el, app, ctx) => { app.ui.query = val('q'); ctx.render({ keepFocus: 'q' }); },
  'tasks:complete': async (el, app, ctx) => {
    const id = el.dataset.id, t = app.data.tasks.find(x => x.id === id);
    if (!t || !(await completeRow(el.closest('.trow')))) return;
    ctx.undoable(completeTask(app.data, id), t.repeat !== 'none' ? `"${t.title}" done. Next one scheduled.` : `"${t.title}" done.`);
  },
  'tasks:reopen': (el, app, ctx) => ctx.commit(reopenTask(app.data, el.dataset.id)),
};

/** Swipe right completes, swipe left moves to tomorrow. Both can be undone. */
export async function onSwipe(id, dir, li, app, ctx) {
  const t = app.data.tasks.find(x => x.id === id);
  if (!t) return;
  await collapse(li);
  if (dir === 'right') ctx.undoable(completeTask(app.data, id), `"${t.title}" done.`);
  else ctx.undoable(postponeTask(app.data, id), `"${t.title}" moved to tomorrow.`);
}
