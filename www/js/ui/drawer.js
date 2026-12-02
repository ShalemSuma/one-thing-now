// Side drawer (TickTick style): smart lists, your lists, tags, settings.
import { filterTasks } from '../tasks.js';
import { icon } from './icons.js';
import { esc } from './util.js';
import { closeDrawer } from './motion.js';

export const SMART = { today: ['Today', 'today'], tomorrow: ['Tomorrow', 'sunrise'], week: ['Next 7 days', 'week'], inbox: ['Inbox', 'inbox'], all: ['All', 'all'] };
export const DEFAULT_FILTER = { kind: 'smart', value: 'all' }; // the Tasks tab shows everything
const TAGS_OPEN = 'otn.tagsOpen'; // remembered on this phone
const tagsOpen = () => { try { return localStorage.getItem(TAGS_OPEN) === '1'; } catch (e) { return false; } };

export function filterTitle(f) {
  if (f.kind === 'smart') return (SMART[f.value] || SMART.all)[0];
  return f.kind === 'tag' ? `#${f.value}` : f.value;
}

const count = (app, f) => filterTasks(app.data.tasks, f).length;

function item(app, f, label, ic) {
  const cur = app.ui.filter || DEFAULT_FILTER;
  const on = app.view === 'tasks' && cur.kind === f.kind && cur.value === f.value;
  const n = count(app, f);
  return `<button class="ditem" aria-current="${on}" data-act="drawer:pick" data-k="${f.kind}" data-val="${esc(f.value)}">${icon(ic)}<span>${esc(label)}</span><span class="n">${n || ''}</span></button>`;
}

export function drawer(app) {
  if (!app.ui.drawer) return '';
  const lists = app.data.lists.filter(l => l !== 'Inbox');
  const tags = [...new Set(app.data.tasks.filter(t => !t.done).flatMap(t => t.tags))].sort();
  return `<div class="scrim drawer-scrim" data-act="drawer:close"></div>
  <aside class="drawer" aria-label="Lists">
    <h2>Tasks</h2>
    ${Object.entries(SMART).map(([k, [l, ic]]) => item(app, { kind: 'smart', value: k }, l, ic)).join('')}
    <h4>Task lists</h4>${lists.map(l => item(app, { kind: 'list', value: l }, l, 'folder')).join('')}
    ${tags.length ? `<button class="dfold${tagsOpen() ? '' : ' shut'}" data-act="drawer:tags" aria-expanded="${tagsOpen()}">${icon('chevron', 16)}Tags<span class="n">${tags.length}</span></button>
      ${tagsOpen() ? tags.map(t => item(app, { kind: 'tag', value: t }, t, 'tag')).join('') : ''}` : ''}
    <div style="margin-top:auto;padding-top:16px"><button class="ditem" data-act="drawer:review" aria-current="${app.view === 'day'}">${icon('moon')}<span>Review</span></button><button class="ditem" data-act="drawer:settings">${icon('settings')}<span>Settings</span></button></div>
  </aside>`;
}

export const actions = {
  'drawer:open': (el, app, ctx) => { app.ui.drawer = true; ctx.render(); },
  'drawer:close': async (el, app, ctx) => { await closeDrawer(); app.ui.drawer = false; ctx.render(); },
  'drawer:pick': async (el, app, ctx) => { if (app.ui.drawer) await closeDrawer(); app.ui.drawer = false; app.ui.filter = { kind: el.dataset.k, value: el.dataset.val }; app.ui.query = ''; ctx.go('tasks'); },
  'drawer:tags': (el, app, ctx) => {
    try { localStorage.setItem(TAGS_OPEN, tagsOpen() ? '0' : '1'); } catch (e) { console.error('could not remember tags state', e); }
    ctx.render();
  },
  'drawer:review': async (el, app, ctx) => { await closeDrawer(); app.ui.drawer = false; ctx.go('day'); },
  'drawer:settings': async (el, app, ctx) => { await closeDrawer(); app.ui.drawer = false; ctx.go('settings'); },
};
