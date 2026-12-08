// Totals (opened from Review): what has been done over the week, month, year and all time, and how often each habit
// was done. Kept off the main screens on purpose: counts to look back on, never targets or streaks.
import { parseD } from '../dates.js';
import { workTotals, habitTotals } from '../stats.js';
import { fmtMin } from './fit.js';
import { esc, topbar, BACK } from './util.js';

const COLS = [['week', 'Week'], ['month', 'Month'], ['year', 'Year'], ['all', 'All']];
const sinceLabel = d => parseD(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

const head = first => `<thead><tr><th scope="col">${esc(first)}</th>${COLS.map(([, l]) => `<th scope="col">${l}</th>`).join('')}</tr></thead>`;
const row = (label, cells) => `<tr><th scope="row">${esc(label)}</th>${cells.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`;
const time = m => (m ? fmtMin(m) : '0');

function workTable(w) {
  return `<p class="ghead">Work</p><div class="card ttab"><table>${head('')}<tbody>
    ${row('Tasks finished', COLS.map(([k]) => String(w[k].tasks)))}
    ${row('Steps done', COLS.map(([k]) => String(w[k].steps)))}
    ${row('Time', COLS.map(([k]) => time(w[k].mins)))}
  </tbody></table></div>`;
}

function habitTable(hs) {
  if (!hs.length) return '';
  return `<p class="ghead">Habits</p><div class="card ttab"><table>${head('Times done')}<tbody>
    ${hs.map(h => row(h.name, COLS.map(([k]) => String(h[k])))).join('')}
  </tbody></table></div>`;
}

export function view(app) {
  const now = new Date(), w = workTotals(app.data, now);
  return `${topbar('Totals', { left: BACK('day') })}
    ${workTable(w)}
    ${habitTable(habitTotals(app.data, now))}
    <p class="small mut pad">${w.since ? `Counted since ${esc(sinceLabel(w.since))}. ` : ''}Weeks start on Monday. Time is what you logged for each step, or its estimate.</p>`;
}

export const actions = {};
