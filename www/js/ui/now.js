// The screen that matters: one task, one step, a focus ring. Readable in five seconds.
import { speedFactor, openSteps } from '../plan.js';
import { schedule } from '../schedule.js';
import { overloadLine, fmtMin } from './fit.js';
import { needsDeadline } from '../deadlines.js';
import { completeStep, replaceStep, uid } from '../tasks.js';
import { splitStep } from '../ai.js';
import { parseD, fmtDay, fmtTime, iso } from '../dates.js';
import { icon } from './icons.js';
import { esc, status, topbar, MENU } from './util.js';
import { wait, haptic } from './motion.js';

const CELEBRATE_MS = 650;

const LABEL = { go: 'Due', soon: 'Tight · due', late: "Won't fit · due", over: 'Overdue · was due' };
const CHEERS = ['Nice.', 'One less.', 'Done. Breathe.', 'Good work.', 'That counts.'];
const SPLIT_MAX = 10, DEFAULT_EST = 15;
const R = 94;

/** The step to do now: first in the day-by-day plan. p is the task's plan entry; plan is the whole plan. */
export function current(data) {
  const plan = schedule(data);
  const id = plan.order[0];
  const t = id && data.tasks.find(x => x.id === id);
  return t ? { t, p: plan.byId[id], s: openSteps(t)[0], plan } : null;
}

const kindCls = t => (t.kind === 'life' ? 'k-life' : 'k-work');

/** One quiet line: a kind-coloured dot and the deadline, coloured only when it needs attention. */
function stateLine(t, p) {
  if (p.status === 'none') return `<span class="due">No deadline · ${esc(t.list)}</span>`;
  const due = `${fmtDay(parseD(t.due))}${t.time ? ' ' + fmtTime(t.time) : ''}`;
  return `<span class="due ${p.status}">${LABEL[p.status]} ${esc(due)}</span>`;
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
    <div class="in"><span class="t">${est}</span><span class="s">minutes, about</span></div></div>`;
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
  const head = topbar('Now', { left: MENU });
  if (!c) return `${head}<div class="empty">${icon('target', 56)}<b>Nothing is waiting</b>Add the next thing that has a deadline.<p><button class="btn pri" data-act="sheet:open">${icon('plus', 18)}Add a task</button></p>${nudge}</div>${status(app.msg)}`;
  const { t, p, s, plan } = c, f = speedFactor(data.log);
  const est = Math.round((s.est || DEFAULT_EST) * f.f);
  const fresh = app.ui.lastStep !== s.id;
  app.ui.lastStep = s.id;
  return `${head}<section class="focus ${kindCls(t)}${fresh ? ' fresh' : ''}">
    ${stateLine(t, p)}
    <p class="ftask">${s.text === t.title ? 'One step' : esc(t.title)}${t.anxious ? ' <span class="pill warm">go small</span>' : ''}</p>
    <p class="fstep">${esc(s.text)}</p>
    ${dots(t)}
    ${ring(est, progressOf(t))}
    <div class="fbtns"><button class="btn pri big" data-act="now:done">${icon('check', 20)}Done</button></div>
    <div class="factions"><button class="link" data-act="now:split"${app.ui.splitting ? ' disabled' : ''}>${icon('scissors', 16)}${app.ui.splitting ? 'Splitting…' : 'Too big? Split it'}</button></div>
    <p class="cheer" id="cheer" aria-live="polite"></p>
    ${todayBar(plan, p)}
    ${overloadLine(plan)}
    ${status(app.msg)}
    ${nudge}
  </section>`;
}

function splitLocal(s) {
  return [{ id: uid(), text: `Open what you need for "${s.text}" and just look at it`, est: 2, done: false, actual: null },
    { id: uid(), text: s.text, est: Math.max(5, Math.min(SPLIT_MAX * 2, (s.est || DEFAULT_EST) - 2)), done: false, actual: null }];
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
    ctx.undoable(completeStep(app.data, c.t.id, c.s.id, null), word);
  },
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
