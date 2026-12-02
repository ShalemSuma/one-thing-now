// Quick-add bottom sheet (TickTick style): type or speak, see what was understood, send.
// Plan sends the text to Gemini, which plans tasks, deadlines and small steps.
import { quickParse } from '../quickadd.js';
import { planTasks } from '../ai.js';
import { newTask, upsertTask, taskFromPlan } from '../tasks.js';
import { iso, addDays, parseD, fmtDay, fmtTime, startOfDay } from '../dates.js';
import { REPEATS } from '../recur.js';
import { icon } from './icons.js';
import { esc, $, status } from './util.js';
import { closeSheet, haptic } from './motion.js';
import { micButton, toggle as toggleMic, stopAll as stopMic } from './mic.js';
import { startAsk } from './ask.js';
import { parseImport } from '../backup.js';
import { addImported } from './settings.js';

const STAKE_CYCLE = { 0: 3, 3: 2, 2: 1, 1: 0 };
const STAKE_NAME = { 3: 'High stakes', 2: 'Medium stakes', 1: 'Low stakes' };
const blankSheet = (text = '') => ({ text, date: '', stakes: 0, showDates: false, busy: false });

export const openSheet = (app, text = '') => { app.ui.sheet = blankSheet(text); };

function understood(s) {
  const q = quickParse(s.text);
  const due = s.date || q.due, stakes = s.stakes || q.stakes;
  return { ...q, due, stakes };
}

function chipsHtml(s) {
  const q = understood(s);
  return [
    q.due && `<span class="pill">${icon('calendar', 13)}${esc(fmtDay(parseD(q.due)))}${q.time ? ' ' + esc(fmtTime(q.time)) : ''}</span>`,
    !q.due && q.time && `<span class="pill">${icon('clock', 13)}${esc(fmtTime(q.time))}</span>`,
    q.repeat !== 'none' && `<span class="pill">${icon('repeat', 13)}${esc(REPEATS[q.repeat])}</span>`,
    q.list && `<span class="pill">${esc(q.list)}</span>`,
    q.est != null && `<span class="pill">${icon('clock', 13)}${q.est ? q.est + ' min' : 'quick · 0 min'}</span>`,
    ...q.tags.map(t => `<span class="pill">#${esc(t)}</span>`),
    q.stakes && `<span class="pill warm">${icon('flag', 13)}${STAKE_NAME[q.stakes]}</span>`,
  ].filter(Boolean).join('');
}

function dateChips(s) {
  const now = startOfDay(new Date());
  const nextMon = addDays(now, ((8 - now.getDay()) % 7) || 7);
  const opts = [['Today', iso(now)], ['Tomorrow', iso(addDays(now, 1))], ['Next Monday', iso(nextMon)], ['In a week', iso(addDays(now, 7))]];
  return `<div class="chiprow">${opts.map(([l, d]) => `<button class="chip" aria-pressed="${s.date === d}" data-act="sheet:date" data-d="${d}">${l}</button>`).join('')}
    <label class="chip">${icon('calendar', 16)}<input type="date" id="qa-date" data-input="sheet:pick" value="${esc(s.date)}" style="background:none;border:none;padding:0;width:auto" aria-label="Pick a date"></label>
    ${s.date ? `<button class="chip" data-act="sheet:date" data-d="">${icon('close', 14)}No date</button>` : ''}</div>`;
}

export function sheet(app) {
  const s = app.ui.sheet;
  if (!s) return '';
  const st = s.stakes;
  return `<div class="scrim sheet-scrim" data-act="sheet:close"></div>
  <section class="sheet" role="dialog" aria-label="Add a task"><div class="grab" aria-hidden="true"></div>
    <textarea id="qa" rows="2" data-input="sheet:type" placeholder="What do you need to do?" aria-label="Task">${esc(s.text)}</textarea>
    <div class="parsed" id="parsed">${chipsHtml(s)}</div>
    ${s.showDates ? dateChips(s) : ''}
    <div class="tools">
      <button class="ib${s.date || s.showDates ? ' on' : ''}" data-act="sheet:dates" aria-label="Date">${icon('calendar')}</button>
      <button class="ib" data-act="sheet:stakes" aria-label="Stakes" style="${st ? `color:var(--p${st})` : ''}">${icon('flag')}</button>
      <button class="ib" data-act="sheet:insert" data-t="#" aria-label="Tag">${icon('hash')}</button>
      ${micButton(app, 'sheet')}
      <button class="plan" data-act="sheet:plan"${s.busy ? ' disabled' : ''}>${icon('sparkles', 18)}${s.busy ? 'Planning…' : 'Plan'}</button>
      <button class="go" data-act="sheet:add" aria-label="Add"${s.busy ? ' disabled' : ''}>${icon('send')}</button>
    </div>
    ${status(app.msg)}
  </section>`;
}

const readText = app => { const el = $('qa'); return el ? el.value : app.ui.sheet.text; };
const remindFor = (due, time) => (time ? 'at' : due ? 'morning' : 'none');
const kindFor = list => (/^(personal|home|life)$/i.test(list) ? 'life' : 'work');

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

/** A task list pasted into the bar (for example JSON from a Claude chat) is added as tasks, not as one title. */
async function addPasted(app, ctx, text) {
  let parsed;
  try { parsed = parseImport(text); } catch (e) { return ctx.say(`${e.message} Paste the whole JSON, or type a task.`, true); }
  await closeSheet();
  app.ui.sheet = null; app.msg = null;
  addImported(app, ctx, parsed.tasks);
}

export const actions = {
  'sheet:open': (el, app, ctx) => { openSheet(app); app.msg = null; ctx.render(); setTimeout(() => $('qa') && $('qa').focus(), 50); },
  'sheet:close': async (el, app, ctx) => {
    if (!app.ui.sheet || app.ui.sheet.busy) return;
    stopMic(app);
    await closeSheet(); app.ui.sheet = null; app.msg = null; ctx.render();
  },
  'sheet:type': (el, app) => { app.ui.sheet = { ...app.ui.sheet, text: el.value }; $('parsed').innerHTML = chipsHtml(app.ui.sheet); },
  'sheet:dates': (el, app, ctx) => { app.ui.sheet = { ...app.ui.sheet, text: readText(app), showDates: !app.ui.sheet.showDates }; ctx.render(); },
  'sheet:date': (el, app, ctx) => { app.ui.sheet = { ...app.ui.sheet, text: readText(app), date: el.dataset.d, showDates: false }; ctx.render(); },
  'sheet:pick': (el, app, ctx) => { app.ui.sheet = { ...app.ui.sheet, text: readText(app), date: el.value, showDates: false }; ctx.render(); },
  'sheet:stakes': (el, app, ctx) => { app.ui.sheet = { ...app.ui.sheet, text: readText(app), stakes: STAKE_CYCLE[app.ui.sheet.stakes] }; ctx.render(); },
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
    const q = understood(s);
    if (!q.title) return ctx.say('The task needs a name, not just a date.', true);
    const list = q.list || 'Inbox';
    const t = newTask({ title: q.title, due: q.due, time: q.time, tags: q.tags, list, stakes: q.stakes || 2, est: q.est ?? 15, repeat: q.due ? q.repeat : 'none', kind: kindFor(list), remind: remindFor(q.due, q.time) });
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
      applyPlan(app, ctx, planned, s);
    } catch (e) {
      app.ui.sheet = { ...s, busy: false }; ctx.render(); ctx.say(e.message, true);
    }
  },
};
