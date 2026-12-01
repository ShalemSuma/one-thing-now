// The only screen that matters: one task, one step.
import { rank, speedFactor, openSteps } from '../plan.js';
import { completeStep, replaceStep, uid } from '../tasks.js';
import { parseD, fmtDay, fmtTime } from '../dates.js';
import { esc, status } from './util.js';

const LABEL = { go: 'On track', soon: 'Start today', late: 'Behind: using your buffer' };
const SPLIT_MAX = 10;

export function current(data) {
  const top = rank(data)[0];
  return top ? { ...top, s: openSteps(top.t)[0] } : null;
}

export function view(app) {
  const { data } = app;
  const c = current(data);
  const undated = data.tasks.filter(t => !t.done && !t.due).length;
  const nudge = undated ? `<button class="link small" data-act="go" data-v="tasks" data-f="inbox">${undated} without a deadline</button>` : '';
  if (!c) return `<section class="empty"><p class="step">Nothing is waiting.</p><p class="mut">Add the next thing that has a deadline.</p><button class="pri big" data-act="go" data-v="add">Add a task</button>${nudge}</section>`;
  const { t, p, s } = c, f = speedFactor(data.log);
  const running = data.active && data.active.stepId === s.id;
  const due = `${fmtDay(parseD(t.due))}${t.time ? ' ' + fmtTime(t.time) : ''}`;
  const stepsLeft = openSteps(t).length;
  return `<div class="card"><div class="strip ${p.status}"><span>${LABEL[p.status]}</span><span>Due ${esc(due)}</span></div>
  <div class="inner">
    <p class="task">${s.text === t.title ? 'One step' : esc(t.title)}${t.anxious ? ' <span class="tag">go small</span>' : ''}</p>
    <p class="step">${esc(s.text)}</p>
    <p class="est">About ${Math.round((s.est || 15) * f.f)} min${stepsLeft > 1 ? ` · ${stepsLeft - 1} more after this` : ''}</p>
    <div class="row">
      ${running ? `<span class="timer" id="timer">0:00</span><button class="pri big" data-act="now:done">Done</button>`
                : `<button class="pri big" data-act="now:start">Start</button><button data-act="now:done">Already done</button>`}
    </div>
    <div class="row" style="margin-top:6px"><button class="link" data-act="now:split">Too big? Split it</button>${running ? '<button class="link" data-act="now:stop">Stop timer</button>' : ''}</div>
    ${status(app.msg)}
  </div></div>${nudge ? `<p class="center">${nudge}</p>` : ''}`;
}

function splitLocal(s) {
  return [{ id: uid(), text: `Open what you need for "${s.text}" and just look at it`, est: 2, done: false, actual: null },
    { id: uid(), text: s.text, est: Math.max(5, Math.min(SPLIT_MAX * 2, (s.est || 15) - 2)), done: false, actual: null }];
}

export const actions = {
  'now:start': (el, app, ctx) => { const c = current(app.data); if (c) ctx.commit({ ...app.data, active: { stepId: c.s.id, startedAt: Date.now() } }); },
  'now:stop': (el, app, ctx) => ctx.commit({ ...app.data, active: null }),
  'now:done': (el, app, ctx) => {
    const c = current(app.data); if (!c) return;
    const a = app.data.active && app.data.active.stepId === c.s.id ? Math.max(1, Math.round((Date.now() - app.data.active.startedAt) / 60000)) : null;
    ctx.say(a ? `Done in ${a} min. Next one.` : 'Done. Next one.');
    ctx.commit(completeStep(app.data, c.t.id, c.s.id, a));
  },
  'now:split': (el, app, ctx) => {
    const c = current(app.data); if (!c) return;
    ctx.say('Smaller now. Edit the task to change these steps.');
    ctx.commit(replaceStep(app.data, c.t.id, c.s.id, splitLocal(c.s)));
  },
};

export function tick(data) {
  const el = document.getElementById('timer');
  if (!el || !data.active) return;
  const sec = Math.max(0, Math.floor((Date.now() - data.active.startedAt) / 1000));
  el.textContent = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
}
