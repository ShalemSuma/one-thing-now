// End-of-day review: what got done, what got in the way, one note for tomorrow.
import { iso, parseD } from '../dates.js';
import { weekDays, recentWeeks } from '../progress.js';
import { fmtMin } from './fit.js';
import { modeOf } from '../daymode.js';
import { cleanHabits, weekOf } from '../habits.js';
import { icon } from './icons.js';
import { esc, val, status, topbar, MENU } from './util.js';

// Stored value (kept stable for old reviews) → short chip label.
export const REASONS = [['Step was too big', 'Too big'], ['Got interrupted', 'Interrupted'], ['Avoided it', 'Avoided it'],
  ['Unclear what to do', 'Unclear'], ['Low energy', 'Low energy'], ['Something urgent came up', 'Urgent thing']];

const todayLabel = () => new Date().toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });

const WEEKS_SHOWN = 4;
const dayLetter = d => parseD(d).toLocaleDateString('en-GB', { weekday: 'narrow' });
const weekLabel = (start, i) => (i === 0 ? 'This week' : i === 1 ? 'Last week' : parseD(start).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }));
const amount = w => (w.steps ? `${w.steps} ${w.steps === 1 ? 'step' : 'steps'}${w.mins ? ` · ${fmtMin(w.mins)}` : ''}` : 'Nothing logged');

/** This week as seven quiet columns (an empty day is just empty, a pause day shows a moon), then a few weeks of totals. */
function weekView(data) {
  const days = weekDays(data.log), weeks = recentWeeks(data.log, new Date(), WEEKS_SHOWN);
  const top = Math.max(1, ...days.map(d => d.mins));
  const maxW = Math.max(1, ...weeks.map(w => w.mins));
  const col = d => {
    const pause = modeOf(data, parseD(d.date)) === 'pause';
    const h = d.mins ? Math.max(8, Math.round((d.mins / top) * 100)) : 0;
    return `<div class="wcol${d.today ? ' now' : ''}${d.future ? ' fut' : ''}" title="${esc(amount(d))}"><div class="wbar">${pause && !d.mins ? icon('moon', 14) : `<i style="height:${h}%"></i>`}</div><span>${dayLetter(d.date)}</span></div>`;
  };
  return `<p class="ghead">Progress</p><div class="card week">
    <p class="wsum"><b>${esc(amount(weeks[0]))}</b> this week</p>
    <div class="wcols" aria-hidden="true">${days.map(col).join('')}</div>
    <ul class="wlist">${weeks.map((w, i) => `<li><span>${esc(weekLabel(w.start, i))}</span><i><b style="width:${Math.round((w.mins / maxW) * 100)}%"></b></i><span class="mut small">${esc(amount(w))}</span></li>`).join('')}</ul>
  </div>`;
}

/** Each habit's week as dots, with how many: a count, never a streak. */
function habitsWeek(data) {
  const hs = cleanHabits(data.habits);
  if (!hs.length) return '';
  const rows = hs.map(h => {
    const w = weekOf(data, h.id), n = h.type === 'time' ? w.filter(Boolean).length : w.reduce((a, b) => a + b, 0);
    return `<li><span>${esc(h.name)}</span><span class="hdots">${w.map(x => `<i class="${x ? 'on' : ''}"></i>`).join('')}</span><span class="mut small">${n} ${h.type === 'time' ? (n === 1 ? 'day' : 'days') : (n === 1 ? 'time' : 'times')}</span></li>`;
  }).join('');
  return `<p class="ghead">Habits this week</p><div class="card"><ul class="hweek">${rows}</ul></div>`;
}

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
    ${weekView(app.data)}
    ${habitsWeek(app.data)}
    <div class="pad ttlink"><button class="btn sm" data-act="go" data-v="totals">${icon('week', 16)}Totals: month, year, all time</button></div>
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
