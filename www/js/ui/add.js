// Quick-add bottom sheet (TickTick style): type or speak, see what was understood, send.
// The sparkle button sends the text to Claude, which plans tasks, deadlines and small steps.
import { quickParse } from '../quickadd.js';
import { planTasks } from '../claude.js';
import { listen } from '../voice.js';
import { newTask, upsertTask, withTinyStart, uid } from '../tasks.js';
import { iso, addDays, parseD, fmtDay, fmtTime, startOfDay } from '../dates.js';
import { REPEATS } from '../recur.js';
import { icon } from './icons.js';
import { esc, $, status } from './util.js';
import { closeSheet } from './motion.js';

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
    q.list && `<span class="pill">${icon('folder', 13)}${esc(q.list)}</span>`,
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
      <button class="ib" data-act="sheet:insert" data-t="~" aria-label="List">${icon('folder')}</button>
      <button class="ib" data-act="sheet:voice" aria-label="Speak">${icon('mic')}</button>
      <button class="claude" data-act="sheet:claude"${s.busy ? ' disabled' : ''}>${icon('sparkles', 18)}${s.busy ? 'Planning…' : 'Plan'}</button>
      <button class="go" data-act="sheet:add" aria-label="Add"${s.busy ? ' disabled' : ''}>${icon('send')}</button>
    </div>
    ${status(app.msg)}
  </section>`;
}

const readText = app => { const el = $('qa'); return el ? el.value : app.ui.sheet.text; };
const remindFor = (due, time) => (time ? 'at' : due ? 'morning' : 'none');
const kindFor = list => (/^(personal|home|life)$/i.test(list) ? 'life' : 'work');

function fromClaude(p, s) {
  const due = s.date || p.due;
  const list = p.list || (p.kind === 'life' ? 'Personal' : 'Work');
  const steps = p.steps.map(x => ({ id: uid(), text: x.text, est: x.est, done: false, actual: null }));
  return withTinyStart(newTask({ title: p.title, due, time: p.time, tags: p.tags, list, kind: p.kind, stakes: s.stakes || p.stakes,
    anxious: p.anxious, repeat: due ? p.repeat : 'none', remind: remindFor(due, p.time), steps }));
}

export const actions = {
  'sheet:open': (el, app, ctx) => { openSheet(app); app.msg = null; ctx.render(); setTimeout(() => $('qa') && $('qa').focus(), 50); },
  'sheet:close': async (el, app, ctx) => {
    if (!app.ui.sheet || app.ui.sheet.busy) return;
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
  'sheet:voice': async (el, app, ctx) => {
    const before = readText(app).trim();
    app.ui.listening = true;
    try {
      const heard = (await listen()).trim();
      if (!heard) return ctx.say('Didn\'t catch anything. Tap the mic and try again.');
      app.ui.sheet = { ...(app.ui.sheet || blankSheet()), text: before ? `${before} ${heard}` : heard };
      ctx.render();
      ctx.say(app.data.settings.apiKey ? 'Got it. Tap the arrow to add, or Plan to break it into steps.' : 'Got it. Tap the arrow to add it.');
    } catch (e) { ctx.say(e.message, true); }
    finally { app.ui.listening = false; }
  },
  'sheet:add': async (el, app, ctx) => {
    const s = { ...app.ui.sheet, text: readText(app).trim() };
    if (!s.text) return ctx.say('Type or say the task first.', true);
    const q = understood(s);
    if (!q.title) return ctx.say('The task needs a name, not just a date.', true);
    const list = q.list || 'Inbox';
    const t = newTask({ title: q.title, due: q.due, time: q.time, tags: q.tags, list, stakes: q.stakes || 2, repeat: q.due ? q.repeat : 'none', kind: kindFor(list), remind: remindFor(q.due, q.time) });
    await closeSheet();
    app.ui.sheet = null; app.msg = null;
    ctx.undoable(upsertTask(app.data, t), t.due ? `Added "${t.title}".` : `"${t.title}" is in Inbox. Add a deadline to see it on Now.`);
  },
  'sheet:claude': async (el, app, ctx) => {
    const s = { ...app.ui.sheet, text: readText(app).trim() };
    const { apiKey, model } = app.data.settings;
    if (!apiKey) { app.ui.sheet = s; ctx.render(); return ctx.say('Add your Claude API key in Settings (menu, bottom left) to plan with Claude.', true); }
    if (!s.text) return ctx.say('Say or type what you need to do, even messily.', true);
    app.ui.sheet = { ...s, busy: true }; app.msg = null; ctx.render();
    try {
      const planned = (await planTasks({ apiKey, model, lists: app.data.lists, text: s.text })).map(p => fromClaude(p, s));
      app.ui.sheet = null;
      if (planned.length === 1) {
        app.ui.draft = planned[0];
        ctx.say(planned[0].due ? 'Check it, then Save.' : 'No deadline heard. Add one if it has one, then Save.');
        return ctx.go('edit', { keepDraft: true, keepMsg: true });
      }
      ctx.go('tasks');
      ctx.undoable(planned.reduce(upsertTask, app.data), `Added ${planned.length} tasks. Tap one to check it.`);
    } catch (e) {
      app.ui.sheet = { ...s, busy: false }; ctx.render(); ctx.say(e.message, true);
    }
  },
};
