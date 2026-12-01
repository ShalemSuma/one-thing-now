// End-of-day review: what got done, and if not, why.
import { iso } from '../dates.js';
import { icon } from './icons.js';
import { esc, unit, val, status, topbar, MENU } from './util.js';

export const REASONS = ['Step was too big', 'Got interrupted', 'Avoided it', 'Unclear what to do', 'Low energy', 'Something urgent came up'];

export function view(app) {
  const d = iso(new Date());
  const done = app.data.log.filter(l => l.date === d);
  const mins = done.reduce((a, l) => a + (l.actual || 0), 0);
  const rec = app.data.days[d] || { reasons: [], note: '' };
  const sel = app.ui.reasons || rec.reasons || [];
  return `${topbar('Review', { left: MENU })}
    <p class="lead">${done.length ? 'Here is what you did today.' : "No steps finished today. That's information, not failure."}</p>
    <div class="stats"><div class="stat"><b>${done.length}</b><span>${done.length === 1 ? 'step' : 'steps'} done</span></div><div class="stat"><b>${mins}</b><span>minutes timed</span></div></div>
    ${done.length ? `<ul class="list" style="margin-top:8px">${done.map(l => `<li class="prow"><span>${icon('check', 16)}</span><span>${esc(l.text)}</span><span class="mut small">${l.actual ? l.actual + ' min' : ''}</span></li>`).join('')}</ul>` : ''}
    <p class="ghead">Meant to do something but didn't? Why?</p>
    <div class="chips pad">${REASONS.map(r => `<button class="chip" aria-pressed="${sel.includes(r)}" data-act="day:reason" data-r="${esc(r)}">${esc(r)}</button>`).join('')}</div>
    <p class="ghead">Note for tomorrow-you</p>
    <div class="card"><textarea id="note" rows="3" aria-label="Note for tomorrow">${esc(rec.note || '')}</textarea></div>
    <div class="pad" style="margin-top:14px"><button class="btn pri wide" data-act="day:save">Save the day</button></div>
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
    ctx.say(reasons.includes('Step was too big') ? 'Saved. Tomorrow, use "Too big? Split it" early.' : `Saved. ${unit(app.data.log.filter(l => l.date === d).length, 'step')} today. Rest now.`);
    ctx.commit({ ...app.data, days: { ...app.data.days, [d]: { reasons, note: val('note').trim().slice(0, 2000) } } });
  },
};
