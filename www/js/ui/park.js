// Parking lot: stray thoughts out of your head, dealt with later.
import { uid } from '../tasks.js';
import { micButton, toggle as toggleMic } from './mic.js';
import { icon } from './icons.js';
import { openSheet } from './add.js';
import { esc, val, $, status, topbar, MENU } from './util.js';

const MAX_LEN = 500;

export const view = app => `${topbar('Parking lot', { left: MENU })}
  <p class="lead">Get it out of your head. Deal with it later.</p>
  <form id="parkf" class="bar parkbar"><input id="parkin" value="${esc(app.ui.parkText || '')}" placeholder="Stray thought…" aria-label="Stray thought" autocomplete="off">
    ${micButton(app, 'park')}<button class="go" aria-label="Park it">${icon('send')}</button></form>
  ${status(app.msg)}
  <ul class="list" style="margin-top:8px">${app.data.parking.map(p => `<li class="prow"><span>${esc(p.text)}</span>
    <button class="ib" data-act="park:totask" data-id="${p.id}" aria-label="Make it a task">${icon('plus')}</button>
    <button class="ib" data-act="park:clear" data-id="${p.id}" aria-label="Clear">${icon('close')}</button></li>`).join('')}</ul>
  ${app.data.parking.length ? '' : `<div class="empty">${icon('note', 56)}<b>Empty. Good.</b>Thoughts you park show up here.</div>`}`;

export const actions = {
  'park:add': (el, app, ctx) => {
    const text = val('parkin').trim().slice(0, MAX_LEN);
    if (!text) return;
    app.ui.parkText = ''; $('parkin').value = '';
    ctx.say('Parked. Back to your one thing.');
    ctx.commit({ ...app.data, parking: [{ id: uid(), text, at: Date.now() }, ...app.data.parking] });
  },
  'park:voice': (el, app, ctx) => toggleMic(app, ctx, 'park', heard => {
    const box = $('parkin'), cur = (box ? box.value : app.ui.parkText || '').trim();
    app.ui.parkText = cur ? `${cur} ${heard}` : heard;
    if (box) box.value = app.ui.parkText; // render() reads the box back before redrawing
    ctx.render();
    ctx.say('Got it. Tap the arrow to park it.');
  }),
  'park:clear': (el, app, ctx) => ctx.commit({ ...app.data, parking: app.data.parking.filter(p => p.id !== el.dataset.id) }),
  'park:totask': (el, app, ctx) => {
    const p = app.data.parking.find(x => x.id === el.dataset.id);
    openSheet(app, p ? p.text : '');
    ctx.commit({ ...app.data, parking: app.data.parking.filter(x => x.id !== el.dataset.id) });
  },
};
