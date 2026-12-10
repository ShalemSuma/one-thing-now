// Habits tab: the habits you are building, today's state, this week as dots, and the editor.
import { cleanHabit, cleanHabits, habitDay, doneOn, logHabit, unlog, weekOf, dueNow, slotsOf, currentSet, effective, levelOf, setLevel, nextLevel, SUGGESTED, ALL_DAYS } from '../habits.js';
import { hasPlan, setLabel } from '../workout.js';
import { fmtMin } from './fit.js';
import { fmtTime } from '../dates.js';
import { icon } from './icons.js';
import { esc, val, status, topbar, MENU } from './util.js';

const LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const DAY3 = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0]; // Monday first on screen
const NEW = { name: '', type: 'time', time: '08:00', min: 0, days: ALL_DAYS, after: 15, perDay: 3, until: '21:00', every: 90 };
const SECTIONS = [['time', 'At set times'], ['every', 'Regularly'], ['break', 'Between tasks']];
const SHUT_KEY = 'otn.habitsShut'; // folded sections, remembered on this phone
const shutSections = () => { try { const v = JSON.parse(localStorage.getItem(SHUT_KEY)); return Array.isArray(v) ? v : []; } catch (e) { return []; } };

function daysText(days) {
  const k = days.join(',');
  if (k === '0,1,2,3,4,5,6') return 'every day';
  if (k === '1,2,3,4,5') return 'weekdays';
  if (k === '0,6') return 'weekends';
  return WEEK_ORDER.filter(d => days.includes(d)).map(d => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d]).join(' ');
}

export function metaOf(h) {
  return baseMeta(h) + (hasPlan(h) ? ' · follows a list' : '');
}

function baseMeta(h) {
  const len = h.min ? `${h.min} min` : 'no time';
  if (h.type === 'every') return `Every ${fmtMin(h.every)} · ${fmtTime(h.time)} to ${fmtTime(h.until)} · ${daysText(h.days)}`;
  return h.type === 'time' ? `${fmtTime(h.time)} · ${len} · ${daysText(h.days)}` : `After every ${h.after} min of steps · ${len} · up to ${h.perDay} a day`;
}

const dots = (data, h) => `<span class="hdots" aria-label="This week">${weekOf(data, h.id).map(n => `<i class="${n ? 'on' : ''}"></i>`).join('')}</span>`;

const LEVEL_LABEL = { full: 'Full', half: 'Half', off: 'Off' };
/** Today only: tap to cycle this habit through full, half and off. */
const levelChip = (h, level) => `<button class="chip sm lvlchip" data-act="habit:level" data-id="${h.id}" data-l="${level}" aria-label="${esc(h.name)} today: ${LEVEL_LABEL[level]}. Tap to change." title="For today only">${LEVEL_LABEL[level]}</button>`;

function row(data, full, today) {
  const level = levelOf(data, full), h = level === 'half' ? effective(full, [full.type]) : full, n = doneOn(data, h.id, today);
  const check = h.type === 'time'
    ? `<button class="cb${n ? ' on' : ''}" data-act="habit:toggle" data-id="${h.id}" aria-label="${n ? 'Undo' : 'Done'}: ${esc(h.name)}"></button>`
    : `<button class="hcount" data-act="habit:plus" data-id="${h.id}" aria-label="One more: ${esc(h.name)}">${n}/${h.type === 'every' ? slotsOf(h).length : h.perDay}</button>`;
  return `<li class="hrow lvl-${level}">${check}<button class="hmain" data-act="habit:edit" data-id="${h.id}"><b>${esc(h.name)}</b><span class="mut small">${esc(metaOf(h))}${level === 'off' ? ' · off today' : level === 'half' ? ' · half today' : ''}</span></button>${levelChip(h, level)}${dots(data, h)}</li>`;
}

const TYPE_CHIPS = [['time', 'clock', 'At a set time'], ['every', 'repeat', 'Regularly'], ['break', 'leaf', 'Between tasks']];
const HINT = {
  time: 'Shows on Now from this time until the night is over, with a reminder. 0 minutes is fine for things like vitamins.',
  every: 'Comes back on Now and as a reminder at each interval, from the start time to the end time. A missed one is simply replaced by the next.',
  break: 'Offered as a short break each time the steps you finish add up to this many minutes (one long step or a few short ones). Skipping is fine.',
};
const numField = (id, label, v, lo, hi) => `<div><label for="${id}">${label}</label><input id="${id}" type="number" inputmode="numeric" min="${lo}" max="${hi}" value="${v}"></div>`;

function fieldsFor(d) {
  if (d.type === 'time') return `<div class="grid2"><div><label for="h-time">Time</label><input id="h-time" type="time" value="${d.time}"></div>${numField('h-min', 'Takes (min)', d.min, 0, 180)}</div>`;
  if (d.type === 'every') return `<div class="grid2"><div><label for="h-time">From</label><input id="h-time" type="time" value="${d.time}"></div>
      <div><label for="h-until">Until</label><input id="h-until" type="time" value="${d.until}"></div></div>
    <div class="grid2">${numField('h-every', 'Every (min)', d.every, 15, 480)}${numField('h-min', 'Takes (min)', d.min, 0, 180)}</div>`;
  return `<div class="grid2">${numField('h-after', 'After this much work (min)', d.after, 5, 240)}${numField('h-per', 'Up to, a day', d.perDay, 1, 20)}</div>
    <label for="h-min">Takes (min)</label><input id="h-min" type="number" inputmode="numeric" min="0" max="180" value="${d.min}">`;
}

/** Pick a list for each weekday; each time the habit comes up it names the next set from that day's list. */
function planPicker(d, checklists) {
  const lists = checklists.filter(l => l.type !== 'note');
  if (!lists.length && !hasPlan(d)) return '';
  const plan = d.plan || ['', '', '', '', '', '', ''];
  const pick = k => `<label class="hpday"><span>${DAY3[k]}</span><select id="h-plan-${k}"><option value="">–</option>${lists.map(l => `<option value="${esc(l.id)}"${plan[k] === l.id ? ' selected' : ''}>${esc(l.name)}</option>`).join('')}</select></label>`;
  return `<details class="hplan"${hasPlan(d) || d.planOpen ? ' open' : ''}><summary>Follows a list</summary>
    <div class="hpdays">${WEEK_ORDER.map(pick).join('')}</div>
    <p class="small mut">Each time it comes up, it shows the next set from that day's list. Write items like <b>Squat ×3</b>, or <b>Push-up / Press ×3</b> to switch each time that day comes round.</p></details>`;
}

function editor(d, checklists = []) {
  const dayChips = WEEK_ORDER.map(k => `<button class="chip day" aria-pressed="${d.days.includes(k)}" data-act="habit:day" data-d="${k}">${LETTERS[k]}</button>`).join('');
  return `<div class="card heditor">
    <label for="h-name">Habit</label><input id="h-name" value="${esc(d.name)}" placeholder="Vitamins, water, a set of push-ups" maxlength="60">
    <div class="seg" role="group" aria-label="When">${TYPE_CHIPS.map(([t, ic, l]) => `<button class="chip" aria-pressed="${d.type === t}" data-act="habit:type" data-t="${t}">${icon(ic, 15)}${l}</button>`).join('')}</div>
    ${fieldsFor(d)}
    <p class="small mut" style="margin:12px 0 6px">Days</p><div class="chips">${dayChips}</div>
    <p class="small mut" style="margin-top:10px">${HINT[d.type] || HINT.time}</p>
    ${planPicker(d, checklists)}
    <div class="row" style="margin-top:12px"><button class="btn pri" data-act="habit:save">Save</button><button class="btn" data-act="habit:cancel">Cancel</button>
      ${d.id ? `<button class="btn danger" data-act="habit:delete" data-id="${d.id}">Delete</button>` : ''}</div></div>`;
}

const ideaWhen = s => (s.type === 'time' ? fmtTime(s.time) : s.type === 'every' ? `every ${fmtMin(s.every)}` : 'between tasks');

/** A section of habits under a heading that folds, like folders in the side menu. */
function section(data, type, title, list, today, shut) {
  if (!list.length) return '';
  const closed = shut.includes(type);
  return `<div class="sechead"><button class="ghead hfold${closed ? ' shut' : ''}" data-act="habit:fold" data-t="${type}" aria-expanded="${!closed}">${icon('chevron', 16)}<span>${title}</span><span class="n">${list.length}</span></button></div>
    ${closed ? '' : `<ul class="list hlist">${list.map(h => row(data, h, today)).join('')}</ul>`}`;
}

export function view(app) {
  const { data } = app, habits = cleanHabits(data.habits), today = habitDay(new Date()), shut = shutSections();
  const names = new Set(habits.map(h => h.name.toLowerCase()));
  const ideas = SUGGESTED.filter(s => !names.has(s.name.toLowerCase()));
  const ofType = t => habits.filter(h => h.type === t).sort((a, b) => (t === 'break' ? 0 : a.time.localeCompare(b.time)));
  return `${topbar('Habits', { left: MENU })}
    ${status(app.msg)}
    ${app.ui.hedit ? editor(app.ui.hedit, data.checklists || []) : ''}
    ${SECTIONS.map(([t, title]) => section(data, t, title, ofType(t), today, shut)).join('')}
    ${habits.length || app.ui.hedit ? '' : `<div class="empty">${icon('leaf', 56)}<b>No habits yet</b>Small things that come back each day. No streaks: a missed day is just a missed day.</div>`}
    ${ideas.length && !app.ui.hedit ? `<p class="ghead">Ideas</p><div class="chips pad">${ideas.map(s => `<button class="chip" data-act="habit:idea" data-i="${SUGGESTED.indexOf(s)}">${icon('plus', 15)}${esc(s.name)} · ${esc(ideaWhen(s))}</button>`).join('')}</div>` : ''}`;
}

const stripWhen = h => (h.type === 'every' ? `every ${fmtMin(h.every)}` : h.type === 'break' ? (h.min ? `${h.min} min` : 'between tasks') : `${fmtTime(h.time)}${h.min ? ` · ${h.min} min` : ''}`);

/** What to call a habit right now: the set to do for one that follows a list, else its name and when. */
function nowLabel(data, h) {
  const s = hasPlan(h) && currentSet(data, h, habitDay(new Date()));
  return s ? { name: s.name, sub: setLabel(s) } : { name: h.name, sub: '' };
}

/** Habits due now, as a small strip on Now: one tap to do or skip. */
export function habitStrip(app, max = 3) {
  const due = dueNow(app.data).slice(0, max);
  if (!due.length) return '';
  return `<div class="hstrip">${due.map(h => { const l = nowLabel(app.data, h); return `<div class="hitem">${icon('leaf', 16)}<span><b>${esc(l.name)}</b> <span class="mut">${esc(l.sub || stripWhen(h))}</span></span>
    <button class="btn sm" data-act="habit:done" data-id="${h.id}">Done</button><button class="link sm" data-act="habit:skip" data-id="${h.id}">Skip</button></div>`; }).join('')}</div>`;
}

/** The weekday lists from the editor, or the draft's own if the picker is not on screen. */
function readPlan(plan) {
  if (!document.getElementById('h-plan-1')) return plan;
  return ALL_DAYS.map(k => val(`h-plan-${k}`));
}

/** Read the editor's fields into the draft, keeping what only lives in the draft (type, days, id). */
function readDraft(app) {
  const d = app.ui.hedit;
  const num = (id, def) => (document.getElementById(id) ? val(id) : def);
  return { ...d, name: document.getElementById('h-name') ? val('h-name') : d.name, time: num('h-time', d.time), min: num('h-min', d.min), after: num('h-after', d.after), perDay: num('h-per', d.perDay),
    until: num('h-until', d.until), every: num('h-every', d.every), plan: readPlan(d.plan) };
}

const saveHabits = (app, ctx, habits) => ctx.commit({ ...app.data, habits: cleanHabits(habits) });

export const actions = {
  'habit:new': (el, app, ctx) => { app.ui.hedit = { ...NEW }; ctx.render({ keepFocus: 'h-name' }); window.scrollTo(0, 0); },
  'habit:edit': (el, app, ctx) => { const h = cleanHabits(app.data.habits).find(x => x.id === el.dataset.id); if (h) { app.ui.hedit = { ...h }; ctx.render(); window.scrollTo(0, 0); } },
  'habit:cancel': (el, app, ctx) => { app.ui.hedit = null; ctx.render(); },
  'habit:level': (el, app, ctx) => {
    const h = cleanHabits(app.data.habits).find(x => x.id === el.dataset.id);
    if (!h) return;
    const level = nextLevel(h, el.dataset.l);
    const what = { full: 'back to full', half: h.type === 'time' ? 'at half: half the time' : 'at half: half as often', off: 'off' }[level];
    ctx.say(`${h.name} ${what} for today.${level === 'full' ? '' : ' Back to full tomorrow.'}`);
    ctx.commit(setLevel(app.data, h.id, level));
  },
  'habit:fold': (el, app, ctx) => {
    const t = el.dataset.t, shut = shutSections();
    try { localStorage.setItem(SHUT_KEY, JSON.stringify(shut.includes(t) ? shut.filter(x => x !== t) : [...shut, t])); } catch (e) { console.error('could not remember folded habits', e); }
    ctx.render();
  },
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
  'habit:skip': (el, app, ctx) => {
    const h = cleanHabits(app.data.habits).find(x => x.id === el.dataset.id);
    ctx.undoable(logHabit(app.data, el.dataset.id, false), h && h.type !== 'time' ? 'Skipped this one. That is fine.' : 'Skipped for today. That is fine.');
  },
};
