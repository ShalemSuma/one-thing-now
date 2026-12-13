// Waiting on someone, on screen: the sheet that starts a wait (from Switch), and the check-in card that takes Now's
// place on the check-in day. The card asks one question; it never shows the task's work until they get back.
import { startWaiting, heardBack, nudged, waitLonger, askAgain, backIn, WAIT_CHOICES, DEFAULT_WAIT_DAYS, NAME_MAX } from '../waiting.js';
import { letGo } from '../stale.js';
import { completeStep } from '../tasks.js';
import { openSteps, minsOf } from '../plan.js';
import { switchTo } from '../focus.js';
import { shortDay } from '../morning.js';
import { icon } from './icons.js';
import { esc, status, folderClass } from './util.js';
import { closeSheet } from './motion.js';

const LONGER_DAYS = 7;
const times = n => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);

/** The sheet: who you are waiting on, and when to check in. */
export function waitSheet(app) {
  const s = app.ui.sheet, t = app.data.tasks.find(x => x.id === s.id);
  if (!t) return '';
  const back = s.back || backIn(DEFAULT_WAIT_DAYS), step = t.steps.length > 1 ? openSteps(t)[0] : null;
  return `<div class="scrim sheet-scrim" data-act="sheet:close"></div>
  <section class="sheet waitsheet" role="dialog" aria-label="Waiting on someone"><div class="grab" aria-hidden="true"></div>
    <p class="sheettitle">Waiting on someone</p>
    <p class="small mut">"${esc(t.title)}" leaves Now until the day you pick. Then you get one question: have they got back to you?</p>
    <label class="small mut" for="w-on">Who are you waiting on?</label>
    <input id="w-on" data-input="wait:on" value="${esc(s.on || '')}" maxlength="${NAME_MAX}" placeholder="A name" autocomplete="off">
    ${step ? `<label class="wdone"><input type="checkbox" id="w-done" data-input="wait:done"${s.done ? ' checked' : ''}> I've done "${esc(step.text)}"</label>` : ''}
    <p class="small mut">Check in</p>
    <div class="chips">${WAIT_CHOICES.map(([label, days]) => { const d = backIn(days); return `<button class="chip" aria-pressed="${d === back}" data-act="wait:pickday" data-d="${d}">${esc(label)} <span class="mut">${esc(shortDay(d))}</span></button>`; }).join('')}</div>
    ${status(app.msg)}
    <button class="btn pri big wide" data-act="wait:start">${icon('clock', 18)}Wait until ${esc(shortDay(back))}</button>
  </section>`;
}

const nudgeCard = (t, w) => `<p class="fmeta"><span class="due">Waiting on ${esc(w.on)} since ${esc(shortDay(w.since))}</span></p>
    <p class="ftitle">${esc(t.title)}</p>
    <p class="fstep">Send ${esc(w.on)} a short nudge.</p>
    <p class="small mut">One friendly line is enough: you're just checking in.</p>`;

const askCard = (t, w) => `<p class="fmeta"><span class="due">Waiting on ${esc(w.on)} since ${esc(shortDay(w.since))}${w.nudges ? ` · nudged ${times(w.nudges)}` : ''}</span></p>
    <p class="ftitle">${esc(t.title)}</p>
    <p class="fstep">${askAgain(t) ? `You've nudged ${esc(w.on)} ${times(w.nudges)}. Still waiting on this?` : `Have you heard back from ${esc(w.on)}?`}</p>`;

function buttons(app, t) {
  const id = esc(t.id);
  if (app.ui.nudging === t.id) {
    return `<div class="fbtns"><button class="btn" data-act="wait:nudgeoff">Not now</button>
      <button class="btn pri big" data-act="wait:nudged" data-id="${id}">${icon('check', 20)}<span>Nudged</span></button></div>`;
  }
  const got = `<button class="btn pri big" data-act="wait:got" data-id="${id}">${icon('check', 20)}<span>They got back</span></button>`;
  if (askAgain(t)) {
    return `<div class="fbtns"><button class="btn" data-act="wait:until" data-id="${id}" data-d="${backIn(LONGER_DAYS)}">Wait a week</button>${got}</div>
      <div class="chips wmore"><button class="chip" data-act="wait:letgo" data-id="${id}">${icon('wave', 15)}Let it go</button>
      <button class="chip" data-act="edit:open" data-id="${id}">${icon('pencil', 15)}Change the plan</button></div>`;
  }
  const more = app.ui.waitMore === t.id
    ? `<div class="chips wmore">${WAIT_CHOICES.map(([label, days]) => `<button class="chip" data-act="wait:until" data-id="${id}" data-d="${backIn(days)}">${icon('calendar', 15)}${esc(label)}</button>`).join('')}</div>`
    : `<button class="link sm" data-act="wait:more" data-id="${id}">Give them more time</button>`;
  return `<div class="fbtns"><button class="btn" data-act="wait:nudge" data-id="${id}">Not yet: nudge</button>${got}</div>${more}`;
}

/** The check-in, in Now's place. */
export function checkinView(app, t) {
  const w = t.wait;
  return `<section class="focus checkin ${folderClass(t, app.data.lists)}">
    <div class="fcard">${app.ui.nudging === t.id ? nudgeCard(t, w) : askCard(t, w)}</div>
    ${buttons(app, t)}
    ${status(app.msg)}
  </section>`;
}

const clearUi = app => { app.ui.nudging = null; app.ui.waitMore = null; app.msg = null; };
const titleOf = (app, id) => { const t = app.data.tasks.find(x => x.id === id); return t ? t.title : ''; };

export const actions = {
  'wait:open': async (el, app, ctx) => {
    const id = el.dataset.id;
    if (app.ui.sheet) await closeSheet();
    app.ui.sheet = { kind: 'wait', id, on: '', back: backIn(DEFAULT_WAIT_DAYS) }; app.msg = null; ctx.render();
    setTimeout(() => { const i = document.getElementById('w-on'); if (i) i.focus(); }, 60);
  },
  'wait:on': (el, app) => { app.ui.sheet = { ...app.ui.sheet, on: el.value }; },
  'wait:done': (el, app) => { app.ui.sheet = { ...app.ui.sheet, done: el.checked }; },
  'wait:pickday': (el, app, ctx) => { app.ui.sheet = { ...app.ui.sheet, back: el.dataset.d }; ctx.render({ keepFocus: 'w-on' }); },
  'wait:start': async (el, app, ctx) => {
    const s = app.ui.sheet, on = (s.on || '').trim();
    if (!on) return ctx.say('Who are you waiting on? A first name is enough.', true);
    await closeSheet();
    app.ui.sheet = null; app.ui.look = 0;
    // Your part, ticked off first when you say it is done (only ever one of several steps, so the task stays open).
    const t = app.data.tasks.find(x => x.id === s.id), step = s.done && t && t.steps.length > 1 ? openSteps(t)[0] : null;
    const before = step && openSteps(t).length > 1 ? completeStep(app.data, t.id, step.id, minsOf(step)) : app.data;
    const next = startWaiting(before, s.id, on, s.back);
    const w = next.tasks.find(t => t.id === s.id).wait;
    ctx.say(`Off Now until ${shortDay(w.back)}. Then I'll ask if ${w.on} got back to you.`);
    ctx.commit(next);
  },
  'wait:got': (el, app, ctx) => {
    clearUi(app);
    ctx.say('Good. Its next step is on Now.');
    ctx.commit(switchTo(heardBack(app.data, el.dataset.id), el.dataset.id));
  },
  'wait:nudge': (el, app, ctx) => { app.ui.nudging = el.dataset.id; app.ui.waitMore = null; ctx.render(); },
  'wait:nudgeoff': (el, app, ctx) => { app.ui.nudging = null; ctx.render(); },
  'wait:nudged': (el, app, ctx) => {
    clearUi(app);
    const next = nudged(app.data, el.dataset.id);
    ctx.say(`Nudged. I'll ask again on ${shortDay(next.tasks.find(t => t.id === el.dataset.id).wait.back)}.`);
    ctx.commit(next);
  },
  'wait:more': (el, app, ctx) => { app.ui.waitMore = el.dataset.id; ctx.render(); },
  'wait:until': (el, app, ctx) => {
    clearUi(app);
    ctx.say(`Fine. I'll ask again on ${shortDay(el.dataset.d)}.`);
    ctx.commit(waitLonger(app.data, el.dataset.id, el.dataset.d));
  },
  'wait:letgo': (el, app, ctx) => {
    const id = el.dataset.id, title = titleOf(app, id);
    clearUi(app);
    ctx.undoable(letGo(app.data, id), `Let go of "${title}". It's under Completed if you want it back.`);
  },
};
