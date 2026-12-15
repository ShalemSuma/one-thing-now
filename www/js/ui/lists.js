// Lists tab: checklists (shopping, packing) to tick off in one go, and notes to keep information. Either can be attached to a task.
import { addList, setBody, isNote, addItems, toggleItem, removeItem, editItem, clearTicked, untickAll, renameList, deleteList, listOf, tally, tasksWith, setTemplate, useTemplate, itemToTask, addedLabel } from '../checklists.js';
import { newTask } from '../tasks.js';
import { icon } from './icons.js';
import { esc, val, status, topbar, MENU } from './util.js';
import { closeSheet } from './motion.js';
import { grouped, metaRow, lookAttrs, actions as sectionActions } from './listsections.js';
import { belongsLine, actions as ownerActions } from './listowner.js';

const BODY_SAVE_MS = 400;
let bodyTimer = null;
const firstLine = l => (l.body || '').split('\n').map(x => x.trim()).find(Boolean) || 'Empty note';
const countText = l => { const { done, total } = tally(l); return !total ? 'Empty' : done ? `${done} of ${total} ticked` : `${total} ${total === 1 ? 'item' : 'items'}`; };

/** An item's words: tap to edit them on the Lists tab; plain text on Now. */
function itemText(listId, i, editable, editing) {
  if (!editable) return `<span class="itext">${esc(i.text)}</span>`;
  if (editing === i.id) return `<form class="iedit" data-submit="clist:itemsave" data-l="${listId}" data-i="${i.id}"><input id="cl-iedit" value="${esc(i.text)}" maxlength="120" aria-label="Edit item" autocomplete="off" enterkeyhint="done" data-change="clist:itemsave" data-l="${listId}" data-i="${i.id}"></form>`;
  return `<button class="itext" data-act="clist:itemedit" data-l="${listId}" data-i="${i.id}" aria-label="Edit ${esc(i.text)}">${esc(i.text)}</button>`;
}

/** The words, with the day the item was added under them (on the Lists tab only; Now stays plain). */
function itemWords(listId, i, editable, editing) {
  const words = itemText(listId, i, editable, editing), when = editable && editing !== i.id ? addedLabel(i.added) : '';
  const said = /^(Today|Yesterday)$/.test(when) ? when.toLowerCase() : when; // "Added today", "Added Thu 10 Dec"
  return when ? `<span class="icol">${words}<span class="iadded">Added ${esc(said)}</span></span>` : words;
}

/** One item with a tick box. Used here and on Now. */
export const itemRow = (listId, i, { remove = true, toTask = remove, editing = null } = {}) => `<li class="irow${i.done ? ' done' : ''}">
  <button class="cb${i.done ? ' on' : ''}" data-act="clist:tick" data-l="${listId}" data-i="${i.id}" aria-label="${i.done ? 'Untick' : 'Tick'} ${esc(i.text)}"></button>
  ${itemWords(listId, i, remove, editing)}
  ${i.url ? `<a class="ilink" href="${esc(i.url)}" target="_blank" rel="noopener noreferrer" aria-label="Open the link for ${esc(i.text)}">Open</a>` : ''}
  ${toTask && !i.done ? `<button data-act="clist:totask" data-l="${listId}" data-i="${i.id}" aria-label="Make a task of ${esc(i.text)}" class="itask">To task</button>` : ''}
  ${remove ? `<button class="ib sm" data-act="clist:rm" data-l="${listId}" data-i="${i.id}" aria-label="Remove ${esc(i.text)}">${icon('close', 16)}</button>` : ''}</li>`;

/** The items of a task's list, on Now: what is still to get, ticked ones folded into a count. */
export function nowItems(data, t) {
  const l = t.checklist && listOf(data, t.checklist);
  if (isNote(l)) return l.body.trim() ? `<div class="nowlist"><p class="small mut">${icon('note', 14)}${esc(l.name)}</p>
    <p class="notebody">${esc(l.body)}</p><button class="link sm" data-act="now:list" data-l="${l.id}">Open the note here</button></div>` : '';
  if (!l || !l.items.length) return '';
  const open = l.items.filter(i => !i.done), { done, total } = tally(l);
  return `<div class="nowlist"><p class="small mut">${icon('list', 14)}${esc(l.name)} · ${done} of ${total}</p>
    ${open.length ? `<ul class="ilist">${open.map(i => itemRow(l.id, i, { remove: false })).join('')}</ul>` : '<p class="small">Everything is ticked.</p>'}
    <button class="link sm" data-act="now:list" data-l="${l.id}">${icon('list', 15)}Open the list here</button></div>`;
}

function overview(app) {
  const all = app.data.checklists || [];
  const lists = all.filter(l => !l.template), templates = all.filter(l => l.template);
  const card = l => {
    const used = tasksWith(app.data, l.id);
    const k = lookAttrs(app, l);
    return `<li class="lrow ${k.cls}" style="${k.style}"><button class="lcard" data-act="clist:open" data-l="${l.id}"><b>${k.habit ? `<span class="lleaf" aria-label="A habit follows this list">${icon('leaf', 14)}</span>` : '<i class="ldot" aria-hidden="true"></i>'}${isNote(l) ? icon('note', 15) : ''}${esc(l.name)}${k.today ? '<span class="ltag">Today</span>' : ''}</b>
      <span class="mut small">${isNote(l) ? esc(firstLine(l)) : countText(l)}${used.length ? ` · for ${esc(used.map(t => t.title).join(', '))}` : ''}</span></button></li>`;
  };
  const tcard = l => `<li class="tplrow lo-none"><button class="lcard" data-act="clist:open" data-l="${l.id}"><b><i class="ldot" aria-hidden="true"></i>${esc(l.name)}</b><span class="mut small">${isNote(l) ? 'Note' : countText(l)}</span></button>
    <button class="btn sm" data-act="clist:use" data-l="${l.id}">${icon('plus', 16)}Start</button></li>`;
  return `${topbar('Lists', { left: MENU })}
    ${status(app.msg)}
    ${lists.length ? grouped(app, lists, card)
      : `<div class="empty">${icon('list', 56)}<b>No lists yet</b>Checklists for shopping or packing, or notes to keep information in one place. Tap + to make one. Attach a list to a task and it shows on Now when that task comes up.</div>`}
    ${templates.length ? `<p class="ghead">Templates</p><ul class="list lcards">${templates.map(tcard).join('')}</ul>` : ''}`;
}

function noteDetail(app, l) {
  return `<textarea id="cl-body" class="notearea" data-input="clist:body" data-l="${l.id}" placeholder="Write anything you want to keep: addresses, codes, ideas, notes from a call…" aria-label="Note">${esc(l.body)}</textarea>
    <p class="pad small mut">Saved as you type.</p>`;
}

/** The items (or the note) with the add bar: used on the Lists tab and, for a task's list, on Now. */
export function listBody(app, l, { onNow = false } = {}) {
  if (isNote(l)) return noteDetail(app, l);
  const open = l.items.filter(i => !i.done), ticked = l.items.filter(i => i.done);
  const opts = onNow ? { remove: false, toTask: false } : { editing: app.ui.itemEdit };
  return `<form class="addrow pad" data-submit="clist:add" data-l="${l.id}"><input id="cl-item" placeholder="Add items (commas add several)" aria-label="Add items" autocomplete="off"><button class="btn" type="submit">${icon('plus', 18)}Add</button></form>
    ${onNow ? '' : status(app.msg)}
    ${open.length ? `<ul class="ilist">${open.map(i => itemRow(l.id, i, opts)).join('')}</ul>` : l.items.length ? '<p class="pad mut">Everything is ticked.</p>' : '<p class="pad mut">Nothing on this list yet.</p>'}
    ${ticked.length ? `<p class="ghead">Ticked · ${ticked.length}</p><ul class="ilist">${ticked.map(i => itemRow(l.id, i, opts)).join('')}</ul>
      <div class="row pad"><button class="btn" data-act="clist:untick" data-l="${l.id}">Untick all</button><button class="btn" data-act="clist:clear" data-l="${l.id}">Remove ticked</button></div>` : ''}`;
}

function detail(app, l) {
  const del = `<button class="ib" data-act="clist:del" data-l="${l.id}" aria-label="Delete list">${icon('trash')}</button>`;
  const tpl = l.template
    ? `<div class="tplbar pad"><span class="pill">${icon('repeat', 13)}Template</span><button class="btn pri" data-act="clist:use" data-l="${l.id}">${icon('plus', 18)}Start a fresh copy</button></div>`
    : '';
  return `${topbar('', { left: { act: 'clist:close', icon: 'back', label: 'All lists' }, right: del })}
    <div class="${lookAttrs(app, l).cls} ltitle">${lookAttrs(app, l).habit ? `<span class="lleaf">${icon('leaf', 16)}</span>` : '<i class="ldot" aria-hidden="true"></i>'}<input class="titlein" id="cl-name" value="${esc(l.name)}" maxlength="60" aria-label="List name" data-change="clist:rename" data-l="${l.id}"></div>
    ${metaRow(app, l)}
    ${l.template ? '' : belongsLine(app, l)}
    ${tpl}
    ${isNote(l) ? status(app.msg) : ''}${listBody(app, l)}
    <div class="pad tplfoot"><button class="link sm" data-act="clist:template" data-l="${l.id}" data-on="${l.template ? '' : '1'}">${icon('repeat', 15)}${l.template ? 'Stop using as a template' : 'Save as a template to reuse'}</button>
      <p class="small mut">${l.template ? 'Changes here go into every fresh copy you start from now on.' : 'Keeps this list as a starting point: Start makes a fresh, unticked copy each time.'}</p></div>`;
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
  ...sectionActions,
  ...ownerActions,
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
  'clist:open': (el, app, ctx) => { app.ui.listOpen = el.dataset.l; app.ui.ownPick = null; if (app.view === 'lists') app.msg = null; if (app.view === 'lists') { ctx.render(); window.scrollTo(0, 0); } else ctx.go('lists'); },
  'clist:close': (el, app, ctx) => { flushBody(app, ctx); app.ui.listOpen = null; app.ui.itemEdit = null; app.ui.ownPick = null; app.msg = null; ctx.render(); window.scrollTo(0, 0); },
  'clist:add': (el, app, ctx) => {
    const text = val('cl-item');
    if (!text.trim()) return;
    ctx.commit(addItems(app.data, el.dataset.l, text)); ctx.render({ keepFocus: 'cl-item' });
  },
  'clist:itemedit': (el, app, ctx) => { app.ui.itemEdit = el.dataset.i; ctx.render({ keepFocus: 'cl-iedit' }); },
  'clist:itemsave': (el, app, ctx) => {
    const box = document.getElementById('cl-iedit');
    if (!box || app.ui.itemEdit !== el.dataset.i) return; // Enter and leaving the box both save; once is enough
    app.ui.itemEdit = null;
    ctx.commit(editItem(app.data, el.dataset.l, el.dataset.i, box.value));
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
  'clist:template': (el, app, ctx) => {
    const on = !!el.dataset.on;
    ctx.say(on ? 'Saved as a template. Start a fresh copy whenever you need it.' : 'No longer a template.');
    ctx.commit(setTemplate(app.data, el.dataset.l, on));
  },
  'clist:use': (el, app, ctx) => {
    const { data, id } = useTemplate(app.data, el.dataset.l);
    if (!id) return ctx.say('There are too many lists to start another one.', true);
    app.ui.listOpen = id;
    ctx.say('A fresh copy. The template stays as it was.');
    ctx.commit(data);
    if (app.view !== 'lists') ctx.go('lists', { keepMsg: true }); else window.scrollTo(0, 0);
  },
  'clist:totask': (el, app, ctx) => {
    const { data, taskId } = itemToTask(app.data, el.dataset.l, el.dataset.i);
    if (!taskId) return;
    const t = data.tasks.find(x => x.id === taskId);
    ctx.undoable(data, `"${t.title}" is now a task in ${t.list === 'Inbox' ? 'the Inbox' : t.list.split('/').pop()}.`);
  },
  'clist:task': (el, app, ctx) => {
    const l = listOf(app.data, el.dataset.l); if (!l) return;
    app.ui.draft = newTask({ title: l.name, list: 'Inbox', checklist: l.id });
    ctx.go('edit', { keepDraft: true });
  },
};
