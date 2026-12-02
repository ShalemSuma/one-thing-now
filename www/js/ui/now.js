// The screen that matters: one task, one step, a focus ring. Readable in five seconds.
import { rank, speedFactor, openSteps, nextUndated } from '../plan.js';
import { needsDeadline } from '../deadlines.js';
import { completeStep, replaceStep, uid } from '../tasks.js';
import { splitStep } from '../ai.js';
import { parseD, fmtDay, fmtTime, iso } from '../dates.js';
import { icon } from './icons.js';
import { esc, status, topbar, MENU } from './util.js';
import { wait, haptic } from './motion.js';

const CELEBRATE_MS = 650;

const LABEL = { go: 'On track', soon: 'Start today', late: 'Behind: using buffer', over: 'Overdue' };
const SPLIT_MAX = 10, DEFAULT_EST = 15;
const R = 94;

/** The step to do now: the most urgent dated task, or else an undated one (p is null then). */
export function current(data) {
  const top = rank(data)[0];
  if (top) return { ...top, s: openSteps(top.t)[0] };
  const t = nextUndated(data);
  return t ? { t, p: null, s: openSteps(t)[0] } : null;
}

function stateLine(t, p) {
  if (!p) return `<span class="state go">No deadline · ${esc(t.list)}</span>`;
  const due = `${fmtDay(parseD(t.due))}${t.time ? ' ' + fmtTime(t.time) : ''}`;
  return `<span class="state ${p.status}">${t.due < iso(new Date()) ? LABEL.over : LABEL[p.status]} · due ${esc(due)}</span>`;
}

// No timer: the step and its rough size, then Done whenever it is done.
function ring(est) {
  return `<div class="ring"><svg viewBox="0 0 208 208" aria-hidden="true"><circle class="bgc" cx="104" cy="104" r="${R}"/></svg>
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
  const { t, p, s } = c, f = speedFactor(data.log);
  const est = Math.round((s.est || DEFAULT_EST) * f.f);
  const left = openSteps(t).length - 1;
  const fresh = app.ui.lastStep !== s.id;
  app.ui.lastStep = s.id;
  return `${head}<section class="focus${fresh ? ' fresh' : ''}">
    ${stateLine(t, p)}
    <p class="ftask">${s.text === t.title ? 'One step' : esc(t.title)}${t.anxious ? ' <span class="pill warm">go small</span>' : ''}</p>
    <p class="fstep">${esc(s.text)}</p>
    ${dots(t)}
    ${ring(est)}
    <div class="fbtns"><button class="btn pri big" data-act="now:done">${icon('check', 20)}Done</button></div>
    <div class="factions"><button class="link" data-act="now:split"${app.ui.splitting ? ' disabled' : ''}>${icon('scissors', 16)}${app.ui.splitting ? 'Splitting…' : 'Too big? Split it'}</button></div>
    ${left > 0 ? `<p class="mut small">${left} more step${left === 1 ? '' : 's'} after this</p>` : ''}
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
    haptic('medium');
    await wait(CELEBRATE_MS);
    app.msg = null;
    ctx.undoable(completeStep(app.data, c.t.id, c.s.id, null), 'Done. Next one.');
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
