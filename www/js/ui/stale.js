// The one-time check-in for a task that has waited a while: new date, smaller first step, or let it go.
import { firstStale, letGo, settle, smaller } from '../stale.js';
import { deadlineOptions } from '../deadlines.js';
import { parseD, fmtDay } from '../dates.js';
import { icon } from './icons.js';
import { esc } from './util.js';

const DATE_CHOICES = 3;
const dateChoices = () => deadlineOptions().filter(o => o.label !== 'Today').slice(0, DATE_CHOICES);

/** The card, or '' when nothing has waited long enough (or `onlyId` is given and it is another task). */
export function staleCard(app, onlyId = null) {
  const t = firstStale(app.data.tasks);
  if (!t || (onlyId && t.id !== onlyId)) return '';
  const id = esc(t.id);
  return `<section class="stale" aria-label="Still open">
    <p><b>"${esc(t.title)}"</b> has been waiting since ${esc(fmtDay(parseD(t.due)))}. No problem. What would help?</p>
    <div class="chips">${dateChoices().map(o => `<button class="chip" data-act="stale:date" data-id="${id}" data-d="${o.date}">${icon('calendar', 15)}${esc(o.label)}</button>`).join('')}</div>
    <div class="chips"><button class="chip" data-act="stale:smaller" data-id="${id}">${icon('scissors', 15)}Make it smaller</button>
      <button class="chip" data-act="stale:go" data-id="${id}">${icon('wave', 15)}Let it go</button></div>
    <button class="link" data-act="stale:keep" data-id="${id}">Keep it as it is</button>
  </section>`;
}

export const actions = {
  'stale:date': (el, app, ctx) => ctx.commit(settle(app.data, el.dataset.id, el.dataset.d)),
  'stale:keep': (el, app, ctx) => ctx.commit(settle(app.data, el.dataset.id)),
  'stale:smaller': (el, app, ctx) => { ctx.say('Added a two-minute first step.'); ctx.commit(smaller(app.data, el.dataset.id)); },
  'stale:go': (el, app, ctx) => {
    const t = app.data.tasks.find(x => x.id === el.dataset.id);
    if (t) ctx.undoable(letGo(app.data, t.id), `Let go of "${t.title}". It's under Completed if you want it back.`);
  },
};
