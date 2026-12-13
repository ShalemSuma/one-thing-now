// Task detail (TickTick style): date chips on top, big title, description, step checklist, property rows.
import { upsertTask, deleteTask, withTinyStart, uid, completeTask } from '../tasks.js';
import { REPEATS } from '../recur.js';
import { minsOf } from '../plan.js';
import { addList } from '../checklists.js';
import { REMINDERS } from '../notify.js';
import { icon } from './icons.js';
import { esc, val, $, options, status, folderClass } from './util.js';
import { startAsk } from './ask.js';
import { folderTree } from '../folders.js';
import { fileSection } from './files.js';
import { switchTo } from '../focus.js';
import { cleanWait, backIn, DEFAULT_WAIT_DAYS, NAME_MAX } from '../waiting.js';

const STAKES = [[3, 'High'], [2, 'Medium'], [1, 'Low']];
const EST = { min: 0, max: 60, def: 15 };
const TASK_EST = { min: 0, max: 240, choices: [0, 5, 10, 15, 30, 60] };
/** A typed minutes value, clamped; 0 is kept (a quick task), blank or junk falls back. */
const minsIn = (raw, lim, fallback) => { const n = raw === '' ? NaN : Math.round(Number(raw)); return Number.isFinite(n) ? Math.min(lim.max, Math.max(lim.min, n)) : fallback; };
const chipLabel = m => (m === 0 ? 'Quick · 0' : m < 60 ? m + ' min' : m / 60 + ' h');

const NEW_LIST = '__new';
/** None, the lists there are, or a new one named after the task. */
const listChoices = (data, d) => ({ '': 'None', ...Object.fromEntries((data.checklists || []).map(l => [l.id, l.name])), [NEW_LIST]: '+ New list for this task' });

function prop(ic, label, control, forId = '') {
  return `<div class="prop">${icon(ic, 20)}<${forId ? `label for="${forId}"` : 'span'} class="lbl">${label}</${forId ? 'label' : 'span'}>${control}</div>`;
}

function stepRow(s, i) {
  return `<li class="srow${s.done ? ' done' : ''}"><span class="dot"></span>
    <input id="st-${i}" value="${esc(s.text)}" placeholder="Next step, starting with a verb" aria-label="Step ${i + 1}"${s.done ? ' disabled' : ''}>
    <input class="mins" id="se-${i}" type="number" inputmode="numeric" min="${EST.min}" max="${EST.max}" value="${s.est}" aria-label="Minutes for step ${i + 1}"><span class="mut small">min</span>
    <button class="ib" data-act="edit:rm" data-i="${i}" aria-label="Remove step ${i + 1}">${icon('close', 18)}</button></li>`;
}

export function view(app) {
  const d = app.ui.draft;
  if (!d) return '<p class="status">Nothing to edit.</p>';
  const isNew = !app.data.tasks.some(t => t.id === d.id);
  const tree = folderTree({ ...app.data, lists: [...app.data.lists, d.list] });
  const lists = Object.fromEntries([['Inbox', 'Inbox'], ...tree.map(f => [f.path, `${'\u2002\u2002'.repeat(f.depth)}${f.name}`])]);
  const back = isNew ? 'sheet' : fromNow(app) ? 'now' : 'tasks';
  const minutes = d.steps.filter(s => !s.done).reduce((a, s) => a + (Number(s.est) || 0), 0);
  return `<header class="top"><button class="ib" data-act="edit:back" data-v="${back}" aria-label="Back">${icon('back')}</button>
      <span class="dchip ${folderClass(d, app.data.lists)}" style="color:var(--ink)"><i class="ldot"></i><select id="e-list" aria-label="List" style="background:none;border:none;padding:8px 0;width:auto;font-weight:600;font-size:14px">${options(lists, d.list)}</select></span>
      <span class="sp"></span>
      ${isNew || d.done ? '' : `<button class="btn sm donow" data-act="edit:now">${icon('target', 16)}Do it now</button>`}
      ${isNew ? '' : `<button class="ib" data-act="edit:del" aria-label="Delete task">${icon('trash')}</button>`}</header>
    ${app.ui.confirmDel ? `<div class="confirm"><p style="margin:0 0 10px">Delete "${esc(d.title)}" for good?</p><div class="row"><button class="btn danger" data-act="edit:delyes">Delete</button><button class="btn" data-act="edit:delno">Keep</button></div></div>` : ''}
    <div class="dhead">
      ${isNew || d.done ? '<span style="width:12px"></span>' : `<button class="cb ${folderClass(d, app.data.lists)}" data-act="edit:complete" aria-label="Mark task done"></button>`}
      <div class="dates">
        <label class="dchip${d.due ? '' : ' none'}">${icon('calendar', 16)}<input id="e-due" type="date" value="${esc(d.due)}" aria-label="Hard deadline"></label>
        <label class="dchip${d.time ? '' : ' none'}">${icon('clock', 16)}<input id="e-time" type="time" value="${esc(d.time)}" aria-label="Time"></label>
      </div>
    </div>
    ${status(app.msg)}
    <input class="titlein" id="e-title" value="${esc(d.title)}" placeholder="What needs doing?" aria-label="Task name">
    <textarea class="descin" id="e-notes" rows="3" placeholder="Description" aria-label="Description">${esc(d.notes)}</textarea>
    ${d.steps.length ? '' : `<p class="ghead">Time it takes</p>
    <div class="estrow pad"><div class="chiprow">${TASK_EST.choices.map(m => `<button class="chip" aria-pressed="${minsOf(d) === m}" data-act="edit:est" data-m="${m}">${chipLabel(m)}</button>`).join('')}</div>
      <label class="small mut" for="e-est">Or minutes</label><input id="e-est" class="mins" type="number" inputmode="numeric" min="${TASK_EST.min}" max="${TASK_EST.max}" value="${minsOf(d)}"></div>`}
    ${!d.steps.length && minsOf(d) === 0 ? '<p class="small mut pad">Give it a time (the clock at the top) and from then on it jumps to the front of Now. Without a time it waits its turn like any other task.</p>' : ''}
    <p class="ghead" style="display:flex;justify-content:space-between"><span>Steps</span><span>${minutes ? `about ${minutes} min` : ''}</span></p>
    <ul class="steps">${d.steps.map(stepRow).join('')}</ul>
    <button class="link" style="margin-left:16px" data-act="edit:addstep">${icon('plus', 18)}Add step</button>
    ${fileSection(d, { remove: true })}
    <div class="group">
      ${isNew || d.done ? '' : prop('hourglass', 'Waiting on', `<span class="waitin"><input id="e-waiton" value="${esc(d.wait ? d.wait.on : '')}" maxlength="${NAME_MAX}" placeholder="nobody"><input id="e-waitback" type="date" value="${esc(d.wait ? d.wait.back : '')}" aria-label="Check in on"></span>`, 'e-waiton')}
      ${prop('list', 'Items list', `<select id="e-clist">${options(listChoices(app.data, d), d.checklist || '')}</select>`, 'e-clist')}
      ${prop('flag', 'If it is late', `<div class="seg" role="group" aria-label="Stakes">${STAKES.map(([n, l]) => `<button class="s${n}" aria-pressed="${d.stakes === n}" data-act="edit:stakes" data-n="${n}">${l}</button>`).join('')}</div>`)}
      ${prop('bell', 'Reminder', `<select id="e-remind">${options(REMINDERS, d.remind)}</select>`, 'e-remind')}
      ${prop('repeat', 'Repeat', `<select id="e-repeat">${options(REPEATS, d.repeat)}</select>`, 'e-repeat')}
      ${prop('hash', 'Tags', `<input id="e-tags" value="${esc(d.tags.join(', '))}" placeholder="none">`, 'e-tags')}
      ${prop('folder', 'New task list', '<input id="e-newlist" placeholder="optional">', 'e-newlist')}
      ${prop('heart', 'Makes me anxious', `<input type="checkbox" id="e-anx"${d.anxious ? ' checked' : ''}>`, 'e-anx')}
    </div>
    <div class="savebar"><button class="btn pri big wide" data-act="edit:save">${isNew ? 'Add task' : 'Save'}</button></div>`;
}

/** The Waiting on row: no name means not waiting; a name without a day checks in after the usual 3 days. */
function readWait(d) {
  if (!$('e-waiton')) return d.wait || null;
  const on = val('e-waiton').trim();
  if (!on) return null;
  const back = val('e-waitback') || (d.wait && d.wait.back) || backIn(DEFAULT_WAIT_DAYS);
  const same = d.wait && d.wait.on === on;
  return cleanWait({ on, back, since: same ? d.wait.since : backIn(0), nudges: same ? d.wait.nudges : 0 });
}

function read(d) {
  if (!$('e-title')) return d;
  const steps = d.steps.map((s, i) => ({ ...s, text: ($(`st-${i}`) ? $(`st-${i}`).value : s.text).trim(), est: minsIn(val(`se-${i}`), EST, EST.def) }));
  const est = $('e-est') ? minsIn(val('e-est'), TASK_EST, minsOf(d)) : d.est;
  return { ...d, est, title: val('e-title').trim(), due: val('e-due'), time: val('e-time'), remind: val('e-remind'), repeat: val('e-repeat'),
    list: val('e-newlist').trim().slice(0, 60) || val('e-list'),
    checklist: $('e-clist') ? val('e-clist') : d.checklist || '',
    wait: readWait(d),
    tags: val('e-tags').split(/[,\s]+/).map(x => x.trim().replace(/^#/, '').toLowerCase()).filter(Boolean), anxious: $('e-anx').checked, notes: val('e-notes'), steps };
}

/** Opened from the Now card: going back (or saving, finishing, deleting) returns to Now. */
const fromNow = app => app.ui.prevView === 'now';
const home = app => (fromNow(app) ? 'now' : 'tasks');

export const actions = {
  'edit:est': (el, app, ctx) => { app.ui.draft = { ...read(app.ui.draft), est: Number(el.dataset.m) }; ctx.render(); },
  'edit:open': (el, app, ctx) => { const t = app.data.tasks.find(x => x.id === el.dataset.id); if (t) { app.ui.draft = t; app.msg = null; ctx.go('edit', { keepDraft: true }); } },
  'edit:back': (el, app, ctx) => {
    ctx.go(el.dataset.v === 'sheet' ? (app.ui.prevView || 'tasks') : home(app));
  },
  'edit:stakes': (el, app, ctx) => { app.ui.draft = { ...read(app.ui.draft), stakes: Number(el.dataset.n) }; ctx.render(); },
  'edit:addstep': (el, app, ctx) => {
    const d = read(app.ui.draft);
    app.ui.draft = { ...d, steps: [...d.steps, { id: uid(), text: '', est: EST.def, done: false, actual: null }] };
    ctx.render(); const i = app.ui.draft.steps.length - 1; if ($(`st-${i}`)) $(`st-${i}`).focus();
  },
  'edit:rmfile': (el, app, ctx) => { const d = read(app.ui.draft); app.ui.draft = { ...d, files: (d.files || []).filter(f => f.id !== el.dataset.file) }; ctx.say('Removed from the task. Save to keep the change.'); ctx.render(); },
  'edit:rm': (el, app, ctx) => { const d = read(app.ui.draft); app.ui.draft = { ...d, steps: d.steps.filter((_, i) => i !== Number(el.dataset.i)) }; ctx.render(); },
  'edit:del': (el, app, ctx) => { app.ui.draft = read(app.ui.draft); app.ui.confirmDel = true; ctx.render(); },
  'edit:delno': (el, app, ctx) => { app.ui.draft = read(app.ui.draft); app.ui.confirmDel = false; ctx.render(); },
  'edit:delyes': (el, app, ctx) => { const d = app.ui.draft; ctx.go(home(app)); ctx.undoable(deleteTask(app.data, d.id), `Deleted "${d.title}".`); },
  'edit:complete': (el, app, ctx) => { const d = app.ui.draft; ctx.go(home(app)); ctx.undoable(completeTask(app.data, d.id), `"${d.title}" done.`); },
  /** Make this the task on Now (keeping any edits made here), then go there. */
  'edit:now': (el, app, ctx) => {
    const d = read(app.ui.draft);
    app.ui.draft = d;
    if (!d.title) return ctx.say('Give the task a name.', true);
    if (d.remind !== 'none' && !d.due) return ctx.say('A reminder needs a deadline. Set a date or turn the reminder off.', true);
    if (d.repeat !== 'none' && !d.due) return ctx.say('A repeating task needs a first date.', true);
    const saved = upsertTask(app.data, withTinyStart({ ...d, wait: null, checklist: d.checklist === NEW_LIST ? '' : d.checklist, steps: d.steps.filter(s => s.text) }));
    app.ui.look = 0;
    ctx.commit(switchTo(saved, d.id));
    ctx.go('now');
  },
  'edit:save': (el, app, ctx) => {
    const d = read(app.ui.draft);
    app.ui.draft = d;
    if (!d.title) return ctx.say('Give the task a name.', true);
    if (d.remind !== 'none' && !d.due) return ctx.say('A reminder needs a deadline. Set a date or turn the reminder off.', true);
    if (d.repeat !== 'none' && !d.due) return ctx.say('A repeating task needs a first date.', true);
    const made = d.checklist === NEW_LIST ? addList(app.data, d.title) : { data: app.data, id: d.checklist };
    const t = withTinyStart({ ...d, checklist: made.id || '', steps: d.steps.filter(s => s.text) });
    const isNew = !app.data.tasks.some(x => x.id === t.id);
    ctx.say(d.checklist === NEW_LIST && made.id ? 'Saved, with a new list. Add its items in Lists.' : 'Saved.');
    ctx.commit(upsertTask(made.data, t));
    if (isNew && !t.due && startAsk(app, ctx, [t.id], { keepMsg: true })) return;
    ctx.go(t.due || fromNow(app) ? 'now' : 'tasks', { keepMsg: true });
  },
};
