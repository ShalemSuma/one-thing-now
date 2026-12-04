// Folder sheet: make a folder (at the top or inside another), rename it, or delete it.
import { addFolder, renameFolder, deleteFolder, pathLabel, leaf, parentOf, parts, MAX_DEPTH } from '../folders.js';
import { icon } from './icons.js';
import { esc, val, status } from './util.js';
import { closeSheet } from './motion.js';

const wrap = (label, body) => `<div class="scrim sheet-scrim" data-act="sheet:close"></div>
  <section class="sheet" role="dialog" aria-label="${esc(label)}"><div class="grab" aria-hidden="true"></div>${body}</section>`;

function nameForm(act, placeholder, value, hint) {
  return `<form data-submit="${act}"><input id="fd-name" class="sheetname" value="${esc(value)}" placeholder="${esc(placeholder)}" maxlength="40" aria-label="Folder name" autocomplete="off">
    <div class="tools"><span class="small mut">${hint}</span><button class="go" type="submit" aria-label="Save">${icon('send')}</button></div></form>`;
}

/** The sheet for app.ui.sheet = { kind: 'folder', mode: 'new'|'menu'|'rename'|'delete', path }. */
export function folderSheet(app) {
  const s = app.ui.sheet, path = s.path || '', msg = status(app.msg);
  if (s.mode === 'new') {
    return wrap('New folder', `<p class="sheettitle">${path ? `New folder in ${esc(pathLabel(path))}` : 'New folder'}</p>
      ${nameForm('folder:create', path ? 'e.g. Verite' : 'e.g. Work, Study, Home', '', path ? 'Tasks in it also show in the folders above it' : 'A top-level folder')}${msg}`);
  }
  if (s.mode === 'rename') return wrap('Rename folder', `<p class="sheettitle">Rename ${esc(leaf(path))}</p>${nameForm('folder:rename', 'Folder name', leaf(path), 'Folders and tasks inside move with it')}${msg}`);
  if (s.mode === 'delete') {
    const home = parentOf(path) ? pathLabel(parentOf(path)) : 'the Inbox';
    return wrap('Delete folder', `<p class="sheettitle">Delete ${esc(leaf(path))}?</p>
      <p class="pad small">Its tasks${s.kids ? ', and the tasks in its folders,' : ''} move to ${esc(home)}. Nothing is deleted but the folder${s.kids ? 's' : ''}.</p>
      <div class="row pad"><button class="btn danger" data-act="folder:delyes">Delete folder</button><button class="btn" data-act="sheet:close">Keep</button></div>`);
  }
  const deep = parts(path).length >= MAX_DEPTH;
  return wrap('Folder', `<p class="sheettitle">${esc(pathLabel(path))}</p>
    <div class="fdmenu">
      ${deep ? '' : `<button class="ditem" data-act="folder:mode" data-m="new">${icon('folderplus')}<span>New folder inside</span></button>`}
      <button class="ditem" data-act="folder:mode" data-m="rename">${icon('pencil')}<span>Rename</span></button>
      <button class="ditem" data-act="folder:mode" data-m="delete">${icon('trash')}<span>Delete folder</span></button>
    </div>`);
}

const focusName = () => setTimeout(() => { const i = document.getElementById('fd-name'); if (i) { i.focus(); i.select(); } }, 60);
const show = (app, ctx, path) => { app.ui.filter = { kind: 'list', value: path }; app.ui.query = ''; if (app.view !== 'tasks') ctx.go('tasks'); };

export const actions = {
  'folder:new': (el, app, ctx) => { app.ui.sheet = { kind: 'folder', mode: 'new', path: el.dataset.path || '' }; app.msg = null; ctx.render(); focusName(); },
  'folder:menu': (el, app, ctx) => { app.ui.sheet = { kind: 'folder', mode: 'menu', path: el.dataset.path }; app.msg = null; ctx.render(); },
  'folder:mode': (el, app, ctx) => {
    const path = app.ui.sheet.path, kids = app.data.lists.some(l => parentOf(l) === path);
    app.ui.sheet = { ...app.ui.sheet, mode: el.dataset.m, kids }; app.msg = null; ctx.render();
    if (el.dataset.m !== 'delete') focusName();
  },
  'folder:create': async (el, app, ctx) => {
    const r = addFolder(app.data, app.ui.sheet.path, val('fd-name'));
    if (r.error) return ctx.say(r.error, true);
    await closeSheet(); app.ui.sheet = null;
    show(app, ctx, r.path); ctx.commit(r.data);
  },
  'folder:rename': async (el, app, ctx) => {
    const r = renameFolder(app.data, app.ui.sheet.path, val('fd-name'));
    if (r.error) return ctx.say(r.error, true);
    await closeSheet(); app.ui.sheet = null;
    show(app, ctx, r.path); ctx.commit(r.data);
  },
  'folder:delyes': async (el, app, ctx) => {
    const path = app.ui.sheet.path;
    await closeSheet(); app.ui.sheet = null;
    const up = parentOf(path);
    app.ui.filter = up ? { kind: 'list', value: up } : { kind: 'smart', value: 'all' };
    ctx.undoable(deleteFolder(app.data, path), `Deleted the folder "${leaf(path)}".`);
  },
};
