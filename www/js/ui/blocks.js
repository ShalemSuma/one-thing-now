// Settings → Your day: the blocks of time the plan fills. Edited only here.
import { cleanBlocks, capacity, MAX_BLOCKS } from '../blocks.js';
import { fmtMin } from './fit.js';
import { icon } from './icons.js';
import { esc, val, $ } from './util.js';

const KIND_LABEL = { work: 'Work', life: 'Personal', off: 'Off' };
const MON = new Date(2026, 0, 5), SAT = new Date(2026, 0, 10); // a weekday and a weekend day, for the totals
const NEW_BLOCK = { name: 'New block', start: '17:00', min: 60, weekday: 'life', weekend: 'life' };

const select = (id, v) => `<select id="${id}">${Object.entries(KIND_LABEL).map(([k, l]) => `<option value="${k}"${k === v ? ' selected' : ''}>${l}</option>`).join('')}</select>`;

function totals(blocks) {
  const line = d => ['work', 'life'].map(k => [k, capacity(blocks, d, new Set(), k)]).filter(([, m]) => m).map(([k, m]) => `${fmtMin(m)} ${k === 'work' ? 'work' : 'personal'}`).join(' · ') || 'nothing';
  return `<p class="small mut">Weekdays: ${line(MON)}. Weekends and holidays: ${line(SAT)}.</p>`;
}

export function blocksCard(settings) {
  const blocks = cleanBlocks(settings.blocks);
  const rows = blocks.map((b, i) => `<div class="blk">
    <div class="blkhead"><input id="b-name-${i}" value="${esc(b.name)}" aria-label="Block name" maxlength="40">
      ${blocks.length > 1 ? `<button class="ib" data-act="set:blockdel" data-i="${i}" aria-label="Remove ${esc(b.name)}">${icon('trash', 18)}</button>` : ''}</div>
    <div class="grid2"><div><label for="b-start-${i}">Starts</label><input id="b-start-${i}" type="time" value="${b.start}"></div>
      <div><label for="b-min-${i}">Holds (minutes)</label><input id="b-min-${i}" type="number" inputmode="numeric" min="15" max="600" step="15" value="${b.min}"></div></div>
    <div class="grid2"><div><label for="b-wd-${i}">Weekdays</label>${select(`b-wd-${i}`, b.weekday)}</div>
      <div><label for="b-we-${i}">Weekends</label>${select(`b-we-${i}`, b.weekend)}</div></div>
  </div>`).join('');
  return `<div class="card blocks">${rows}
    ${blocks.length < MAX_BLOCKS ? `<button class="link" data-act="set:blockadd">${icon('plus', 16)}Add a block</button>` : ''}
    ${totals(blocks)}
    <p class="small mut">A block is how much work fits after that moment, not one sitting. Unused time ends when the next block starts. You get a summary at 8:30 and a nudge as each block starts.</p></div>`;
}

/** The blocks as currently typed on the Settings screen (falls back to the saved ones). */
export function readBlocks(settings) {
  const saved = cleanBlocks(settings.blocks);
  if (!$('b-name-0')) return saved;
  return cleanBlocks(saved.map((b, i) => ({ id: b.id, name: val(`b-name-${i}`), start: val(`b-start-${i}`), min: val(`b-min-${i}`), weekday: val(`b-wd-${i}`), weekend: val(`b-we-${i}`) })));
}

export const blockActions = {
  'set:blockadd': (el, app, ctx) => {
    const blocks = readBlocks(app.data.settings);
    ctx.commit({ ...app.data, settings: { ...app.data.settings, blocks: cleanBlocks([...blocks, NEW_BLOCK]) } });
  },
  'set:blockdel': (el, app, ctx) => {
    const i = Number(el.dataset.i), blocks = readBlocks(app.data.settings);
    if (blocks.length < 2) return;
    ctx.say(`Removed "${blocks[i].name}". Tap Save settings to keep the rest of your changes.`);
    ctx.commit({ ...app.data, settings: { ...app.data.settings, blocks: blocks.filter((_, k) => k !== i) } });
  },
};
