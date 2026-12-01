// End-of-day check: what got done, and if not, why.
import { iso } from '../dates.js';
import { esc, unit, val, status } from './util.js';

export const REASONS = ['Step was too big', 'Got interrupted', 'Avoided it', 'Unclear what to do', 'Low energy', 'Something urgent came up'];

export function view(app) {
  const d = iso(new Date());
  const done = app.data.log.filter(l => l.date === d);
  const rec = app.data.days[d] || { reasons: [], note: '' };
  const sel = app.ui.reasons || rec.reasons || [];
  return `<h1>End of day</h1><p class="lead">${done.length ? `You finished ${unit(done.length, 'step')} today.` : 'No steps finished today. That\'s information, not failure.'}</p>
    <ul class="plain">${done.map(l => `<li><span>${esc(l.text)}</span><span class="mut small nowrap">${l.actual ? l.actual + ' min' : ''}</span></li>`).join('')}</ul>
    <h3>Anything you meant to do but didn't? Why?</h3>
    <div class="chips">${REASONS.map(r => `<button class="chip" aria-pressed="${sel.includes(r)}" data-act="day:reason" data-r="${esc(r)}">${esc(r)}</button>`).join('')}</div>
    <label for="note">Note for tomorrow-you</label><textarea id="note" rows="3">${esc(rec.note || '')}</textarea>
    <div class="row" style="margin-top:12px"><button class="pri" data-act="day:save">Save the day</button></div>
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
    ctx.say(reasons.includes('Step was too big') ? 'Saved. Tomorrow, use "Too big? Split it" early.' : 'Saved. Rest now.');
    ctx.commit({ ...app.data, days: { ...app.data.days, [d]: { reasons, note: val('note').trim().slice(0, 2000) } } });
  },
};
