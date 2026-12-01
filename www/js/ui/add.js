// Add: TickTick-style quick add, plus "plan it with Claude" for bigger tasks.
import { quickParse } from '../quickadd.js';
import { buildPrompt, claudeAppUrl, parseReply, askApi } from '../claude.js';
import { newTask, upsertTask, uid } from '../tasks.js';
import { esc, val, $, status } from './util.js';

const EXAMPLE = 'Pay rent fri 5pm #home ~Personal !3 every month';

export function view(app) {
  const hasKey = !!app.data.settings.apiKey;
  return `<h1>Add</h1>
    <textarea id="qa" rows="3" placeholder="${EXAMPLE}" aria-label="Task">${esc(app.ui.qa || '')}</textarea>
    <p class="mut small">Dates, times, #tags, ~list, !1-3 (stakes) and "every week" are picked up.</p>
    <div class="row"><button class="pri big" data-act="add:quick">Add</button><button data-act="voice" data-target="qa">Speak</button></div>
    <h3>Bigger task? Break it into steps</h3>
    <p class="mut small">Describe it above: what it is, the deadline, what happens if it's late.</p>
    <div class="row">${hasKey ? '<button class="pri" data-act="add:api">Plan with Claude</button>' : ''}<button${hasKey ? '' : ' class="pri"'} data-act="add:ask">Ask in Claude app</button></div>
    ${app.ui.asked ? `<label for="reply">Paste Claude's reply here</label><textarea id="reply" rows="6" placeholder="TITLE: …&#10;- 5 | Open the file"></textarea>
    <div class="row" style="margin-top:8px"><button data-act="add:paste-clip">Paste from clipboard</button><button class="pri" data-act="add:use">Use reply</button></div>` : ''}
    ${status(app.msg)}`;
}

function toDraft(app, r, raw) {
  const q = quickParse(raw);
  const steps = r.steps.map(s => ({ id: uid(), text: s.text, est: s.est, done: false, actual: null }));
  return newTask({ title: r.title || q.title, due: r.due || q.due, time: q.time, tags: q.tags, list: q.list || (r.kind === 'life' ? 'Personal' : 'Work'),
    kind: r.kind || 'work', stakes: r.stakes || q.stakes || 2, anxious: r.anxious, repeat: q.repeat, remind: q.time ? 'at' : 'morning', steps });
}

function openDraft(app, ctx, r) {
  const raw = val('qa').trim();
  app.ui.draft = toDraft(app, r, raw);
  app.ui.qa = ''; app.ui.asked = false;
  ctx.go('edit', { keepDraft: true });
}

export const actions = {
  'add:quick': (el, app, ctx) => {
    const raw = val('qa').trim();
    if (!raw) return ctx.say('Type or say the task first.', true);
    const q = quickParse(raw);
    if (!q.title) return ctx.say('The task needs a name, not just a date.', true);
    const t = newTask({ title: q.title, due: q.due, time: q.time, tags: q.tags, list: q.list || 'Inbox', stakes: q.stakes || 2, repeat: q.repeat,
      kind: q.list.toLowerCase() === 'personal' ? 'life' : 'work', remind: q.time ? 'at' : q.due ? 'morning' : 'none' });
    app.ui.qa = '';
    ctx.say(t.due ? `Added "${t.title}".` : `Added "${t.title}" to Inbox. Give it a deadline to see it on Now.`);
    ctx.commit(upsertTask(app.data, t));
  },
  'add:ask': async (el, app, ctx) => {
    const raw = val('qa').trim();
    if (!raw) return ctx.say('Describe the task first.', true);
    app.ui.qa = raw; app.ui.asked = true;
    const prompt = buildPrompt(raw);
    try { await navigator.clipboard.writeText(prompt); } catch (e) { /* clipboard blocked: the link still carries the prompt */ }
    ctx.say('Opening Claude. Copy its whole reply, then come back and paste it.');
    ctx.render();
    await ctx.flush();
    window.location.href = claudeAppUrl(prompt);
  },
  'add:paste-clip': async (el, app, ctx) => {
    try { $('reply').value = await navigator.clipboard.readText(); } catch (e) { ctx.say('Long-press the box and choose Paste.', true); }
  },
  'add:use': (el, app, ctx) => {
    const r = parseReply(val('reply'));
    if (!r.steps.length) return ctx.say('No steps found. Copy Claude\'s whole reply, including the lines starting with "-".', true);
    openDraft(app, ctx, r);
  },
  'add:api': async (el, app, ctx) => {
    const raw = val('qa').trim();
    if (!raw) return ctx.say('Describe the task first.', true);
    app.ui.qa = raw;
    ctx.say('Asking Claude…');
    try { openDraft(app, ctx, await askApi(app.data.settings.apiKey, raw)); } catch (e) { ctx.say(e.message, true); }
  },
};
