// "Switch": jump to another task for a moment (someone messaged about it), tick it off, stay on it step by step, then the plan resumes.
import { schedule } from '../schedule.js';
import { switchGroups, switchTo, backToPlan } from '../focus.js';
import { parseD, fmtDay } from '../dates.js';
import { icon } from './icons.js';
import { esc, folderClass } from './util.js';
import { closeSheet } from './motion.js';

const LATER_MAX = 30;
const GROUPS = [['today', 'Today'], ['week', 'This week'], ['later', 'Later']];

const matches = (x, q) => !q || `${x.title} ${x.step}`.toLowerCase().includes(q);

function row(x, lists) {
  return `<li><button class="swrow ${folderClass(x, lists)}" data-act="switch:pick" data-id="${x.id}">
    <span class="dot" aria-hidden="true"></span>
    <span class="tx"><b>${esc(x.title)}</b><span class="small mut">${esc(x.step)}${x.due ? ` · due ${esc(fmtDay(parseD(x.due)))}` : ''}</span></span>
    ${icon('right', 16)}</button></li>`;
}

/** The sheet. `currentId` is the task on Now, left out of the list. */
export function switchSheet(app, currentId) {
  const s = app.ui.sheet, q = (s.q || '').trim().toLowerCase();
  const groups = switchGroups(app.data, schedule(app.data), currentId);
  const body = GROUPS.map(([k, name]) => {
    const items = groups[k].filter(x => matches(x, q)).slice(0, k === 'later' ? LATER_MAX : undefined);
    return items.length ? `<p class="ghead">${name}</p><ul class="list swlist">${items.map(x => row(x, app.data.lists)).join('')}</ul>` : '';
  }).join('');
  return `<div class="scrim sheet-scrim" data-act="sheet:close"></div>
  <section class="sheet swsheet" role="dialog" aria-label="Switch to another task"><div class="grab" aria-hidden="true"></div>
    <p class="sheettitle">Switch to</p>
    ${currentId ? `<button class="btn wide wbtn" data-act="wait:open" data-id="${esc(currentId)}">${icon('hourglass', 18)}Waiting on someone for this one</button>` : ''}
    <input id="sw-q" data-input="switch:q" value="${esc(s.q || '')}" placeholder="Search tasks" aria-label="Search tasks" autocomplete="off">
    <div class="swbody">${body || `<p class="pad mut">${q ? 'No open task matches.' : 'Nothing else is open.'}</p>`}</div>
    <p class="small mut swhint">It stays on Now, step by step, until it is finished or you tap Back to my plan.</p>
  </section>`;
}

export const actions = {
  'switch:open': (el, app, ctx) => { app.ui.sheet = { kind: 'switch', q: '' }; app.msg = null; ctx.render(); },
  'switch:q': (el, app, ctx) => { app.ui.sheet = { ...app.ui.sheet, q: el.value }; ctx.render({ keepFocus: 'sw-q' }); },
  'switch:pick': async (el, app, ctx) => {
    await closeSheet();
    app.ui.sheet = null; app.ui.look = 0;
    ctx.commit(switchTo(app.data, el.dataset.id));
    if (app.view !== 'now') ctx.go('now');
  },
  'switch:back': (el, app, ctx) => { app.ui.look = 0; ctx.commit(backToPlan(app.data)); },
};
