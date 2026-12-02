// Habits tab: the habits you are building, today's state, this week as dots, and the editor.
import { cleanHabit, cleanHabits, habitDay, doneOn, logHabit, unlog, weekOf, dueNow, SUGGESTED, ALL_DAYS } from '../habits.js';
import { fmtTime } from '../dates.js';
import { icon } from './icons.js';
import { esc, val, status, topbar, MENU } from './util.js';

const LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0]; // Monday first on screen
const NEW = { name: '', type: 'time', time: '08:00', min: 0, days: ALL_DAYS, after: 15, perDay: 3 };

function daysText(days) {
  const k = days.join(',');
  if (k === '0,1,2,3,4,5,6') return 'every day';
  if (k === '1,2,3,4,5') return 'weekdays';
  if (k === '0,6') return 'weekends';
  return WEEK_ORDER.filter(d => days.includes(d)).map(d => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d]).join(' ');
}

export function metaOf(h) {
  const len = h.min ? `${h.min} min` : 'no time';
  return h.type === 'time' ? `${fmtTime(h.time)} · ${len} · ${daysText(h.days)}` : `After steps of ${h.after}+ min · ${len} · up to ${h.perDay} a day`;
}

const dots = (data, h) => `<span class="hdots" aria-label="This week">${weekOf(data, h.id).map(n => `<i class="${n ? 'on' : ''}"></i>`).join('')}</span>`;

function row(data, h, today) {
  const n = doneOn(data, h.id, today);
  const check = h.type === 'time'
    ? `<button class="cb${n ? ' on' : ''}" data-act="habit:toggle" data-id="${h.id}" aria-label="${n ? 'Undo' : 'Done'}: ${esc(h.name)}"></button>`
    : `<button class="hcount" data-act="habit:plus" data-id="${h.id}" aria-label="One more: ${esc(h.name)}">${n}/${h.perDay}</button>`;
  return `<li class="hrow">${check}<button class="hmain" data-act="habit:edit" data-id="${h.id}"><b>${esc(h.name)}</b><span class="mut small">${esc(metaOf(h))}</span></button>${dots(data, h)}</li>`;
}

function editor(d) {
  const isTime = d.type === 'time';
  const dayChips = WEEK_ORDER.map(k => `<button class="chip day" aria-pressed="${d.days.includes(k)}" data-act="habit:day" data-d="${k}">${LETTERS[k]}</button>`).join('');
  return `<div class="card heditor">
    <label for="h-name">Habit</label><input id="h-name" value="${esc(d.name)}" placeholder="Vitamins, stretch, a set of push-ups" maxlength="60">
    <div class="seg" role="group" aria-label="When">
      <button class="chip" aria-pressed="${isTime}" data-act="habit:type" data-t="time">${icon('clock', 15)}At a set time</button>
      <button class="chip" aria-pressed="${!isTime}" data-act="habit:type" data-t="break">${icon('repeat', 15)}Between tasks</button></div>
    ${isTime ? `<div class="grid2"><div><label for="h-time">Time</label><input id="h-time" type="time" value="${d.time}"></div>
        <div><label for="h-min">Takes (min)</label><input id="h-min" type="number" inputmode="numeric" min="0" max="180" value="${d.min}"></div></div>`
      : `<div class="grid2"><div><label for="h-after">After steps of (min)</label><input id="h-after" type="number" inputmode="numeric" min="5" max="240" value="${d.after}"></div>
        <div><label for="h-per">Up to, a day</label><input id="h-per" type="number" inputmode="numeric" min="1" max="20" value="${d.perDay}"></div></div>
        <label for="h-min">Takes (min)</label><input id="h-min" type="number" inputmode="numeric" min="0" max="180" value="${d.min}">`}
    <p class="small mut" style="margin:12px 0 6px">Days</p><div class="chips">${dayChips}</div>
    <p class="small mut" style="margin-top:10px">${isTime ? 'Shows on Now from this time until the night is over, with a reminder. 0 minutes is fine for things like vitamins.' : 'Offered as a short break after you finish a step at least this long. Skipping is fine.'}</p>
    <div class="row" style="margin-top:12px"><button class="btn pri" data-act="habit:save">Save</button><button class="btn" data-act="habit:cancel">Cancel</button>
      ${d.id ? `<button class="btn danger" data-act="habit:delete" data-id="${d.id}">Delete</button>` : ''}</div></div>`;
}

export function view(app) {
  const { data } = app, habits = cleanHabits(data.habits), today = habitDay(new Date());
  const add = `<button class="ib" data-act="habit:new" aria-label="Add a habit">${icon('plus')}</button>`;
  const names = new Set(habits.map(h => h.name.toLowerCase()));
  const ideas = SUGGESTED.filter(s => !names.has(s.name.toLowerCase()));
  const section = (title, list) => (list.length ? `<p class="ghead">${title}</p><ul class="list hlist">${list.map(h => row(data, h, today)).join('')}</ul>` : '');
  return `${topbar('Habits', { left: MENU, right: add })}
    ${status(app.msg)}
    ${app.ui.hedit ? editor(app.ui.hedit) : ''}
    ${section('At set times', habits.filter(h => h.type === 'time').sort((a, b) => a.time.localeCompare(b.time)))}
    ${section('Between tasks', habits.filter(h => h.type === 'break'))}
    ${habits.length || app.ui.hedit ? '' : `<div class="empty">${icon('leaf', 56)}<b>No habits yet</b>Small things that come back each day. No streaks: a missed day is just a missed day.</div>`}
    ${ideas.length && !app.ui.hedit ? `<p class="ghead">Ideas</p><div class="chips pad">${ideas.map(s => `<button class="chip" data-act="habit:idea" data-i="${SUGGESTED.indexOf(s)}">${icon('plus', 15)}${esc(s.name)} · ${esc(s.type === 'time' ? fmtTime(s.time) : 'between tasks')}</button>`).join('')}</div>` : ''}`;
}

/** Habits due now, as a small strip on Now: one tap to do or skip. */
export function habitStrip(app, max = 3) {
  const due = dueNow(app.data).slice(0, max);
  if (!due.length) return '';
  return `<div class="hstrip">${due.map(h => `<div class="hitem">${icon('leaf', 16)}<span><b>${esc(h.name)}</b> <span class="mut">${esc(fmtTime(h.time))}${h.min ? ` · ${h.min} min` : ''}</span></span>
    <button class="btn sm" data-act="habit:done" data-id="${h.id}">Done</button><button class="link sm" data-act="habit:skip" data-id="${h.id}">Skip</button></div>`).join('')}</div>`;
}

/** The between-tasks break offered after Done. */
export function breakCard(app) {
  const b = app.ui.brk;
  if (!b) return '';
  return `<div class="brk">${icon('leaf', 16)}<span>Break: <b>${esc(b.name)}</b>${b.min ? ` · ${b.min} min` : ''}</span>
    <button class="btn sm" data-act="habit:breakdone">Done</button><button class="link sm" data-act="habit:breakskip">Not now</button></div>`;
}

/** Read the editor's fields into the draft, keeping what only lives in the draft (type, days, id). */
function readDraft(app) {
  const d = app.ui.hedit;
  const num = (id, def) => (document.getElementById(id) ? val(id) : def);
  return { ...d, name: document.getElementById('h-name') ? val('h-name') : d.name, time: num('h-time', d.time), min: num('h-min', d.min), after: num('h-after', d.after), perDay: num('h-per', d.perDay) };
}

const saveHabits = (app, ctx, habits) => ctx.commit({ ...app.data, habits: cleanHabits(habits) });

export const actions = {
  'habit:new': (el, app, ctx) => { app.ui.hedit = { ...NEW }; ctx.render({ keepFocus: 'h-name' }); },
  'habit:edit': (el, app, ctx) => { const h = cleanHabits(app.data.habits).find(x => x.id === el.dataset.id); if (h) { app.ui.hedit = { ...h }; ctx.render(); window.scrollTo(0, 0); } },
  'habit:cancel': (el, app, ctx) => { app.ui.hedit = null; ctx.render(); },
  'habit:type': (el, app, ctx) => { app.ui.hedit = { ...readDraft(app), type: el.dataset.t }; ctx.render(); },
  'habit:day': (el, app, ctx) => {
    const d = readDraft(app), k = Number(el.dataset.d);
    const days = d.days.includes(k) ? d.days.filter(x => x !== k) : [...d.days, k];
    app.ui.hedit = { ...d, days: days.length ? days : d.days };
    ctx.render();
  },
  'habit:save': (el, app, ctx) => {
    const d = readDraft(app);
    if (!d.name.trim()) return ctx.say('Give the habit a name.', true);
    const h = cleanHabit(d), habits = cleanHabits(app.data.habits);
    app.ui.hedit = null;
    ctx.say(`Saved "${h.name}".`);
    saveHabits(app, ctx, habits.some(x => x.id === h.id) ? habits.map(x => (x.id === h.id ? h : x)) : [...habits, h]);
  },
  'habit:delete': (el, app, ctx) => {
    const h = cleanHabits(app.data.habits).find(x => x.id === el.dataset.id);
    app.ui.hedit = null;
    ctx.undoable({ ...app.data, habits: cleanHabits(app.data.habits).filter(x => x.id !== el.dataset.id) }, `Deleted "${h ? h.name : 'habit'}".`);
  },
  'habit:idea': (el, app, ctx) => {
    const s = SUGGESTED[Number(el.dataset.i)]; if (!s) return;
    ctx.say(`Added "${s.name}". Tap it to change the time or days.`);
    saveHabits(app, ctx, [...cleanHabits(app.data.habits), cleanHabit(s)]);
  },
  'habit:toggle': (el, app, ctx) => {
    const id = el.dataset.id, today = habitDay(new Date());
    ctx.commit(doneOn(app.data, id, today) ? unlog(app.data, id, today) : logHabit(app.data, id, true));
  },
  'habit:plus': (el, app, ctx) => ctx.commit(logHabit(app.data, el.dataset.id, true)),
  'habit:done': (el, app, ctx) => ctx.undoable(logHabit(app.data, el.dataset.id, true), 'Nice.'),
  'habit:skip': (el, app, ctx) => ctx.undoable(logHabit(app.data, el.dataset.id, false), 'Skipped for today. That is fine.'),
  'habit:breakdone': (el, app, ctx) => { const b = app.ui.brk; app.ui.brk = null; if (b) ctx.commit(logHabit(app.data, b.id, true)); else ctx.render(); },
  'habit:breakskip': (el, app, ctx) => { app.ui.brk = null; ctx.render(); },
};
