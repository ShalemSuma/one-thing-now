// Now: the app-wide pause. A button beside Today; while paused, Now shows only when you are back.
import { activePause, startPause, endPause, extendPause, PAUSE_CHOICES, PAUSE_DEFAULT } from '../pause.js';
import { fmtMin } from './fit.js';
import { icon } from './icons.js';
import { val } from './util.js';

const EXTRA = 30, MAX_UNTIL = 12 * 60;
const clock = ms => new Date(ms).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

export const pauseButton = open => `<button class="ib pausebtn" data-act="pause:panel" aria-expanded="${!!open}" aria-label="Pause everything">${icon('pause', 20)}</button>`;

/** The choices: tap one and the pause starts. An hour unless you pick otherwise. */
export const pausePanel = () => `<div class="pausepanel">
  <p class="small mut">Out for a while? Tasks, habits and reminders wait until you are back.</p>
  <div class="modes" role="group" aria-label="Pause for">${PAUSE_CHOICES.map(m =>
    `<button class="chip${m === PAUSE_DEFAULT ? ' pri' : ''}" data-act="pause:start" data-m="${m}">${icon('pause', 14)}${fmtMin(m)}</button>`).join('')}</div>
  <form class="row pauseuntil" data-submit="pause:until"><label class="small mut" for="pause-until">Until</label><input id="pause-until" type="time" required><button class="btn sm" type="submit">Pause</button></form></div>`;

/** Now while paused. */
export function pausedView(p) {
  return `<div class="empty away">${icon('pause', 56)}<b>Paused until ${clock(p.to)}</b>Tasks, habits and reminders are waiting.
    When you are back they carry on from where they stopped.
    <p><button class="btn pri" data-act="pause:end">I'm back</button></p>
    <p><button class="link" data-act="pause:more">${fmtMin(EXTRA)} more</button></p></div>`;
}

/** Minutes from now until a clock time today (or tomorrow, if it has passed). */
function minsUntil(hhmm, now = new Date()) {
  if (!/^\d{2}:\d{2}$/.test(hhmm)) return 0;
  const [h, m] = hhmm.split(':').map(Number);
  const diff = (h * 60 + m - (now.getHours() * 60 + now.getMinutes()) + 1440) % 1440;
  return Math.min(MAX_UNTIL, diff);
}

const begin = (app, ctx, mins) => {
  if (!(mins > 0)) return ctx.say('Pick a time later than now.', true);
  app.ui.pauseOpen = false; app.ui.modeOpen = false; app.msg = null;
  ctx.commit(startPause(app.data, mins));
};

export const actions = {
  'pause:panel': (el, app, ctx) => { app.ui.pauseOpen = !app.ui.pauseOpen; app.ui.modeOpen = false; ctx.render(); },
  'pause:start': (el, app, ctx) => begin(app, ctx, Number(el.dataset.m)),
  'pause:until': (el, app, ctx) => begin(app, ctx, minsUntil(val('pause-until'))),
  'pause:more': (el, app, ctx) => ctx.commit(extendPause(app.data, EXTRA)),
  'pause:end': (el, app, ctx) => {
    const p = activePause(app.data), mins = p ? (Date.now() - p.from) / 60000 : 0;
    ctx.say(mins >= 1 ? `Welcome back. Away ${fmtMin(mins)}; everything picks up from here.` : 'Welcome back.');
    ctx.commit(endPause(app.data));
  },
};
