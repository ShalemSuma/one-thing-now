// "When is it due?": one task at a time, one tap each. Opens after adding tasks without a deadline
// and from the "without a deadline" links. The app plans backwards from deadlines, so it asks.
import { needsDeadline, deadlineOptions, workLeft, setDeadline } from '../deadlines.js';
import { parseD, fmtDay } from '../dates.js';
import { icon } from './icons.js';
import { esc, topbar, BACK } from './util.js';
import { haptic } from './motion.js';
import { schedule } from '../schedule.js';
import { overloadBanner } from './fit.js';
import { shortLabel } from '../folders.js';

/** Open the prompt for these task ids (or every task missing a deadline). Returns false when none need one. */
export function startAsk(app, ctx, ids = null, opts = {}) {
  const queue = needsDeadline(app.data.tasks, ids).map(t => t.id);
  if (!queue.length) return false;
  app.ui.ask = { queue, i: 0 };
  ctx.go('ask', opts);
  return true;
}

const currentTask = app => {
  const a = app.ui.ask;
  return a && a.i < a.queue.length ? app.data.tasks.find(t => t.id === a.queue[a.i]) : null;
};

export const hasQuestion = app => !!currentTask(app);

export function view(app) {
  const a = app.ui.ask, t = currentTask(app);
  const head = topbar('Deadlines', { left: BACK('now') });
  if (!t) {
    const set = a ? a.queue.filter(id => (app.data.tasks.find(x => x.id === id) || {}).due).length : 0;
    return `${head}${app.quick ? '' : overloadBanner(schedule(app.data))}<div class="empty">${icon('calendar', 56)}<b>All set</b>${set ? `${set} deadline${set === 1 ? '' : 's'} added.` : 'Nothing left to ask.'}
      <p><button class="btn pri" data-act="go" data-v="now">${icon('target', 18)}Go to Now</button></p></div>`;
  }
  const opts = deadlineOptions();
  return `${head}<section class="ask">
    <p class="mut small">${a.i + 1} of ${a.queue.length}</p>
    <p class="ftask">When is this due?</p>
    <p class="fstep">${esc(t.title)}</p>
    <p class="mut small">${esc(shortLabel(t.list))} · ${esc(workLeft(t))}</p>
    <div class="askopts">${opts.map(o => `<button class="chip" data-act="ask:set" data-d="${o.date}">${esc(o.label)}<span class="mut">${esc(fmtDay(parseD(o.date)))}</span></button>`).join('')}
      <label class="chip">${icon('calendar', 16)}Pick a date<input type="date" data-input="ask:pick" aria-label="Pick a date"></label></div>
    <div class="factions"><button class="link" data-act="ask:none">No deadline</button><button class="link" data-act="ask:later">Ask me later</button></div>
  </section>`;
}

function next(app, ctx, data) {
  app.ui.ask = { ...app.ui.ask, i: app.ui.ask.i + 1 };
  if (data) ctx.commit(data); else ctx.render();
}

function answer(app, ctx, due) {
  const t = currentTask(app);
  if (!t) return;
  haptic('light');
  next(app, ctx, { ...app.data, tasks: app.data.tasks.map(x => (x.id === t.id ? setDeadline(x, due) : x)) });
}

export const actions = {
  'ask:open': (el, app, ctx) => { if (!startAsk(app, ctx)) ctx.say('Every task has a deadline.'); },
  'ask:set': (el, app, ctx) => answer(app, ctx, el.dataset.d),
  'ask:pick': (el, app, ctx) => { if (el.value) answer(app, ctx, el.value); },
  'ask:none': (el, app, ctx) => answer(app, ctx, ''),
  'ask:later': (el, app, ctx) => next(app, ctx, null),
};
