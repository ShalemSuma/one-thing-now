// "Make it fit": shown when there is more to do than time before a deadline.
// Three ways out, each one tap: move deadlines to when the plan can finish them, make a block longer,
// or take a task off the clock. Nothing changes without a tap.
import { schedule, suggestedMoves, extraThatFits } from '../schedule.js';
import { cleanBlocks, addTime } from '../blocks.js';
import { setDeadline } from '../deadlines.js';
import { parseD, fmtDay } from '../dates.js';
import { icon } from './icons.js';
import { esc, topbar, BACK, status } from './util.js';

const KIND_NAME = { work: 'work', life: 'personal' };

export function fmtMin(m) {
  const n = Math.round(m);
  if (n < 60) return `${n} min`;
  if (n >= 600) return `${Math.round(n / 60)} h`; // past 10 hours, minutes are noise
  const h = Math.floor(n / 60), r = n % 60;
  return r ? `${h} h ${String(r).padStart(2, '0')}` : `${h} h`;
}

const day = isoDate => fmtDay(parseD(isoDate));

/** A quiet line under the step on Now: one gentle heads-up, never an alarm above the step. */
export function overloadLine(plan) {
  return plan.overload.length ? `<button class="full" data-act="go" data-v="fit">${icon('flag', 15)}<span>Too much before a deadline · <u>Make it fit</u></span></button>` : '';
}

/** One line for the first overload, linking to the fit screen. '' when everything fits. */
export function overloadBanner(plan) {
  const o = plan.overload[0];
  if (!o) return '';
  return `<button class="banner" data-act="go" data-v="fit">${icon('flag', 18)}<span>Too much before ${esc(day(o.by))}: ${fmtMin(o.need)} of ${KIND_NAME[o.kind]} tasks, room for ${fmtMin(o.room)}.<b>Make it fit</b></span></button>`;
}

export function view(app) {
  const { data } = app;
  const plan = schedule(data);
  const head = topbar('Make it fit', { left: BACK('now') });
  if (!plan.overload.length) {
    return `${head}<div class="empty">${icon('check', 56)}<b>Everything fits</b>Your tasks fit the time you have before each deadline.
      <p><button class="btn pri" data-act="go" data-v="now">${icon('target', 18)}Go to Now</button></p></div>${status(app.msg)}`;
  }
  const blocks = cleanBlocks(data.settings.blocks);
  const summary = plan.overload.map(o => `<p><b>Before ${esc(day(o.by))}:</b> ${fmtMin(o.need)} of ${KIND_NAME[o.kind]} tasks are due, and your ${KIND_NAME[o.kind]} blocks give ${fmtMin(o.room)}.</p>`).join('');
  const moves = suggestedMoves(plan, data);
  const moveRows = moves.map(m => `<li class="fitrow"><div><b>${esc(m.title)}</b><span class="mut small">${esc(day(m.from))} → ${esc(day(m.to))}</span></div>
      <div class="row"><button class="btn" data-act="fit:move" data-id="${esc(m.id)}" data-to="${m.to}">Move</button><button class="link" data-act="fit:none" data-id="${esc(m.id)}">No deadline</button></div></li>`).join('');
  const budgets = plan.overload.map(o => {
    const m = extraThatFits(data, o.kind);
    const grown = m ? addTime(blocks, o.kind, m).find((b, i) => b.min !== blocks[i].min) : null;
    return grown ? `<p>${fmtMin(m)} more a day for ${KIND_NAME[o.kind]} tasks fits everything: ${esc(grown.name)} becomes ${fmtMin(grown.min)}.</p>
      <button class="btn" data-act="fit:budget" data-k="${o.kind}" data-m="${m}">Make ${esc(grown.name)} ${fmtMin(grown.min)}</button>`
      : `<p>Even 10 more hours a day would not fit the ${KIND_NAME[o.kind]} tasks. Move some deadlines.</p>`;
  }).join('');
  return `${head}${status(app.msg)}
    <div class="card">${summary}</div>
    <p class="ghead">Move deadlines</p>
    <div class="card"><p class="small mut">To the day the plan can finish them. The most urgent deadlines stay.</p>
      <ul class="list fit">${moveRows}</ul>
      ${moves.length > 1 ? `<button class="btn pri wide" data-act="fit:all">Move all ${moves.length}</button>` : ''}</div>
    <p class="ghead">A longer block</p>
    <div class="card">${budgets}</div>
    <p class="ghead">Or drop a task</p>
    <div class="card"><p class="small mut">Open it from Tasks and delete it, or set it to no deadline above.</p></div>`;
}

const withTask = (data, id, fn) => ({ ...data, tasks: data.tasks.map(t => (t.id === id ? fn(t) : t)) });

export const actions = {
  'fit:move': (el, app, ctx) => { ctx.say('Deadline moved.'); ctx.commit(withTask(app.data, el.dataset.id, t => setDeadline(t, el.dataset.to))); },
  'fit:none': (el, app, ctx) => { ctx.say('Deadline removed. It waits until dated tasks are done.'); ctx.commit(withTask(app.data, el.dataset.id, t => setDeadline(t, ''))); },
  'fit:all': (el, app, ctx) => {
    const moves = suggestedMoves(schedule(app.data), app.data);
    const to = new Map(moves.map(m => [m.id, m.to]));
    ctx.say(`Moved ${moves.length} deadlines.`);
    ctx.commit({ ...app.data, tasks: app.data.tasks.map(t => (to.has(t.id) ? setDeadline(t, to.get(t.id)) : t)) });
  },
  'fit:budget': (el, app, ctx) => {
    const m = Number(el.dataset.m), kind = el.dataset.k === 'life' ? 'life' : 'work';
    if (!(m > 0)) return;
    ctx.say(`Block lengthened by ${fmtMin(m)}. Change it any time in Settings → Your day.`);
    ctx.commit({ ...app.data, settings: { ...app.data.settings, blocks: addTime(cleanBlocks(app.data.settings.blocks), kind, m) } });
  },
};
