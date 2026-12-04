// The screen that matters: one task, one step, Done. Readable in five seconds.
// Swipe the card to look back at what you just did, or ahead at the next steps; Switch jumps to another task.
import { speedFactor, openSteps, minsOf } from '../plan.js';
import { schedule } from '../schedule.js';
import { overloadLine, fmtMin } from './fit.js';
import { needsDeadline } from '../deadlines.js';
import { completeStep, replaceStep, uid } from '../tasks.js';
import { splitStep } from '../ai.js';
import { parseD, fmtDay, fmtTime, iso } from '../dates.js';
import { icon } from './icons.js';
import { nowItems, listBody, flushBody } from './lists.js';
import { listOf, tally, isNote } from '../checklists.js';
import { esc, status, topbar, MENU, kindClass } from './util.js';
import { wait, haptic } from './motion.js';
import { modeOf, setMode, LOW_STEP_MAX } from '../daymode.js';
import { PACE, recordPace } from '../pace.js';
import { staleCard } from './stale.js';
import { cleanBlocks, openBlock } from '../blocks.js';
import { holidaySet } from '../dates.js';
import { habitStrip, breakCard } from './habits.js';
import { breakFor } from '../habits.js';
import { activeTask, trail, clampLook } from '../focus.js';
import { shortLabel } from '../folders.js';

const CELEBRATE_MS = 650;

// "Won't fit" is not repeated here: the Make it fit line at the bottom already says it, once.
const LABEL = { go: 'Due', soon: 'Tight · due', late: 'Due', over: 'Still open · was due' };
const SHOWN = { late: 'go' };
const MODE_LABEL = { normal: 'Normal day', low: 'Low energy', pause: 'Pause day' };
const MODE_ICON = { normal: 'sunrise', low: 'heart', pause: 'moon' };
const CHEERS = ['Nice.', 'One less.', 'Done. Breathe.', 'Good work.', 'That counts.'];
const SPLIT_MAX = 10;

/** The step to do now: first in the day-by-day plan. p is the task's plan entry; plan is the whole plan. */
// On a low-energy day, the first short step planned for today comes first.
export function current(data) {
  const plan = schedule(data);
  const today = iso(new Date());
  const short = id => { const t = data.tasks.find(x => x.id === id), s = t && openSteps(t)[0]; return s && minsOf(s) <= LOW_STEP_MAX && plan.byId[id].start <= today; };
  const pinned = activeTask(data);
  const id = (pinned && pinned.id) || (modeOf(data) === 'low' && plan.order.find(short)) || plan.order[0];
  const t = id && data.tasks.find(x => x.id === id);
  return t ? { t, p: plan.byId[id] || { status: 'none' }, s: openSteps(t)[0], plan, pinned: !!pinned } : null;
}


/** One quiet line: a kind-coloured dot and the deadline, coloured only when it needs attention. */
function stateLine(t, p) {
  if (p.status === 'none') return `<span class="due">No deadline · ${esc(shortLabel(t.list))}</span>`;
  const due = `${fmtDay(parseD(t.due))}${t.time ? ' ' + fmtTime(t.time) : ''}`;
  return `<span class="due s-${SHOWN[p.status] || p.status}">${LABEL[p.status]} ${esc(due)}</span>`;
}

/** Which block you are in and what is left of it: "After lunch · 1 h 40 left". */
function blockLine(data) {
  const kinds = new Map(data.tasks.map(t => [t.id, t.kind === 'life' ? 'life' : 'work']));
  const b = openBlock(cleanBlocks(data.settings.blocks), new Date(), holidaySet(data.holidays || ''), data.log, id => kinds.get(id), modeOf(data));
  if (!b) return '';
  return `<span class="blk k-${b.kind}">${esc(b.name)} ${b.left ? `${fmtMin(b.left)} left` : 'done'}</span>`;
}

const progressOf = t => (t.steps.length ? t.steps.filter(s => s.done).length / t.steps.length : 0);

/** A slim bar for how far through the task you are, and the step's rough size. No timer. */
function progress(t, est) {
  const pct = Math.round(progressOf(t) * 100);
  return `<div class="fprog"><div class="pbar" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100" aria-label="Task progress"><i style="width:${pct}%"></i></div>
    <span>${est ? `about ${est} min` : 'quick · just do it'}</span></div>`;
}

const ago = at => {
  const m = Math.max(0, Math.round((Date.now() - at) / 60000));
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;
};

/** A step you swiped to: read-only, so the screen always comes back to the real one. */
function lookCard(tr, look, t) {
  const x = look < 0 ? tr.past[-look - 1] : tr.next[look - 1];
  const label = look < 0 ? `Done ${ago(x.at)}` : `Coming up · step ${t.steps.findIndex(s => !s.done) + 1 + look} of ${t.steps.length}`;
  const title = look < 0 ? x.title : t.title;
  return `<p class="fmeta look">${icon(look < 0 ? 'check' : 'right', 14)}${esc(label)}</p>
    <p class="ftitle">${esc(title)}</p>
    <p class="fstep peek">${esc(x.text)}</p>
    ${look > 0 && x.est ? `<div class="fprog"><span>about ${x.est} min</span></div>` : ''}`;
}

/** ‹ Earlier · Now · Next ›: the same moves as swiping, for one hand or no swipe. */
function trailNav(tr, look) {
  if (!tr.past.length && !tr.next.length) return '';
  const where = look === 0 ? 'Now' : look < 0 ? `${-look} back` : `${look} ahead`;
  return `<div class="tnav">
    <button class="ib sm" data-act="now:look" data-d="-1"${look <= -tr.past.length ? ' disabled' : ''} aria-label="Earlier">${icon('left', 18)}</button>
    ${look === 0 ? `<span>${where}</span>` : `<button class="link sm" data-act="now:look" data-d="0">Back to now</button>`}
    <button class="ib sm" data-act="now:look" data-d="1"${look >= tr.next.length ? ' disabled' : ''} aria-label="Next steps">${icon('right', 18)}</button></div>`;
}

/** Today's planned time and the block you are in: shown when you tap Today, not on the main screen. */
function todayPanel(data, mode) {
  const plan = schedule(data);
  const w = plan.today.work.planned, l = plan.today.life.planned;
  const parts = [w && `<b class="w">${fmtMin(w)}</b> work`, l && `<b class="l">${fmtMin(l)}</b> personal`].filter(Boolean);
  const blk = blockLine(data);
  const bar = w + l ? `<div class="tbar"><div class="bar">${w ? `<i class="w" style="flex:${w}"></i>` : ''}${l ? `<i class="l" style="flex:${l}"></i>` : ''}</div></div>` : '';
  return `<div class="todaypanel">
    <p class="dayline">${parts.length ? `Planned today: ${parts.join(' · ')}` : 'Nothing planned for today.'}</p>
    ${bar}${blk ? `<p class="dayline">${blk}</p>` : ''}
    ${modePicker(mode)}</div>`;
}

/** Only when the task shown is for a later day: say so, quietly. */
const laterLine = p => (p.start && p.start > iso(new Date()) ? '<p class="dayline">Today\'s time is used. This is next, if you want to keep going.</p>' : '');

export function view(app) {
  const { data } = app;
  const c = current(data);
  const undated = needsDeadline(data.tasks).length;
  const nudge = undated ? `<button class="link" data-act="ask:open">${icon('calendar', 16)}Add deadlines (${undated} without)</button>` : '';
  const mode = modeOf(data);
  const head = topbar('Now', { left: MENU, right: modeButton(mode, app.ui.modeOpen) }) + (app.ui.modeOpen ? todayPanel(data, mode) : '') + habitStrip(app);
  if (mode === 'pause' && !app.ui.peek) return `${head}<div class="empty rest-day">${icon('moon', 56)}<b>Pause day</b>Nothing is planned for today. Your deadlines and reminders still stand.
    <p><button class="btn" data-act="now:setmode" data-m="normal">End the pause</button></p><p><button class="link" data-act="now:peek">Show the next thing anyway</button></p></div>${status(app.msg)}`;
  if (!c) return `${head}${paceRow(app)}${breakCard(app)}<div class="empty">${icon('target', 56)}<b>Nothing is waiting</b>Add the next thing that has a deadline.<p><button class="btn pri" data-act="sheet:open">${icon('plus', 18)}Add a task</button></p>${nudge}</div>${status(app.msg)}`;
  const { t, p, s, plan } = c, f = speedFactor(data.log);
  const open = app.ui.nowList && t.checklist === app.ui.nowList && listOf(data, t.checklist);
  if (open) return `${head}${listHere(app, t, open)}`;
  const est = Math.round(minsOf(s) * f.f);
  const tr = trail(data, t), look = clampLook(app.ui.look, tr);
  app.ui.look = look;
  const items = look === 0 ? nowItems(data, t) : ''; // a list or note for this task
  const fresh = app.ui.lastStep !== s.id;
  app.ui.lastStep = s.id;
  const card = look !== 0 ? lookCard(tr, look, t) : `
    <p class="fmeta">${stateLine(t, p)}${c.pinned ? '<span class="pin">Switched</span>' : ''}</p>
    <p class="ftitle">${s.text === t.title ? 'One step' : esc(t.title)}${stepCount(t)}${t.anxious ? ' <span class="pill warm">go small</span>' : ''}</p>
    <p class="fstep">${esc(s.text)}</p>
    ${progress(t, est)}`;
  return `${head}<section class="focus ${kindClass(t, data.lists)}${fresh && look === 0 ? ' fresh' : ''}">
    ${mode === 'low' ? '<p class="lowline">Low-energy day: short steps first, half the time.</p>' : ''}
    <div class="fcard${look !== 0 ? ' looking' : ''}">${card}</div>
    ${trailNav(tr, look)}
    ${items}
    ${look === 0 ? `<div class="fbtns">
      <button class="btn pri big" data-act="now:done">${icon('check', 20)}<span>Done</span></button>
      <button class="btn sq" data-act="switch:open" aria-label="Switch to another task">${icon('swap', 20)}</button>
      <button class="btn sq" data-act="now:split" aria-label="Too big? Split it"${app.ui.splitting ? ' disabled' : ''}>${icon('scissors', 20)}</button></div>
    ${c.pinned ? '<button class="link sm backplan" data-act="switch:back">Back to my plan</button>' : ''}` : ''}
    <p class="cheer" id="cheer" aria-live="polite">${app.ui.splitting ? 'Splitting…' : ''}</p>
    ${paceRow(app)}
    ${breakCard(app)}
    ${staleCard(app, t.id)}
    ${status(app.msg)}
    ${laterLine(p) || overloadLine(plan) || nudge ? `<div class="ffoot">${laterLine(p)}${overloadLine(plan)}${nudge}</div>` : ''}
  </section>`;
}

/** The task's list, open right here on Now: tick through it while shopping, then go back to the step. */
function listHere(app, t, l) {
  const { done, total } = tally(l);
  return `<section class="nowlistview ${kindClass(t, app.data.lists)}">
    <p class="small mut nlfor">${icon(isNote(l) ? 'note' : 'list', 14)}For ${esc(t.title)}</p>
    <h2 class="nlname">${esc(l.name)}${total ? ` <span class="mut">${done}/${total}</span>` : ''}</h2>
    ${listBody(app, l, { onNow: true })}
    ${status(app.msg)}
    <div class="pad"><button class="btn wide" data-act="now:list" data-l="">${icon('left', 18)}Back to the task</button></div>
  </section>`;
}

const stepCount = t => (t.steps.length > 1 ? ` · ${t.steps.filter(x => x.done).length}/${t.steps.length}` : '');

const modeButton = (mode, open) => `<button class="modechip m-${mode}" data-act="now:modes" aria-expanded="${!!open}" aria-label="How is today? ${MODE_LABEL[mode]}">${icon(MODE_ICON[mode], 16)}${mode === 'normal' ? 'Today' : MODE_LABEL[mode]}</button>`;
const modePicker = mode => `<p class="small mut modesq">How is today?</p><div class="modes" role="group" aria-label="How is today?">${Object.keys(MODE_LABEL).map(m =>
  `<button class="chip" aria-pressed="${m === mode}" data-act="now:setmode" data-m="${m}">${icon(MODE_ICON[m], 15)}${MODE_LABEL[m]}</button>`).join('')}</div>`;

/** After Done: one optional tap for how long the step really took. Ignored means "as planned". */
function paceRow(app) {
  const p = app.ui.pace;
  if (!p || !app.data.log.some(l => l.at === p.at)) return '';
  return `<div class="pace"><p>"${esc(p.text)}" took:</p><div class="chips">${PACE.map(x =>
    `<button class="chip" data-act="now:pace" data-k="${x.key}"${x.key === 'planned' ? ' aria-pressed="true"' : ''}>${x.label}</button>`).join('')}</div></div>`;
}

function splitLocal(s) {
  return [{ id: uid(), text: `Open what you need for "${s.text}" and just look at it`, est: 2, done: false, actual: null },
    { id: uid(), text: s.text, est: Math.max(5, Math.min(SPLIT_MAX * 2, minsOf(s) - 2)), done: false, actual: null }];
}

export const actions = {
  'now:done': async (el, app, ctx) => {
    const c = current(app.data); if (!c) return;
    const focus = document.querySelector('.focus');
    if (!focus || focus.classList.contains('celebrate')) return;
    focus.classList.add('celebrate');
    const word = CHEERS[Math.floor(Math.random() * CHEERS.length)];
    const cheer = document.getElementById('cheer');
    if (cheer) cheer.textContent = word;
    haptic('medium');
    await wait(CELEBRATE_MS);
    app.msg = null;
    // Logged "as planned" (the minutes shown); the pace row can correct it.
    const shown = Math.round(minsOf(c.s) * speedFactor(app.data.log).f), at = Date.now();
    // A quick (0-minute) step has no pace to correct.
    app.ui.pace = shown ? { at, shown, text: c.s.text.length > 60 ? c.s.text.slice(0, 57) + '…' : c.s.text } : null;
    const brk = breakFor(app.data, shown); // a between-tasks habit, if this step was long enough
    app.ui.brk = brk ? { id: brk.id, name: brk.name, min: brk.min } : null;
    ctx.undoable(completeStep(app.data, c.t.id, c.s.id, shown, at), word);
  },
  'now:pace': (el, app, ctx) => {
    const p = app.ui.pace; app.ui.pace = null;
    if (!p) return ctx.render();
    if (el.dataset.k !== 'planned') ctx.commit(recordPace(app.data, p.at, el.dataset.k, p.shown)); else ctx.render();
    const cheer = document.getElementById('cheer'); if (cheer) cheer.textContent = 'Noted. Plans will use it.';
  },
  'now:look': (el, app, ctx) => {
    const d = Number(el.dataset.d);
    app.ui.look = d === 0 ? 0 : (app.ui.look || 0) + d;
    ctx.render();
  },
  'now:list': (el, app, ctx) => {
    flushBody(app, ctx);
    app.ui.nowList = el.dataset.l || null;
    app.msg = null; ctx.render(); window.scrollTo(0, 0);
  },
  'now:modes': (el, app, ctx) => { app.ui.modeOpen = !app.ui.modeOpen; ctx.render(); },
  'now:setmode': (el, app, ctx) => {
    const m = el.dataset.m;
    app.ui.modeOpen = false; app.ui.peek = false;
    app.msg = null; // each mode's screen says what it means
    ctx.commit(setMode(app.data, m));
  },
  'now:peek': (el, app, ctx) => { app.ui.peek = true; ctx.render(); },
  'now:split': async (el, app, ctx) => {
    const c = current(app.data); if (!c) return;
    const apiKey = app.data.settings.aiKey;
    if (!apiKey) { ctx.say('Smaller now. Add your Gemini key in Settings for smarter splits.'); return ctx.commit(replaceStep(app.data, c.t.id, c.s.id, splitLocal(c.s))); }
    app.ui.splitting = true; ctx.render();
    try {
      const parts = await splitStep({ apiKey, task: c.t.title, step: c.s });
      ctx.say(`Split into ${parts.length} smaller steps.`);
      ctx.commit(replaceStep(app.data, c.t.id, c.s.id, parts.map(x => ({ id: uid(), text: x.text, est: x.est, done: false, actual: null }))));
    } catch (e) {
      ctx.say(`${e.message} Used a simple split instead.`, true);
      ctx.commit(replaceStep(app.data, c.t.id, c.s.id, splitLocal(c.s)));
    } finally { app.ui.splitting = false; ctx.render(); }
  },
};
