// The Morning screen (opened from the 8:30 notification, or the side menu): first what was left over, each with a
// new date or delete; then today's tasks, or the next ones by deadline when nothing is due today.
import { leftOver, dueToday, nextUp, moveTo, shortDay } from '../morning.js';
import { deleteTask } from '../tasks.js';
import { openSteps, minsOf } from '../plan.js';
import { pathLabel } from '../folders.js';
import { iso, addDays, startOfDay, isIsoDate } from '../dates.js';
import { icon } from './icons.js';
import { esc, topbar, MENU, folderClass } from './util.js';

const left = t => openSteps(t).reduce((a, s) => a + minsOf(s), 0);
const mins = m => (m < 60 ? `${m} min` : `${Math.round(m / 6) / 10} h`.replace('.0 h', ' h'));

function line(app, t, extra = '') {
  return `<button class="mline ${folderClass(t, app.data.lists)}" data-act="edit:open" data-id="${esc(t.id)}"><i class="ldot" aria-hidden="true"></i>
    <span class="mtext"><b>${esc(t.title)}</b><span class="mut small">${esc([extra, pathLabel(t.list), `about ${mins(left(t))}`].filter(Boolean).join(' · '))}</span></span></button>`;
}

function lateRow(app, t, today) {
  const id = esc(t.id), tmrw = iso(addDays(today, 1));
  return `<li class="mlate">${line(app, t, `was due ${shortDay(t.due)}`)}
    <div class="chips"><button class="chip" data-act="morning:move" data-id="${id}" data-d="${iso(today)}">${icon('today', 15)}Today</button>
      <button class="chip" data-act="morning:move" data-id="${id}" data-d="${tmrw}">${icon('sunrise', 15)}Tomorrow</button>
      <label class="chip mpick">${icon('calendar', 15)}Pick<input type="date" min="${iso(today)}" data-change="morning:pick" data-id="${id}" aria-label="New date for ${esc(t.title)}"></label>
      <button class="chip mdel" data-act="morning:delete" data-id="${id}" aria-label="Delete ${esc(t.title)}">${icon('trash', 16)}</button></div></li>`;
}

export function view(app) {
  const now = new Date(), today = startOfDay(now);
  const late = leftOver(app.data, now), due = dueToday(app.data, now);
  const next = due.length ? [] : nextUp(app.data, now);
  const lateBlock = late.length ? `<p class="ghead">Left over from before <span class="n">${late.length}</span></p>
    <p class="small mut pad">Give each one a new date, or delete it. Then you can start fresh.</p>
    ${late.length > 1 ? `<div class="pad"><button class="btn sm" data-act="morning:allToday">${icon('today', 16)}Move all to today</button></div>` : ''}
    <ul class="list mlist">${late.map(t => lateRow(app, t, today)).join('')}</ul>` : '';
  const todayBlock = due.length
    ? `<p class="ghead">Today <span class="n">${due.length}</span></p><ul class="list mlist">${due.map(t => `<li>${line(app, t, t.time || '')}</li>`).join('')}</ul>`
    : `<p class="ghead">Nothing due today</p>${next.length
      ? `<p class="small mut pad">Next by deadline:</p><ul class="list mlist">${next.map(t => `<li>${line(app, t, `due ${shortDay(t.due)}`)}</li>`).join('')}</ul>`
      : '<p class="small mut pad">No deadlines coming up. A good day to pick something you want to do.</p>'}`;
  return `${topbar('Morning', { left: MENU })}
    <p class="rdate">${esc(shortDay(iso(today)))}</p>
    ${lateBlock}${todayBlock}
    <div class="pad mstart"><button class="btn pri wide" data-act="go" data-v="now">${icon('target', 18)}Start with one thing</button></div>`;
}

const name = (app, id) => { const t = app.data.tasks.find(x => x.id === id); return t ? t.title : 'the task'; };

export const actions = {
  'morning:move': (el, app, ctx) => {
    const d = el.dataset.d, today = iso(startOfDay(new Date()));
    ctx.undoable(moveTo(app.data, el.dataset.id, d), `"${name(app, el.dataset.id)}" moved to ${d === today ? 'today' : shortDay(d)}.`);
  },
  'morning:pick': (el, app, ctx) => {
    if (!isIsoDate(el.value)) return;
    ctx.undoable(moveTo(app.data, el.dataset.id, el.value), `"${name(app, el.dataset.id)}" moved to ${shortDay(el.value)}.`);
  },
  'morning:delete': (el, app, ctx) => ctx.undoable(deleteTask(app.data, el.dataset.id), `Deleted "${name(app, el.dataset.id)}".`),
  'morning:allToday': (el, app, ctx) => {
    const today = iso(startOfDay(new Date())), late = leftOver(app.data);
    ctx.undoable(late.reduce((d, t) => moveTo(d, t.id, today), app.data), `${late.length} tasks moved to today.`);
  },
};
