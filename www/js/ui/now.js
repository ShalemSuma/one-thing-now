// The screen that matters: one task, one step, a focus ring. Readable in five seconds.
import { speedFactor, openSteps, minsOf } from '../plan.js';
import { schedule } from '../schedule.js';
import { overloadLine, fmtMin } from './fit.js';
import { needsDeadline } from '../deadlines.js';
import { completeStep, replaceStep, uid } from '../tasks.js';
import { splitStep } from '../ai.js';
import { parseD, fmtDay, fmtTime, iso } from '../dates.js';
import { icon } from './icons.js';
import { nowItems } from './lists.js';
import { esc, status, topbar, MENU } from './util.js';
import { wait, haptic } from './motion.js';
import { modeOf, setMode, LOW_STEP_MAX } from '../daymode.js';
import { PACE, recordPace } from '../pace.js';
import { staleCard } from './stale.js';
import { cleanBlocks, openBlock } from '../blocks.js';
import { holidaySet } from '../dates.js';
import { habitStrip, breakCard } from './habits.js';
import { breakFor } from '../habits.js';

const CELEBRATE_MS = 650;

const LABEL = { go: 'Due', soon: 'Tight · due', late: "Won't fit · due", over: 'Still open · was due' };
const MODE_LABEL = { normal: 'Normal day', low: 'Low energy', pause: 'Pause day' };
const MODE_ICON = { normal: 'sunrise', low: 'heart', pause: 'moon' };
const CHEERS = ['Nice.', 'One less.', 'Done. Breathe.', 'Good work.', 'That counts.'];
const SPLIT_MAX = 10;
const R = 94;

/** The step to do now: first in the day-by-day plan. p is the task's plan entry; plan is the whole plan. */
// On a low-energy day, the first short step planned for today comes first.
export function current(data) {
  const plan = schedule(data);
  const today = iso(new Date());
  const short = id => { const t = data.tasks.find(x => x.id === id), s = t && openSteps(t)[0]; return s && minsOf(s) <= LOW_STEP_MAX && plan.byId[id].start <= today; };
  const id = (modeOf(data) === 'low' && plan.order.find(short)) || plan.order[0];
  const t = id && data.tasks.find(x => x.id === id);
  return t ? { t, p: plan.byId[id], s: openSteps(t)[0], plan } : null;
}

const kindCls = t => (t.kind === 'life' ? 'k-life' : 'k-work');

/** One quiet line: a kind-coloured dot and the deadline, coloured only when it needs attention. */
function stateLine(t, p) {
  if (p.status === 'none') return `<span class="due">No deadline · ${esc(t.list)}</span>`;
  const due = `${fmtDay(parseD(t.due))}${t.time ? ' ' + fmtTime(t.time) : ''}`;
  return `<span class="due s-${p.status}">${LABEL[p.status]} ${esc(due)}</span>`;
}

/** Which block you are in and what is left of it: "After lunch · 1 h 40 left". */
function blockLine(data) {
  const kinds = new Map(data.tasks.map(t => [t.id, t.kind === 'life' ? 'life' : 'work']));
  const b = openBlock(cleanBlocks(data.settings.blocks), new Date(), holidaySet(data.holidays || ''), data.log, id => kinds.get(id), modeOf(data));
  if (!b) return '';
  return `<p class="blkline k-${b.kind}">${esc(b.name)} · ${b.left ? `${fmtMin(b.left)} left` : 'this block is done'}</p>`;
}

/** Today's planned time as a thin two-colour bar (teal work, lilac personal): concrete, not a countdown. */
function todayBar(plan, p) {
  if (p.start && p.start > iso(new Date())) return `<p class="mut small">Today's time is used. This is next, if you want to keep going.</p>`;
  const w = plan.today.work.planned, l = plan.today.life.planned, total = w + l;
  if (!total) return '';
  const words = [w && `<b class="w">${fmtMin(w)}</b> work`, l && `<b class="l">${fmtMin(l)}</b> personal`].filter(Boolean).join(' · ');
  return `<div class="tbar" aria-label="Planned today"><div class="bar"><i class="w" style="width:${(w / total) * 100}%"></i><i class="l" style="width:${(l / total) * 100}%"></i></div><p>Today: ${words}</p></div>`;
}

const CIRC = 2 * Math.PI * R;
const progressOf = t => (t.steps.length ? t.steps.filter(s => s.done).length / t.steps.length : 0);

// No timer: the step's rough size, and an arc for how far through the task you are. Done fills it.
function ring(est, progress) {
  return `<div class="ring"><svg viewBox="0 0 208 208" aria-hidden="true"><circle class="bgc" cx="104" cy="104" r="${R}"/>
    <circle class="fg" cx="104" cy="104" r="${R}" stroke-dasharray="${CIRC.toFixed(1)}" stroke-dashoffset="${(CIRC * (1 - progress)).toFixed(1)}"/></svg>
    <div class="burst" aria-hidden="true">${icon('check', 64)}</div>
    <div class="in"><span class="t">${est}</span><span class="s">${est ? 'minutes, about' : 'minutes · just do it'}</span></div></div>`;
}

function dots(t) {
  if (t.steps.length < 2 || t.steps.length > 12) return '';
  const firstOpen = t.steps.findIndex(s => !s.done);
  return `<div class="dots" aria-label="Step ${firstOpen + 1} of ${t.steps.length}">${t.steps.map((s, i) => `<i class="${s.done || i === firstOpen ? 'd' : ''}"></i>`).join('')}</div>`;
}

export function view(app) {
  const { data } = app;
  const c = current(data);
  const undated = needsDeadline(data.tasks).length;
  const nudge = undated ? `<button class="link" data-act="ask:open">${icon('calendar', 16)}Add deadlines (${undated} without)</button>` : '';
  const mode = modeOf(data);
  const head = topbar('Now', { left: MENU, right: modeButton(mode) }) + (app.ui.modeOpen ? modePicker(mode) : '') + habitStrip(app);
  if (mode === 'pause' && !app.ui.peek) return `${head}<div class="empty rest-day">${icon('moon', 56)}<b>Pause day</b>Nothing is planned for today. Your deadlines and reminders still stand.
    <p><button class="btn" data-act="now:setmode" data-m="normal">End the pause</button></p><p><button class="link" data-act="now:peek">Show the next thing anyway</button></p></div>${status(app.msg)}`;
  if (!c) return `${head}${paceRow(app)}${breakCard(app)}<div class="empty">${icon('target', 56)}<b>Nothing is waiting</b>Add the next thing that has a deadline.<p><button class="btn pri" data-act="sheet:open">${icon('plus', 18)}Add a task</button></p>${nudge}</div>${status(app.msg)}`;
  const { t, p, s, plan } = c, f = speedFactor(data.log);
  const est = Math.round(minsOf(s) * f.f);
  const items = nowItems(data, t); // a list to get through: shown instead of the ring, so Done stays in reach
  const fresh = app.ui.lastStep !== s.id;
  app.ui.lastStep = s.id;
  return `${head}<section class="focus ${kindCls(t)}${fresh ? ' fresh' : ''}">
    ${stateLine(t, p)}
    ${mode === 'low' ? '<p class="lowline">Low-energy day: short steps first, half the time.</p>' : ''}
    <p class="ftask">${s.text === t.title ? 'One step' : esc(t.title)}${stepCount(t)}${t.anxious ? ' <span class="pill warm">go small</span>' : ''}</p>
    <p class="fstep">${esc(s.text)}</p>
    ${dots(t)}
    ${items ? `${items}<p class="mut small">About ${est} min</p>` : ring(est, progressOf(t))}
    <div class="fbtns"><button class="btn pri big" data-act="now:done">${icon('check', 20)}Done</button></div>
    <div class="factions"><button class="link" data-act="now:split"${app.ui.splitting ? ' disabled' : ''}>${icon('scissors', 16)}${app.ui.splitting ? 'Splitting…' : 'Too big? Split it'}</button></div>
    <p class="cheer" id="cheer" aria-live="polite"></p>
    ${paceRow(app)}
    ${breakCard(app)}
    ${staleCard(app, t.id)}
    ${todayBar(plan, p)}
    ${blockLine(data)}
    ${overloadLine(plan)}
    ${status(app.msg)}
    ${nudge}
  </section>`;
}

const stepCount = t => (t.steps.length > 1 ? ` · ${t.steps.filter(x => x.done).length}/${t.steps.length}` : '');

const modeButton = mode => `<button class="modechip m-${mode}" data-act="now:modes" aria-expanded="false" aria-label="How is today? ${MODE_LABEL[mode]}">${icon(MODE_ICON[mode], 16)}${mode === 'normal' ? 'Today' : MODE_LABEL[mode]}</button>`;
const modePicker = mode => `<div class="modes" role="group" aria-label="How is today?">${Object.keys(MODE_LABEL).map(m =>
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
