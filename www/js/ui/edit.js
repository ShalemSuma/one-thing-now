// Edit or confirm a task: deadline, reminder, repeat, list, tags, steps.
import { upsertTask, deleteTask, withTinyStart, uid } from '../tasks.js';
import { REPEATS } from '../recur.js';
import { REMINDERS } from '../notify.js';
import { esc, val, $, options, status } from './util.js';

const STAKES = { 3: 'High', 2: 'Medium', 1: 'Low' };
const KINDS = { work: 'Work (Sri Lanka business days)', life: 'Personal (every day)' };
const EST = { min: 2, max: 60, def: 15 };

export function view(app) {
  const d = app.ui.draft;
  if (!d) return '<p class="mut">Nothing to edit.</p>';
  const isNew = !app.data.tasks.some(t => t.id === d.id);
  const lists = Object.fromEntries([...app.data.lists, d.list].filter(Boolean).map(l => [l, l]));
  return `<h1>${isNew ? 'Check, then save' : 'Edit task'}</h1>
    <label for="e-title">Task</label><input id="e-title" value="${esc(d.title)}">
    <div class="grid2">
      <div><label for="e-due">Hard deadline</label><input id="e-due" type="date" value="${esc(d.due)}"></div>
      <div><label for="e-time">Time (optional)</label><input id="e-time" type="time" value="${esc(d.time)}"></div>
      <div><label for="e-remind">Reminder</label><select id="e-remind">${options(REMINDERS, d.remind)}</select></div>
      <div><label for="e-repeat">Repeat</label><select id="e-repeat">${options(REPEATS, d.repeat)}</select></div>
      <div><label for="e-list">List</label><select id="e-list">${options(lists, d.list)}</select></div>
      <div><label for="e-newlist">…or new list</label><input id="e-newlist" placeholder="e.g. Uni"></div>
      <div><label for="e-kind">Count days as</label><select id="e-kind">${options(KINDS, d.kind)}</select></div>
      <div><label for="e-stakes">If late, consequences are</label><select id="e-stakes">${options(STAKES, String(d.stakes))}</select></div>
    </div>
    <label for="e-tags">Tags (comma separated)</label><input id="e-tags" value="${esc(d.tags.join(', '))}">
    <label class="check"><input type="checkbox" id="e-anx"${d.anxious ? ' checked' : ''}> This one makes me anxious</label>
    <label>Steps (minutes)</label>
    ${d.steps.map((s, i) => `<div class="steprow"><input aria-label="Step ${i + 1}" id="st-${i}" value="${esc(s.text)}"${s.done ? ' disabled' : ''}><input aria-label="Minutes" type="number" inputmode="numeric" min="${EST.min}" max="${EST.max}" id="se-${i}" value="${s.est}"><button aria-label="Remove step" data-act="edit:rm" data-i="${i}">×</button></div>`).join('')}
    <button class="link" data-act="edit:addstep">+ Add step</button>
    <label for="e-notes">Notes</label><textarea id="e-notes" rows="3">${esc(d.notes)}</textarea>
    <div class="row" style="margin-top:14px"><button class="pri big" data-act="edit:save">Save</button><button data-act="go" data-v="${isNew ? 'add' : 'tasks'}">Cancel</button>
    ${isNew ? '' : (app.ui.confirmDel ? '<button class="danger" data-act="edit:delyes">Really delete</button>' : '<button class="link err" data-act="edit:del">Delete</button>')}</div>
    ${status(app.msg)}`;
}

function read(d) {
  const steps = d.steps.map((s, i) => ({ ...s, text: ($(`st-${i}`) ? $(`st-${i}`).value : s.text).trim(), est: Math.min(EST.max, Math.max(EST.min, Math.round(Number(val(`se-${i}`)) || EST.def))) }));
  return { ...d, title: val('e-title').trim(), due: val('e-due'), time: val('e-time'), remind: val('e-remind'), repeat: val('e-repeat'),
    list: val('e-newlist').trim().slice(0, 60) || val('e-list'), kind: val('e-kind'), stakes: Number(val('e-stakes')),
    tags: val('e-tags').split(',').map(x => x.trim().replace(/^#/, '').toLowerCase()).filter(Boolean), anxious: $('e-anx').checked, notes: val('e-notes'), steps };
}

export const actions = {
  'edit:open': (el, app, ctx) => { const t = app.data.tasks.find(x => x.id === el.dataset.id); if (t) { app.ui.draft = t; ctx.go('edit', { keepDraft: true }); } },
  'edit:addstep': (el, app, ctx) => { const d = read(app.ui.draft); app.ui.draft = { ...d, steps: [...d.steps, { id: uid(), text: '', est: EST.def, done: false, actual: null }] }; ctx.render(); },
  'edit:rm': (el, app, ctx) => { const d = read(app.ui.draft); app.ui.draft = { ...d, steps: d.steps.filter((_, i) => i !== Number(el.dataset.i)) }; ctx.render(); },
  'edit:del': (el, app, ctx) => { app.ui.confirmDel = true; ctx.render(); },
  'edit:delyes': (el, app, ctx) => { const id = app.ui.draft.id; ctx.say('Deleted.'); ctx.commit(deleteTask(app.data, id)); ctx.go('tasks'); },
  'edit:save': (el, app, ctx) => {
    const d = read(app.ui.draft);
    app.ui.draft = d;
    if (!d.title) return ctx.say('Give the task a name.', true);
    if (d.remind !== 'none' && !d.due) return ctx.say('A reminder needs a deadline.', true);
    if (d.repeat !== 'none' && !d.due) return ctx.say('A repeating task needs a first date.', true);
    const t = withTinyStart({ ...d, steps: d.steps.filter(s => s.text) });
    ctx.say(t.due ? 'Saved.' : 'Saved to your list. It shows on Now once it has a deadline.');
    ctx.commit(upsertTask(app.data, t));
    ctx.go('now');
  },
};
