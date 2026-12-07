// Attached files on screen: a list in the task's detail (open, save, remove) and small chips on Now.
import { filesFor, fmtSize } from '../files.js';
import { openFile, saveFile } from '../fileopen.js';
import { icon } from './icons.js';
import { esc } from './util.js';
import { snack } from './motion.js';

const stepNo = (t, f) => { const i = t.steps.findIndex(s => s.id === f.step); return i >= 0 ? `step ${i + 1}` : ''; };

/** The files of a task (its own, then each step's), for the detail screen. */
export function fileSection(t, { remove = false } = {}) {
  const files = Array.isArray(t.files) ? t.files : [];
  if (!files.length) return '';
  const ordered = [...filesFor(t), ...t.steps.flatMap(s => filesFor(t, s.id)), ...files.filter(f => f.step && !t.steps.some(s => s.id === f.step))];
  const row = f => `<li class="frow2"><span class="fico">${icon('clip', 18)}</span>
    <button class="fname" data-act="files:open" data-task="${esc(t.id)}" data-file="${esc(f.id)}"><b>${esc(f.name)}</b><span class="mut small">${esc([fmtSize(f.size), stepNo(t, f)].filter(Boolean).join(' · '))}</span></button>
    <button class="ib" data-act="files:save" data-task="${esc(t.id)}" data-file="${esc(f.id)}" aria-label="Save ${esc(f.name)}">${icon('download', 18)}</button>
    ${remove ? `<button class="ib" data-act="edit:rmfile" data-file="${esc(f.id)}" aria-label="Remove ${esc(f.name)} from this task">${icon('close', 18)}</button>` : ''}</li>`;
  return `<p class="ghead">Files <span class="n">${files.length}</span></p><ul class="files">${ordered.map(row).join('')}</ul>`;
}

/** On Now: the files for the step in hand, then the task's own. */
export function fileChips(t, stepId) {
  const files = [...filesFor(t, stepId), ...filesFor(t)];
  if (!files.length) return '';
  return `<div class="chiprow fchips">${files.map(f => `<button class="chip" data-act="files:open" data-task="${esc(t.id)}" data-file="${esc(f.id)}">${icon('clip', 15)}${esc(f.name)}</button>`).join('')}</div>`;
}

const find = (app, el) => {
  const t = app.data.tasks.find(x => x.id === el.dataset.task) || (app.ui.draft && app.ui.draft.id === el.dataset.task ? app.ui.draft : null);
  return t && (t.files || []).find(f => f.id === el.dataset.file);
};

async function run(el, app, job, busy) {
  const f = find(app, el);
  if (!f) return snack('That file is no longer on this task.');
  if (el.disabled) return;
  el.disabled = true;
  snack(busy);
  try { const msg = await job(app.data, f); snack(msg || `Opened ${f.name}.`); } catch (e) { snack(e.message || 'Could not open the file.'); } finally { el.disabled = false; }
}

export const actions = {
  'files:open': (el, app) => run(el, app, openFile, 'Opening…'),
  'files:save': (el, app) => run(el, app, saveFile, 'Saving…'),
};
