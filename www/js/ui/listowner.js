// In a list: "Belongs to" — the task it is attached to and the habits that follow it, which is what gives the list its
// colour (see listlook.js), with ways to connect it when it belongs to nothing yet.
import { belongsTo } from '../listlook.js';
import { attachList, isNote } from '../checklists.js';
import { cleanHabits, habitDay } from '../habits.js';
import { newTask } from '../tasks.js';
import { pathLabel } from '../folders.js';
import { parseD, fmtDay } from '../dates.js';
import { icon } from './icons.js';
import { esc, kindClass } from './util.js';

const DAY3 = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MON_FIRST = [1, 2, 3, 4, 5, 6, 0];
const NEW_TASK = '__new', MAX_CHOICES = 60;
const todayTag = on => (on ? '<span class="ltag">Today</span>' : '');

function taskLine(app, t, today) {
  const due = t.due ? ` · due ${fmtDay(parseD(t.due))}` : '';
  return `<button class="bline ${kindClass(t, app.data.lists)}" data-act="edit:open" data-id="${t.id}"><i class="ldot" aria-hidden="true"></i>
    <span>For <b>${esc(t.title)}</b><span class="mut"> · ${esc(pathLabel(t.list))}${due}</span></span>${todayTag(today)}</button>`;
}

function habitLine(x, today) {
  const days = MON_FIRST.filter(k => x.days.includes(k)).map(k => DAY3[k]).join(', ') || 'no days yet';
  return `<button class="bline lo-habit" data-act="clist:habit" data-h="${x.h.id}"><span class="lleaf">${icon('leaf', 14)}</span>
    <span><b>${esc(x.h.name)}</b><span class="mut"> follows it on ${days}</span></span>${todayTag(today)}</button>`;
}

function picker(app, l, kind) {
  if (kind === 'task') {
    const open = app.data.tasks.filter(t => !t.done).sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999')).slice(0, MAX_CHOICES);
    const opts = open.map(t => `<option value="${t.id}">${esc(t.title)}${t.checklist && t.checklist !== l.id ? ' (swaps its list)' : ''}</option>`).join('');
    return `<select id="cl-own" data-change="clist:attachto" data-l="${l.id}" aria-label="Attach to a task"><option value="">Choose a task…</option><option value="${NEW_TASK}">+ New task for this ${isNote(l) ? 'note' : 'list'}</option>${opts}</select>`;
  }
  const habits = cleanHabits(app.data.habits);
  if (!habits.length) return '<p class="small mut">No habits yet. Add one on the Habits tab first.</p>';
  return `<select id="cl-own" data-change="clist:habit" aria-label="Use in a habit"><option value="">Choose a habit…</option>${habits.map(h => `<option value="${h.id}">${esc(h.name)}</option>`).join('')}</select>`;
}

/** The "Belongs to" block under a list's name. */
export function belongsLine(app, l) {
  const b = belongsTo(app.data, l), pick = app.ui.ownPick && app.ui.ownPick.l === l.id ? app.ui.ownPick.k : null;
  const date = habitDay(new Date()), weekday = parseD(date).getDay(); // the app's day, which turns at 3:00
  const lines = [b.task ? taskLine(app, b.task, !!b.task.due && b.task.due <= date) : '',
    ...b.habits.map(x => habitLine(x, x.days.includes(weekday)))].join('');
  const canHabit = !isNote(l) && !b.habits.length;
  const buttons = [!b.task && `<button class="btn sm" data-act="clist:own" data-l="${l.id}" data-k="task">${icon('tasks', 16)}Attach to a task</button>`,
    canHabit && `<button class="btn sm" data-act="clist:own" data-l="${l.id}" data-k="habit">${icon('leaf', 16)}Use in a habit</button>`].filter(Boolean).join('');
  return `<div class="belongs pad"><p class="ghead">Belongs to</p>
    ${lines || '<p class="small mut">Nothing yet, so it stays grey. Attach it to a task to take on its work or personal colour, or let a habit follow it.</p>'}
    ${pick ? `<div class="ownpick">${picker(app, l, pick)}</div>` : buttons ? `<div class="row bbtns">${buttons}</div>` : ''}</div>`;
}

/** Open a habit's editor with "Follows a list" showing. */
function openHabit(app, ctx, id) {
  const h = cleanHabits(app.data.habits).find(x => x.id === id);
  if (!h) return;
  app.ui.ownPick = null;
  ctx.go('habits');
  app.ui.hedit = { ...h, planOpen: true }; // after go(), which closes any open editor
  ctx.render();
}

export const actions = {
  'clist:own': (el, app, ctx) => {
    app.ui.ownPick = { l: el.dataset.l, k: el.dataset.k };
    ctx.render();
    const box = document.getElementById('cl-own'); // a dropdown: focus it, no text cursor to place
    if (box) box.focus();
  },
  'clist:attachto': (el, app, ctx) => {
    const id = el.value, l = el.dataset.l;
    app.ui.ownPick = null;
    if (!id) return ctx.render();
    if (id === NEW_TASK) {
      const list = (app.data.checklists || []).find(x => x.id === l);
      app.ui.draft = newTask({ title: list ? list.name : '', list: 'Personal', kind: 'life', checklist: l });
      return ctx.go('edit', { keepDraft: true });
    }
    const t = app.data.tasks.find(x => x.id === id);
    ctx.say(`Attached to "${t ? t.title : 'the task'}". It shows on Now when that task comes up.`);
    ctx.commit(attachList(app.data, id, l));
  },
  'clist:habit': (el, app, ctx) => openHabit(app, ctx, el.dataset.h || el.value),
};
