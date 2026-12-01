// Parking lot: stray thoughts out of your head, dealt with later.
import { uid } from '../tasks.js';
import { esc, val, status } from './util.js';

const MAX_LEN = 500;

export const view = app => `<h1>Parking lot</h1><p class="lead">Get it out of your head. Deal with it later.</p>
  <form id="parkf" class="row"><input id="parkin" placeholder="Stray thought…" style="flex:1" aria-label="Stray thought"><button class="pri">Park</button><button type="button" data-act="voice" data-target="parkin">Speak</button></form>
  ${status(app.msg)}
  <ul class="plain">${app.data.parking.map(p => `<li><span>${esc(p.text)}</span><span class="row nowrap"><button class="link" data-act="park:totask" data-id="${p.id}">Make task</button><button class="link" data-act="park:clear" data-id="${p.id}">Clear</button></span></li>`).join('') || '<li class="mut">Empty. Good.</li>'}</ul>`;

export const actions = {
  'park:add': (el, app, ctx) => {
    const text = val('parkin').trim().slice(0, MAX_LEN);
    if (!text) return;
    ctx.say('Parked. Back to your one thing.');
    ctx.commit({ ...app.data, parking: [{ id: uid(), text, at: Date.now() }, ...app.data.parking] });
  },
  'park:clear': (el, app, ctx) => ctx.commit({ ...app.data, parking: app.data.parking.filter(p => p.id !== el.dataset.id) }),
  'park:totask': (el, app, ctx) => {
    const p = app.data.parking.find(x => x.id === el.dataset.id);
    app.ui.qa = p ? p.text : '';
    ctx.commit({ ...app.data, parking: app.data.parking.filter(x => x.id !== el.dataset.id) });
    ctx.go('add');
  },
};
