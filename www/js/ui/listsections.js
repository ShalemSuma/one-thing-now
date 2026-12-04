// Lists tab: lists grouped into named sections that fold (like habits), the section picker, and each list's colour.
import { sectionsOf, setSection, renameSection } from '../checklists.js';
import { listLook } from '../listlook.js';
import { icon } from './icons.js';
import { esc, val, folderClass } from './util.js';

const SHUT_KEY = 'otn.listsShut'; // folded sections, remembered on this phone
const OTHER = ''; // the lists in no section

const shutSections = () => { try { const v = JSON.parse(localStorage.getItem(SHUT_KEY)); return Array.isArray(v) ? v : []; } catch (e) { return []; } };

/** A list's colour, as class and style: its task's colour, the habit green, or grey; the accent when needed today;
 *  the stripe filled as far as it is ticked. See listlook.js. */
export function lookAttrs(app, l) {
  // Habit lists show the habit leaf rather than a dot: the habit green is too close to work's colour to tell apart.
  const k = listLook(app.data, l);
  const own = k.owner === 'task' ? folderClass(k.task, app.data.lists) : k.owner === 'habit' ? 'lo-habit' : 'lo-none';
  const fill = k.progress !== null ? k.progress : k.today ? 1 : 0;
  return { cls: `${own}${k.today ? ' ltoday' : ''}${fill ? ' lbar' : ''}`, style: `--p:${Math.round(fill * 100)}%`, today: k.today, habit: k.owner === 'habit' };
}

function heading(app, name, n, closed) {
  if (name !== OTHER && app.ui.secEdit === name) {
    return `<form class="secedit" data-submit="clist:secname" data-s="${esc(name)}"><input id="cl-secname" value="${esc(name)}" maxlength="40" aria-label="Section name" autocomplete="off">
      <button class="btn sm pri" type="submit">Save</button><button class="link sm" type="button" data-act="clist:seccancel">Cancel</button></form>`;
  }
  const label = name === OTHER ? 'Other lists' : name;
  return `<div class="sechead"><button class="ghead hfold${closed ? ' shut' : ''}" data-act="clist:fold" data-s="${esc(name)}" aria-expanded="${!closed}">${icon('chevron', 16)}<span>${esc(label)}</span><span class="n">${n}</span></button>
    ${name === OTHER ? `<span class="ib sm" style="visibility:hidden" aria-hidden="true">${icon('pencil', 16)}</span>` : `<button class="ib sm" data-act="clist:secedit" data-s="${esc(name)}" aria-label="Rename ${esc(name)}">${icon('pencil', 16)}</button>`}</div>`;
}

/** The lists, in their sections. With no sections at all, just the plain list. */
export function grouped(app, lists, card) {
  const names = sectionsOf(lists);
  const ul = ls => `<ul class="list lcards">${ls.map(card).join('')}</ul>`;
  if (!names.length) return ul(lists);
  const shut = shutSections();
  const part = name => {
    const ls = lists.filter(l => (name === OTHER ? !l.section : l.section === name));
    if (!ls.length) return '';
    const closed = shut.includes(name);
    return `${heading(app, name, ls.length, closed)}${closed ? '' : ul(ls)}`;
  };
  return [...names, OTHER].map(part).join('');
}

/** In a list: its section. */
export function metaRow(app, l) {
  const names = sectionsOf(app.data.checklists || []);
  return `<div class="lmeta pad">
    <input id="cl-sec" list="cl-secs" value="${esc(l.section || '')}" maxlength="40" placeholder="Section, e.g. Exercise" aria-label="Section" autocomplete="off" data-change="clist:section" data-l="${l.id}">
    <datalist id="cl-secs">${names.map(n => `<option value="${esc(n)}"></option>`).join('')}</datalist></div>`;
}

export const actions = {
  'clist:fold': (el, app, ctx) => {
    const s = el.dataset.s, shut = shutSections();
    try { localStorage.setItem(SHUT_KEY, JSON.stringify(shut.includes(s) ? shut.filter(x => x !== s) : [...shut, s])); } catch (e) { console.error('could not remember folded lists', e); }
    ctx.render();
  },
  'clist:secedit': (el, app, ctx) => { app.ui.secEdit = el.dataset.s; ctx.render({ keepFocus: 'cl-secname' }); },
  'clist:seccancel': (el, app, ctx) => { app.ui.secEdit = null; ctx.render(); },
  'clist:secname': (el, app, ctx) => {
    const from = el.dataset.s, to = val('cl-secname').trim();
    app.ui.secEdit = null;
    if (to === from) return ctx.render();
    ctx.undoable(renameSection(app.data, from, to), to ? `Renamed to "${to}".` : `"${from}" is no longer a section; its lists are under Other lists.`);
  },
  'clist:section': (el, app, ctx) => ctx.commit(setSection(app.data, el.dataset.l, el.value)),
};
