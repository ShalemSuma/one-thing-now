// End-of-day review: what got done, what got in the way, one note for tomorrow.
import { iso } from '../dates.js';
import { icon } from './icons.js';
import { esc, val, status, topbar, MENU } from './util.js';

// Stored value (kept stable for old reviews) → short chip label.
export const REASONS = [['Step was too big', 'Too big'], ['Got interrupted', 'Interrupted'], ['Avoided it', 'Avoided it'],
  ['Unclear what to do', 'Unclear'], ['Low energy', 'Low energy'], ['Something urgent came up', 'Urgent thing']];

const todayLabel = () => new Date().toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });

export function view(app) {
  const d = iso(new Date());
  const done = app.data.log.filter(l => l.date === d);
  const mins = done.reduce((a, l) => a + (l.actual || l.est || 0), 0);
  const rec = app.data.days[d] || { reasons: [], note: '' };
  const sel = app.ui.reasons || rec.reasons || [];
  return `${topbar('Review', { left: MENU })}
    <p class="rdate">${esc(todayLabel())}</p>
    ${done.length ? `<div class="stats"><div class="stat"><b>${done.length}</b><span>${done.length === 1 ? 'step' : 'steps'}</span></div><div class="stat"><b>${mins}</b><span>min of work</span></div></div>` : '<p class="rest">Nothing ticked off today. Rest is allowed.</p>'}
    ${done.length ? `<ul class="list rdone">${done.map(l => `<li class="prow"><span class="ok">${icon('check', 16)}</span><span>${esc(l.text)}</span><span class="mut small">${l.actual || l.est ? (l.actual || l.est) + 'm' : ''}</span></li>`).join('')}</ul>` : ''}
    <p class="ghead">What got in the way?</p>
    <div class="chips pad">${REASONS.map(([v, label]) => `<button class="chip" aria-pressed="${sel.includes(v)}" data-act="day:reason" data-r="${esc(v)}">${esc(label)}</button>`).join('')}</div>
    <div class="card rnote"><textarea id="note" rows="2" placeholder="Note for tomorrow" aria-label="Note for tomorrow">${esc(rec.note || '')}</textarea></div>
    <div class="pad"><button class="btn pri wide" data-act="day:save">Save</button></div>
    ${status(app.msg)}`;
}

export const actions = {
  'day:reason': (el, app) => {
    const cur = app.ui.reasons || (app.data.days[iso(new Date())] || {}).reasons || [];
    const r = el.dataset.r;
    app.ui.reasons = cur.includes(r) ? cur.filter(x => x !== r) : [...cur, r];
    el.setAttribute('aria-pressed', app.ui.reasons.includes(r));
  },
  'day:save': (el, app, ctx) => {
    const d = iso(new Date());
    const reasons = app.ui.reasons || (app.data.days[d] || {}).reasons || [];
    ctx.say(reasons.includes(REASONS[0][0]) ? 'Saved. Tomorrow, split big steps early.' : 'Saved. Rest now.');
    ctx.commit({ ...app.data, days: { ...app.data.days, [d]: { reasons, note: val('note').trim().slice(0, 2000) } } });
  },
};
