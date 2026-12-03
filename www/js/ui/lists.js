// Lists tab: checklists (shopping, packing) to tick off in one go, and notes to keep information. Either can be attached to a task.
import { addList, setBody, isNote, addItems, toggleItem, removeItem, clearTicked, untickAll, renameList, deleteList, listOf, tally, tasksWith } from '../checklists.js';
import { newTask } from '../tasks.js';
import { icon } from './icons.js';
import { esc, val, status, topbar, MENU } from './util.js';
import { closeSheet } from './motion.js';

const BODY_SAVE_MS = 400;
let bodyTimer = null;
const firstLine = l => (l.body || '').split('\n').map(x => x.trim()).find(Boolean) || 'Empty note';
const countText = l => { const { done, total } = tally(l); return !total ? 'Empty' : done ? `${done} of ${total} ticked` : `${total} ${total === 1 ? 'item' : 'items'}`; };

/** One item with a tick box. Used here and on Now. */
export const itemRow = (listId, i, { remove = true } = {}) => `<li class="irow${i.done ? ' done' : ''}">
  <button class="cb${i.done ? ' on' : ''}" data-act="clist:tick" data-l="${listId}" data-i="${i.id}" aria-label="${i.done ? 'Untick' : 'Tick'} ${esc(i.text)}"></button>
  <span class="itext">${esc(i.text)}</span>
  ${remove ? `<button class="ib sm" data-act="clist:rm" data-l="${listId}" data-i="${i.id}" aria-label="Remove ${esc(i.text)}">${icon('close', 16)}</button>` : ''}</li>`;

/** The items of a task's list, on Now: what is still to get, ticked ones folded into a count. */
export function nowItems(data, t) {
  const l = t.checklist && listOf(data, t.checklist);
  if (isNote(l)) return l.body.trim() ? `<div class="nowlist"><p class="small mut">${icon('note', 14)}${esc(l.name)}</p>
    <p class="notebody">${esc(l.body)}</p><button class="link sm" data-act="clist:open" data-l="${l.id}">Open note</button></div>` : '';
  if (!l || !l.items.length) return '';
  const open = l.items.filter(i => !i.done), { done, total } = tally(l);
  return `<div class="nowlist"><p class="small mut">${icon('list', 14)}${esc(l.name)} · ${done} of ${total}</p>
    ${open.length ? `<ul class="ilist">${open.map(i => itemRow(l.id, i, { remove: false })).join('')}</ul>` : '<p class="small">Everything is ticked.</p>'}
    <button class="link sm" data-act="clist:open" data-l="${l.id}">Open list</button></div>`;
}

function overview(app) {
  const lists = app.data.checklists || [];
  const card = l => {
    const used = tasksWith(app.data, l.id);
    return `<li><button class="lcard" data-act="clist:open" data-l="${l.id}"><b>${isNote(l) ? icon('note', 15) : ''}${esc(l.name)}</b>
      <span class="mut small">${isNote(l) ? esc(firstLine(l)) : countText(l)}${used.length ? ` · for ${esc(used.map(t => t.title).join(', '))}` : ''}</span></button></li>`;
  };
  return `${topbar('Lists', { left: MENU })}
    ${status(app.msg)}
    ${lists.length ? `<ul class="list lcards">${lists.map(card).join('')}</ul>`
      : `<div class="empty">${icon('list', 56)}<b>No lists yet</b>Checklists for shopping or packing, or notes to keep information in one place. Tap + to make one. Attach a list to a task and it shows on Now when that task comes up.</div>`}`;
}

function noteDetail(app, l) {
  return `<textarea id="cl-body" class="notearea" data-input="clist:body" data-l="${l.id}" placeholder="Write anything you want to keep: addresses, codes, ideas, notes from a call…" aria-label="Note">${esc(l.body)}</textarea>
    <p class="pad small mut">Saved as you type.</p>`;
}

function detail(app, l) {
  const open = l.items.filter(i => !i.done), ticked = l.items.filter(i => i.done);
  const used = tasksWith(app.data, l.id);
  const del = `<button class="ib" data-act="clist:del" data-l="${l.id}" aria-label="Delete list">${icon('trash')}</button>`;
  return `${topbar('', { left: { act: 'clist:close', icon: 'back', label: 'All lists' }, right: del })}
    <input class="titlein" id="cl-name" value="${esc(l.name)}" maxlength="60" aria-label="List name" data-change="clist:rename" data-l="${l.id}">
    ${isNote(l) ? `${status(app.msg)}${noteDetail(app, l)}` : `<form class="addrow pad" data-submit="clist:add" data-l="${l.id}"><input id="cl-item" placeholder="Add items (commas add several)" aria-label="Add items" autocomplete="off"><button class="btn" type="submit">${icon('plus', 18)}Add</button></form>
    ${status(app.msg)}
    ${open.length ? `<ul class="ilist">${open.map(i => itemRow(l.id, i)).join('')}</ul>` : l.items.length ? '<p class="pad mut">Everything is ticked.</p>' : '<p class="pad mut">Nothing on this list yet.</p>'}
    ${ticked.length ? `<p class="ghead">Ticked · ${ticked.length}</p><ul class="ilist">${ticked.map(i => itemRow(l.id, i)).join('')}</ul>
      <div class="row pad"><button class="btn" data-act="clist:untick" data-l="${l.id}">Untick all</button><button class="btn" data-act="clist:clear" data-l="${l.id}">Remove ticked</button></div>` : ''}`}
    <p class="ghead">Task</p>
    ${used.length ? `<ul class="list">${used.map(t => `<li><button class="lcard" data-act="edit:open" data-id="${t.id}"><b>${esc(t.title)}</b><span class="mut small">Shows ${isNote(l) ? 'this note' : 'these items'} on Now</span></button></li>`).join('')}</ul>`
      : `<p class="pad small mut">Not attached to a task. It can stay that way, or:</p><div class="pad"><button class="btn" data-act="clist:task" data-l="${l.id}">${icon('plus', 18)}Make a task for this ${isNote(l) ? 'note' : 'list'}</button></div>`}`;
}

/** The bottom sheet the + button opens on the Lists tab: just a name. */
export function newListSheet(app) {
  const s = app.ui.sheet, note = s.ltype === 'note';
  const seg = `<div class="seg" role="group" aria-label="Kind of list">
    <button type="button" class="chip" aria-pressed="${!note}" data-act="clist:type" data-t="check">${icon('list', 15)}Checklist</button>
    <button type="button" class="chip" aria-pressed="${note}" data-act="clist:type" data-t="note">${icon('note', 15)}Note</button></div>`;
  return `<div class="scrim sheet-scrim" data-act="sheet:close"></div>
  <section class="sheet" role="dialog" aria-label="New list"><div class="grab" aria-hidden="true"></div>
    <form data-submit="clist:new"><input id="qa" class="sheetname" value="${esc(s.text || '')}" placeholder="${note ? 'New note, e.g. Wifi and door codes' : 'New list, e.g. Groceries'}" maxlength="60" aria-label="Name" autocomplete="off">
    ${seg}
    <div class="tools"><span class="small mut">${note ? 'Plain text, nothing to tick' : 'Add the items next'}</span><button class="go" type="submit" aria-label="Make the list">${icon('send')}</button></div></form>
    ${status(app.msg)}
  </section>`;
}

export function view(app) {
  const l = app.ui.listOpen && listOf(app.data, app.ui.listOpen);
  return l ? detail(app, l) : overview(app);
}

/** Save a note being typed right away (leaving the note, or the app going to the background). */
export function flushBody(app, ctx) {
  const box = document.getElementById('cl-body');
  if (!box) return;
  clearTimeout(bodyTimer);
  ctx.saveQuiet(setBody(app.data, box.dataset.l, box.value));
}

export const actions = {
  'clist:type': (el, app, ctx) => {
    const box = document.getElementById('qa');
    app.ui.sheet = { ...app.ui.sheet, ltype: el.dataset.t === 'note' ? 'note' : 'check', text: box ? box.value : '' };
    ctx.render({ keepFocus: 'qa' });
  },
  'clist:body': (el, app, ctx) => {
    const id = el.dataset.l, text = el.value;
    clearTimeout(bodyTimer);
    bodyTimer = setTimeout(() => ctx.saveQuiet(setBody(app.data, id, text)), BODY_SAVE_MS);
  },
  'clist:sheet': (el, app, ctx) => { app.ui.sheet = { kind: 'list', text: '', ltype: 'check' }; app.msg = null; ctx.render(); setTimeout(() => { const i = document.getElementById('qa'); if (i) i.focus(); }, 50); },
  'clist:new': async (el, app, ctx) => {
    const type = app.ui.sheet && app.ui.sheet.ltype === 'note' ? 'note' : 'check';
    const { data, id } = addList(app.data, val('qa'), type);
    if (!id) return ctx.say('Give it a name.', true);
    await closeSheet();
    app.ui.sheet = null; app.ui.listOpen = id;
    ctx.commit(data); ctx.render({ keepFocus: type === 'note' ? 'cl-body' : 'cl-item' });
  },
  'clist:open': (el, app, ctx) => { app.ui.listOpen = el.dataset.l; if (app.view === 'lists') { ctx.render(); window.scrollTo(0, 0); } else ctx.go('lists'); },
  'clist:close': (el, app, ctx) => { flushBody(app, ctx); app.ui.listOpen = null; ctx.render(); window.scrollTo(0, 0); },
  'clist:add': (el, app, ctx) => {
    const text = val('cl-item');
    if (!text.trim()) return;
    ctx.commit(addItems(app.data, el.dataset.l, text)); ctx.render({ keepFocus: 'cl-item' });
  },
  'clist:tick': (el, app, ctx) => ctx.commit(toggleItem(app.data, el.dataset.l, el.dataset.i)),
  'clist:rm': (el, app, ctx) => ctx.commit(removeItem(app.data, el.dataset.l, el.dataset.i)),
  'clist:untick': (el, app, ctx) => ctx.commit(untickAll(app.data, el.dataset.l)),
  'clist:clear': (el, app, ctx) => ctx.undoable(clearTicked(app.data, el.dataset.l), 'Removed the ticked items.'),
  'clist:rename': (el, app, ctx) => ctx.commit(renameList(app.data, el.dataset.l, el.value)),
  'clist:del': (el, app, ctx) => {
    const l = listOf(app.data, el.dataset.l); if (!l) return;
    app.ui.listOpen = null;
    ctx.undoable(deleteList(app.data, l.id), `Deleted "${l.name}".`);
  },
  'clist:task': (el, app, ctx) => {
    const l = listOf(app.data, el.dataset.l); if (!l) return;
    app.ui.draft = newTask({ title: l.name, list: 'Personal', kind: 'life', checklist: l.id });
    ctx.go('edit', { keepDraft: true });
  },
};
