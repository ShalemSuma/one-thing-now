// Quick-add bottom sheet (TickTick style): type or speak, see what was understood, send.
// Plan sends the text to Gemini, which plans tasks, deadlines and small steps.
import { quickParse } from '../quickadd.js';
import { listAddOf } from '../listadd.js';
import { addList, addItems } from '../checklists.js';
import { planTasks } from '../ai.js';
import { newTask, upsertTask, taskFromPlan, listKind } from '../tasks.js';
import { folderTree, findFolder, cleanPath, shortLabel } from '../folders.js';
import { folderSheet } from './folders.js';
import { iso, addDays, parseD, fmtDay, fmtTime, startOfDay } from '../dates.js';
import { REPEATS } from '../recur.js';
import { icon } from './icons.js';
import { esc, $, status } from './util.js';
import { closeSheet, haptic } from './motion.js';
import { micButton, toggle as toggleMic, stopAll as stopMic } from './mic.js';
import { startAsk } from './ask.js';
import { parseImport } from '../backup.js';
import { switchSheet } from './switch.js';
import { current } from './now.js';

const currentTaskId = data => { const c = current(data); return c ? c.t.id : ''; };
import { addImported } from './settings.js';
import { newListSheet } from './lists.js';

const STAKE_NAME = { 3: 'High', 2: 'Medium', 1: 'Low' };
const KIND_NAME = { work: 'Work time', life: 'Personal time' };
const TIMES = ['09:00', '12:00', '15:00', '17:00', '20:00'];
const MINUTES = [0, 5, 10, 15, 30, 45, 60, 90, 120];
// set: what was chosen with the buttons; it wins over what was typed. A key that is present (even '') overrides.
const blankSheet = (text = '') => ({ text, set: {}, open: null, busy: false });

export const openSheet = (app, text = '') => { app.ui.sheet = blankSheet(text); };

/** What the task will be: the typed shortcuts, then the buttons on top. */
function understood(app, s) {
  const q = quickParse(s.text), set = s.set || {};
  const pick = (k, typed) => (k in set ? set[k] : typed);
  const list = findFolder(app.data.lists, pick('list', q.list)) || 'Inbox';
  return { ...q, due: pick('date', q.due), time: pick('time', q.time), est: pick('est', q.est), list, stakes: pick('stakes', q.stakes), kind: pick('kind', listKind(app.data, list)) };
}

/** A list's dot: teal for work, lilac for personal, plain grey for the Inbox. */
const dotFor = (list, kind) => `<i class="ldot${list === 'Inbox' ? '' : kind === 'life' ? ' k-life' : ' k-work'}"></i>`;
const minsLabel = m => (m === 0 ? 'Quick · 0' : m < 60 ? `${m} min` : `${m / 60} h`);

/** The settings row: one button per setting, showing its value. */
function settingsRow(app, s) {
  const q = understood(app, s);
  const btn = (k, ic, label, on) => `<button class="chip setc${s.open === k ? ' open' : ''}" aria-pressed="${!!on}" aria-expanded="${s.open === k}" data-act="sheet:panel" data-p="${k}">${ic}${esc(label)}</button>`;
  return `<div class="setrow">
    ${btn('date', icon('calendar', 15), q.due ? fmtDay(parseD(q.due)) : 'Date', q.due)}
    ${btn('time', icon('clock', 15), q.time ? fmtTime(q.time) : 'Time', q.time)}
    ${btn('est', icon('timer', 15), q.est == null ? 'Minutes' : minsLabel(q.est), q.est != null)}
    ${btn('list', dotFor(q.list, q.kind), shortLabel(q.list), q.list !== 'Inbox')}
    ${btn('stakes', icon('flag', 15), q.stakes ? STAKE_NAME[q.stakes] : 'Stakes', q.stakes)}</div>`;
}

const choice = (k, v, label, on) => `<button class="chip" aria-pressed="${!!on}" data-act="sheet:set" data-k="${k}" data-v="${esc(v)}">${label}</button>`;

/** The open setting's choices. */
function panel(app, s) {
  const q = understood(app, s);
  if (s.open === 'date') {
    const now = startOfDay(new Date());
    const nextMon = addDays(now, ((8 - now.getDay()) % 7) || 7);
    const opts = [['Today', iso(now)], ['Tomorrow', iso(addDays(now, 1))], ['Next Monday', iso(nextMon)], ['In a week', iso(addDays(now, 7))]];
    return `<div class="chiprow">${opts.map(([l, d]) => choice('date', d, l, q.due === d)).join('')}
      <label class="chip">${icon('calendar', 16)}<input type="date" data-change="sheet:setin" data-k="date" value="${esc(q.due)}" aria-label="Pick a date"></label>
      ${q.due ? choice('date', '', `${icon('close', 14)}No date`) : ''}</div>`;
  }
  if (s.open === 'time') {
    return `<div class="chiprow">${TIMES.map(t => choice('time', t, esc(fmtTime(t)), q.time === t)).join('')}
      <label class="chip">${icon('clock', 16)}<input type="time" data-change="sheet:setin" data-k="time" value="${esc(q.time)}" aria-label="Pick a time"></label>
      ${q.time ? choice('time', '', `${icon('close', 14)}No time`) : ''}</div>`;
  }
  if (s.open === 'est') {
    return `<div class="chiprow">${MINUTES.map(m => choice('est', m, minsLabel(m), q.est === m)).join('')}
      <label class="chip">min <input type="number" inputmode="numeric" min="0" max="240" data-change="sheet:setin" data-k="est" value="${q.est ?? ''}" aria-label="Minutes" style="width:56px"></label></div>
      ${q.est === 0 ? '<p class="small mut sheethint">Quick task. Set a time and it jumps to the front of Now from then on.</p>' : ''}`;
  }
  if (s.open === 'list') {
    const lists = ['Inbox', ...folderTree({ ...app.data, lists: [...app.data.lists, q.list] }).map(f => f.path)];
    return `<div class="chiprow">${lists.map(l => choice('list', l, `${dotFor(l, listKind(app.data, l))}${esc(shortLabel(l))}`, q.list === l)).join('')}
      <label class="chip">${icon('plus', 14)}<input data-change="sheet:setin" data-k="list" placeholder="New folder" maxlength="120" aria-label="New folder (Work/Client for one inside Work)" style="width:104px"></label></div>
      ${q.list === 'Inbox' ? '' : `<div class="seg sheetkind" role="group" aria-label="Counts as"><span class="small mut">Counts as</span>${Object.entries(KIND_NAME).map(([k, l]) => choice('kind', k, l, q.kind === k)).join('')}</div>`}`;
  }
  if (s.open === 'stakes') {
    return `<div class="chiprow">${[3, 2, 1].map(n => choice('stakes', n, `${STAKE_NAME[n]}${n === 3 ? ': late really hurts' : n === 1 ? ': late is fine' : ''}`, q.stakes === n)).join('')}
      ${q.stakes ? choice('stakes', 0, `${icon('close', 14)}Not set`) : ''}</div>`;
  }
  return '';
}

/** What was typed that has no button: repeat and tags. */
function extrasHtml(app, s) {
  const la = listAddOf(s.text, app.data.checklists || []);
  if (la) return `<span class="pill">${icon('list', 13)}${la.items.length ? `${la.items.length} ${la.items.length === 1 ? 'item' : 'items'} to` : 'Add to'} ${esc(la.name)}${la.listId ? '' : ' (new list)'}</span>`;
  const q = quickParse(s.text);
  return [
    q.repeat !== 'none' && `<span class="pill">${icon('repeat', 13)}${esc(REPEATS[q.repeat])}</span>`,
    ...q.tags.map(t => `<span class="pill">#${esc(t)}</span>`),
  ].filter(Boolean).join('');
}

export function sheet(app) {
  const s = app.ui.sheet;
  if (!s) return '';
  if (s.kind === 'list') return newListSheet(app);
  if (s.kind === 'switch') return switchSheet(app, currentTaskId(app.data));
  if (s.kind === 'folder') return folderSheet(app);
  return `<div class="scrim sheet-scrim" data-act="sheet:close"></div>
  <section class="sheet" role="dialog" aria-label="Add a task"><div class="grab" aria-hidden="true"></div>
    <textarea id="qa" rows="2" data-input="sheet:type" placeholder="What do you need to do?" aria-label="Task">${esc(s.text)}</textarea>
    <div class="parsed" id="parsed">${extrasHtml(app, s)}</div>
    <div id="setarea">${settingsRow(app, s)}${panel(app, s)}</div>
    <div class="tools">
      <button class="ib" data-act="sheet:insert" data-t="#" aria-label="Tag">${icon('hash')}</button>
      ${micButton(app, 'sheet')}
      <button class="plan" data-act="sheet:plan"${s.busy ? ' disabled' : ''}>${icon('sparkles', 18)}${s.busy ? 'Planning…' : 'Plan'}</button>
      <button class="go" data-act="sheet:add" aria-label="Add"${s.busy ? ' disabled' : ''}>${icon('send')}</button>
    </div>
    ${status(app.msg)}
  </section>`;
}

/** Parse a value from a button or input for one setting. */
function valueOf(k, raw) {
  const v = String(raw ?? '').trim();
  if (k === 'est') { const n = Math.round(Number(v)); return v === '' || !Number.isFinite(n) ? null : Math.min(240, Math.max(0, n)); }
  if (k === 'stakes') return [1, 2, 3].includes(Number(v)) ? Number(v) : 0;
  if (k === 'date') return /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '';
  if (k === 'time') return /^\d{2}:\d{2}$/.test(v) ? v : '';
  if (k === 'kind') return v === 'life' ? 'life' : 'work';
  if (k === 'list') return cleanPath(v);
  return v;
}

function setValue(app, ctx, k, raw) {
  const s = { ...app.ui.sheet, text: readText(app) };
  const set = { ...s.set, [k]: valueOf(k, raw) };
  if (k === 'list') delete set.kind; // a different list brings its own work/personal
  app.ui.sheet = { ...s, set, open: k === 'list' || k === 'kind' ? 'list' : null };
  ctx.render();
}

const readText = app => { const el = $('qa'); return el ? el.value : app.ui.sheet.text; };
const remindFor = (due, time) => (time ? 'at' : due ? 'morning' : 'none');

/** Add planned tasks: one task opens for checking, several are added at once with Undo. */
function applyPlan(app, ctx, planned, overrides = {}) {
  const tasks = planned.map(p => taskFromPlan(p, overrides));
  haptic('medium');
  if (tasks.length === 1 && !app.quick) {
    app.ui.draft = tasks[0];
    ctx.say(tasks[0].due ? 'Planned. Check it, then Add.' : 'No deadline heard. Add one if it has one, then Add.');
    return ctx.go('edit', { keepDraft: true, keepMsg: true });
  }
  app.ui.filter = { kind: 'smart', value: 'all' };
  ctx.undoable(tasks.reduce(upsertTask, app.data), `Added ${tasks.length} tasks.`);
  // Ask for the deadlines that were not said, so the tasks can show on Now.
  if (!startAsk(app, ctx, tasks.map(t => t.id), { keepMsg: true })) ctx.go('tasks', { keepMsg: true });
}

/** "+groceries milk, eggs": items go onto a checklist instead of becoming a task. */
async function addToList(app, ctx, la) {
  if (!la.items.length) return ctx.say(`Type the items after +${la.name.split(' ')[0].toLowerCase()}, with commas between them.`, true);
  const made = la.listId ? { data: app.data, id: la.listId } : addList(app.data, la.name);
  if (!made.id) return ctx.say('There are too many lists to make another one.', true);
  await closeSheet();
  app.ui.sheet = null; app.msg = null;
  const what = la.items.length === 1 ? la.items[0] : `${la.items.length} items`;
  ctx.undoable(addItems(made.data, made.id, la.items.join(',')), `Added ${what} to ${la.name}${la.listId ? '' : ' (a new list)'}.`);
}

/** A task list pasted into the bar (for example JSON from a Claude chat) is added as tasks, not as one title. */
async function addPasted(app, ctx, text) {
  let parsed;
  try { parsed = parseImport(text); } catch (e) { return ctx.say(`${e.message} Paste the whole JSON, or type a task.`, true); }
  await closeSheet();
  app.ui.sheet = null; app.msg = null;
  addImported(app, ctx, parsed.tasks);
}

export const actions = {
  'sheet:open': (el, app, ctx) => {
    openSheet(app);
    const f = app.ui.filter; // adding from inside a folder puts the task in that folder
    if (app.view === 'tasks' && f && f.kind === 'list') app.ui.sheet = { ...app.ui.sheet, set: { list: f.value } };
    app.msg = null; ctx.render(); setTimeout(() => $('qa') && $('qa').focus(), 50);
  },
  'sheet:close': async (el, app, ctx) => {
    if (!app.ui.sheet || app.ui.sheet.busy) return;
    stopMic(app);
    await closeSheet(); app.ui.sheet = null; app.msg = null; ctx.render();
  },
  'sheet:type': (el, app) => {
    app.ui.sheet = { ...app.ui.sheet, text: el.value };
    $('parsed').innerHTML = extrasHtml(app, app.ui.sheet);
    $('setarea').innerHTML = settingsRow(app, app.ui.sheet) + panel(app, app.ui.sheet);
  },
  'sheet:panel': (el, app, ctx) => { const s = app.ui.sheet; app.ui.sheet = { ...s, text: readText(app), open: s.open === el.dataset.p ? null : el.dataset.p }; ctx.render(); },
  'sheet:set': (el, app, ctx) => setValue(app, ctx, el.dataset.k, el.dataset.v),
  'sheet:setin': (el, app, ctx) => setValue(app, ctx, el.dataset.k, el.value),
  'sheet:insert': (el, app) => {
    const ta = $('qa'); const t = ta.value.replace(/\s*$/, '');
    ta.value = `${t}${t ? ' ' : ''}${el.dataset.t}`; app.ui.sheet = { ...app.ui.sheet, text: ta.value };
    ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length);
  },
  'sheet:voice': (el, app, ctx) => toggleMic(app, ctx, 'sheet', heard => {
    // Write into the box itself too: render() reads the box back into state before redrawing.
    const s = app.ui.sheet || blankSheet(), box = $('qa'), before = (box ? box.value : s.text).trim();
    const text = before ? `${before} ${heard}` : heard;
    if (box) box.value = text;
    app.ui.sheet = { ...s, text };
    ctx.render();
    ctx.say('Got it. Tap Plan to break it into steps, or the arrow to add it.');
  }),
  'sheet:add': async (el, app, ctx) => {
    const s = { ...app.ui.sheet, text: readText(app).trim() };
    if (!s.text) return ctx.say('Type or say the task first.', true);
    if (/^(```|\{|\[)/.test(s.text)) return addPasted(app, ctx, s.text);
    const la = listAddOf(s.text, app.data.checklists || []);
    if (la) return addToList(app, ctx, la);
    const q = understood(app, s);
    if (!q.title) return ctx.say('The task needs a name, not just a date.', true);
    const t = newTask({ title: q.title, due: q.due, time: q.time, tags: q.tags, list: q.list, stakes: q.stakes || 2, est: q.est ?? 15, repeat: q.due ? q.repeat : 'none', kind: q.kind, remind: remindFor(q.due, q.time) });
    await closeSheet();
    app.ui.sheet = null; app.msg = null;
    ctx.undoable(upsertTask(app.data, t), `Added "${t.title}".`);
    if (!t.due) startAsk(app, ctx, [t.id], { keepMsg: true });
  },
  'sheet:plan': async (el, app, ctx) => {
    const s = { ...app.ui.sheet, text: readText(app).trim() };
    const apiKey = app.data.settings.aiKey;
    if (!s.text) return ctx.say('Say or type what you need to do, even messily.', true);
    if (!apiKey) return ctx.say('Plan needs your free Gemini key. Add it in Settings (menu, then Settings).', true);
    stopMic(app);
    app.ui.sheet = { ...s, busy: true }; app.msg = null; ctx.render();
    try {
      const planned = await planTasks({ apiKey, lists: app.data.lists, text: s.text });
      await closeSheet();
      app.ui.sheet = null;
      applyPlan(app, ctx, planned, s.set || {});
    } catch (e) {
      app.ui.sheet = { ...s, busy: false }; ctx.render(); ctx.say(e.message, true);
    }
  },
};
