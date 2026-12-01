// TickTick-style lists: smart lists, your lists, tags, search.
import { filterTasks, groupLabel, completeTask, reopenTask } from '../tasks.js';
import { parseD, fmtDay, fmtTime } from '../dates.js';
import { REPEATS } from '../recur.js';
import { esc, val, status } from './util.js';

const SMART = { today: 'Today', tomorrow: 'Tomorrow', week: 'Next 7 days', inbox: 'Inbox', all: 'All' };
const GROUP_ORDER = ['Overdue', 'Today', 'Tomorrow', 'Next 7 days', 'Later', 'No deadline'];

const chip = (kind, value, label, f) => `<button class="chip" aria-pressed="${f.kind === kind && f.value === value}" data-act="tasks:filter" data-k="${kind}" data-val="${esc(value)}">${esc(label)}</button>`;

function row(t) {
  const meta = [t.due ? fmtDay(parseD(t.due)) + (t.time ? ' ' + fmtTime(t.time) : '') : '', t.list !== 'Inbox' ? t.list : '', ...t.tags.map(x => '#' + x), t.repeat !== 'none' ? REPEATS[t.repeat] : '', t.steps.length ? `${t.steps.filter(s => s.done).length}/${t.steps.length} steps` : ''].filter(Boolean);
  return `<li class="trow s${t.stakes}"><button class="tick" aria-label="Complete ${esc(t.title)}" data-act="tasks:complete" data-id="${t.id}"></button>
    <button class="tbody" data-act="edit:open" data-id="${t.id}"><span class="ttitle">${esc(t.title)}${t.anxious ? ' <span class="tag">go small</span>' : ''}</span><span class="mut small">${esc(meta.join(' · '))}</span></button></li>`;
}

export function view(app) {
  const f = app.ui.filter || { kind: 'smart', value: 'today' };
  const tags = [...new Set(app.data.tasks.filter(t => !t.done).flatMap(t => t.tags))].sort();
  const list = filterTasks(app.data.tasks, f, app.ui.query || '');
  const groups = GROUP_ORDER.map(g => [g, list.filter(t => groupLabel(t) === g)]).filter(([, ts]) => ts.length);
  const done = app.data.tasks.filter(t => t.done).sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0)).slice(0, 30);
  return `<div class="head"><h1>Tasks</h1><button class="link" data-act="go" data-v="settings">Settings</button></div>
    <input id="q" type="search" placeholder="Search" value="${esc(app.ui.query || '')}" data-input="tasks:search" aria-label="Search tasks">
    <div class="chips scroller">${Object.entries(SMART).map(([k, v]) => chip('smart', k, v, f)).join('')}${app.data.lists.filter(l => l !== 'Inbox').map(l => chip('list', l, l, f)).join('')}${tags.map(x => chip('tag', x, '#' + x, f)).join('')}</div>
    ${groups.map(([g, ts]) => `<h3 class="${g === 'Overdue' ? 'err' : ''}">${g}</h3><ul class="plain">${ts.map(row).join('')}</ul>`).join('') || '<p class="mut">Nothing here.</p>'}
    ${status(app.msg)}
    ${done.length ? `<details><summary>Completed (${done.length})</summary><ul class="plain">${done.map(t => `<li class="trow"><button class="tick on" aria-label="Reopen" data-act="tasks:reopen" data-id="${t.id}"></button><span class="mut">${esc(t.title)}</span></li>`).join('')}</ul></details>` : ''}`;
}

export const actions = {
  'tasks:filter': (el, app, ctx) => { app.ui.filter = { kind: el.dataset.k, value: el.dataset.val }; ctx.render(); },
  'tasks:search': (el, app, ctx) => { app.ui.query = val('q'); ctx.render({ keepFocus: 'q' }); },
  'tasks:complete': (el, app, ctx) => { const t = app.data.tasks.find(x => x.id === el.dataset.id); ctx.say(t && t.repeat !== 'none' ? 'Done. Next one scheduled.' : 'Done.'); ctx.commit(completeTask(app.data, el.dataset.id)); },
};
actions['tasks:reopen'] = (el, app, ctx) => ctx.commit(reopenTask(app.data, el.dataset.id));
