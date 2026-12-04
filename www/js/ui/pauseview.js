// The app-wide pause: one tap on any main tab (or the widget) pauses for an hour. While paused, Now shows
// when you are back and other lengths; the other tabs show a strip under the header.
import { activePause, startPause, endPause, PAUSE_CHOICES, PAUSE_DEFAULT } from '../pause.js';
import { fmtMin } from './fit.js';
import { icon } from './icons.js';
import { val } from './util.js';

const MAX_UNTIL = 12 * 60;
export const clock = ms => new Date(ms).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

/** The header button on every main tab: one tap pauses for an hour. While paused, the strip (or Now) is the way back. */
export const pauseButton = away => (away ? ''
  : `<button class="modechip pausebtn" data-act="pause:start" data-m="${PAUSE_DEFAULT}" aria-label="Pause everything for ${fmtMin(PAUSE_DEFAULT)}">${icon('pause', 16)}Pause</button>`);

/** Under the header on the other tabs while paused. */
export const pauseStrip = p => `<div class="pausestrip" role="status">${icon('pause', 15)}<span>Paused until <b>${clock(p.to)}</b></span>
  <button class="link sm" data-act="go" data-v="now">Change</button><button class="btn sm pri" data-act="pause:end">I'm back</button></div>`;

/** Fill in the header button and, off Now, the strip. */
export function withPause(html, p, view) {
  const out = html.replace('<!--pause-->', pauseButton(p));
  return p && view !== 'now' ? out.replace('</header>', `</header>${pauseStrip(p)}`) : out;
}

/** Now while paused: when you are back, and other lengths (counted from now). */
export function pausedView(p) {
  return `<div class="empty away">${icon('pause', 56)}<b>Paused until ${clock(p.to)}</b>Tasks, habits and reminders are waiting.
    Anything due while you are away comes when you are back.
    <p><button class="btn pri" data-act="pause:end">I'm back</button></p></div>
  <div class="pausepanel"><p class="small mut">Back at another time? From now:</p>
  <div class="modes" role="group" aria-label="Pause for">${PAUSE_CHOICES.map(m => `<button class="chip" data-act="pause:start" data-m="${m}">${fmtMin(m)}</button>`).join('')}</div>
  <form class="row pauseuntil" data-submit="pause:until"><label class="small mut" for="pause-until">Until</label><input id="pause-until" type="time" required><button class="btn sm" type="submit">Set</button></form></div>`;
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
  app.ui.modeOpen = false; app.msg = null; // the strip or the paused screen says until when
  ctx.commit(startPause(app.data, mins));
};

export const actions = {
  'pause:start': (el, app, ctx) => begin(app, ctx, Number(el.dataset.m)),
  'pause:until': (el, app, ctx) => begin(app, ctx, minsUntil(val('pause-until'))),
  'pause:end': (el, app, ctx) => {
    const p = activePause(app.data), mins = p ? (Date.now() - p.from) / 60000 : 0;
    ctx.say(mins >= 1 ? `Welcome back. Away ${fmtMin(mins)}; everything picks up from here.` : 'Welcome back.');
    ctx.commit(endPause(app.data));
  },
};
