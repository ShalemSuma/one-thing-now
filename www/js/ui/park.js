// Parking lot: stray thoughts out of your head, dealt with later.
import { uid } from '../tasks.js';
import { listen } from '../voice.js';
import { icon } from './icons.js';
import { openSheet } from './add.js';
import { esc, val, $, status, topbar, MENU } from './util.js';

const MAX_LEN = 500;

export const view = app => `${topbar('Parking lot', { left: MENU })}
  <p class="lead">Get it out of your head. Deal with it later.</p>
  <form id="parkf" class="bar"><input id="parkin" value="${esc(app.ui.parkText || '')}" placeholder="Stray thought…" aria-label="Stray thought" autocomplete="off">
    <button type="button" class="ib" data-act="park:voice" aria-label="Speak">${icon('mic')}</button><button class="go" aria-label="Park it">${icon('send')}</button></form>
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
  'park:voice': async (el, app, ctx) => {
    app.ui.listening = true;
    try {
      const t = (await listen()).trim();
      if (!t) return ctx.say('Didn\'t catch anything. Tap the mic and try again.');
      const box = $('parkin'); box.value = box.value.trim() ? `${box.value.trim()} ${t}` : t;
      ctx.say('Got it. Tap the arrow to park it.');
    } catch (e) { ctx.say(e.message, true); }
    finally { app.ui.listening = false; }
  },
  'park:clear': (el, app, ctx) => ctx.commit({ ...app.data, parking: app.data.parking.filter(p => p.id !== el.dataset.id) }),
  'park:totask': (el, app, ctx) => {
    const p = app.data.parking.find(x => x.id === el.dataset.id);
    openSheet(app, p ? p.text : '');
    ctx.commit({ ...app.data, parking: app.data.parking.filter(x => x.id !== el.dataset.id) });
  },
};
