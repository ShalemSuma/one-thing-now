// Plan with the Claude app (the person's own subscription, no API key):
// share the request to Claude -> Claude replies with JSON -> tap Copy -> come back -> tasks are added.
import { roundTripPrompt, parsePlanText } from '../claude.js';
import { taskFromPlan, upsertTask } from '../tasks.js';
import { plugin } from '../native.js';
import { icon } from './icons.js';
import { esc, $, status } from './util.js';
import { closeSheet, haptic } from './motion.js';

const PENDING = 'otn.roundtrip', USED = 'otn.rtUsed';
const PENDING_TTL_MS = 6 * 3600 * 1000;

const read = k => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
export function pending() {
  const p = read(PENDING);
  return p && Date.now() - p.at < PENDING_TTL_MS ? p : null;
}
const clearPending = () => localStorage.removeItem(PENDING);
const fingerprint = s => `${s.length}:${s.slice(0, 40)}:${s.slice(-40)}`;

async function shareToClaude(prompt) {
  const Share = plugin('Share');
  if (Share) return Share.share({ title: 'Plan with Claude', text: prompt, dialogTitle: 'Send to Claude' });
  window.open(`https://claude.ai/new?q=${encodeURIComponent(prompt)}`, '_blank', 'noopener');
}

async function readClipboard() {
  const C = plugin('Clipboard');
  try {
    if (C) return (await C.read()).value || '';
    return await navigator.clipboard.readText();
  } catch (e) {
    return '';
  }
}

/** Add planned tasks the same way for the API and the round trip: one task opens for checking, several are added. */
export function applyPlan(app, ctx, planned, overrides = {}) {
  const tasks = planned.map(p => taskFromPlan(p, overrides));
  haptic('medium');
  if (tasks.length === 1) {
    app.ui.draft = tasks[0];
    ctx.say(tasks[0].due ? 'Claude planned it. Check it, then Add.' : 'No deadline heard. Add one if it has one, then Add.');
    return ctx.go('edit', { keepDraft: true, keepMsg: true });
  }
  app.ui.filter = { kind: 'smart', value: 'all' };
  ctx.go('tasks');
  ctx.undoable(tasks.reduce(upsertTask, app.data), `Added ${tasks.length} tasks from Claude. Tap one to check it.`);
}

/** Start a round trip from the add sheet. */
export async function start(app, ctx, sheet) {
  const prompt = roundTripPrompt(app.data.lists, sheet.text);
  localStorage.setItem(PENDING, JSON.stringify({ at: Date.now(), date: sheet.date, stakes: sheet.stakes, text: sheet.text, prompt }));
  await closeSheet();
  app.ui.sheet = null; app.ui.waiting = true; app.msg = null;
  ctx.render();
  await ctx.flush();
  try { await shareToClaude(prompt); } catch (e) { /* share sheet dismissed: the waiting panel offers it again */ }
}

/**
 * Look for Claude's copied reply. `text` is a manual paste; otherwise the clipboard is read.
 * Called automatically when the app comes back to the front while a round trip is pending.
 */
let checking = false;
export async function check(app, ctx, opts = {}) {
  if (checking) return false;
  checking = true;
  try { return await checkOnce(app, ctx, opts); } finally { checking = false; }
}

async function checkOnce(app, ctx, { manual = false, text = null }) {
  const p = pending();
  if (!p && text === null) return false;
  const raw = text !== null ? text : await readClipboard();
  const planned = parsePlanText(raw);
  if (!planned || (text === null && !manual && localStorage.getItem(USED) === fingerprint(raw))) {
    if (manual) ctx.say(raw ? "That isn't Claude's plan yet. In Claude, tap Copy under its reply, then come back." : 'Nothing copied yet. In Claude, tap Copy under its reply.', true);
    if (!app.ui.waiting) { app.ui.waiting = true; ctx.render(); }
    return false;
  }
  localStorage.setItem(USED, fingerprint(raw));
  clearPending();
  app.ui.waiting = false;
  applyPlan(app, ctx, planned, p || {});
  return true;
}

export function panel(app) {
  if (!app.ui.waiting) return '';
  const p = pending();
  return `<div class="scrim sheet-scrim" data-act="rt:hide"></div>
  <section class="sheet waiting" role="dialog" aria-label="Waiting for Claude"><div class="grab" aria-hidden="true"></div>
    <div class="wt">${icon('sparkles', 22)}<b>Waiting for Claude</b></div>
    <ol class="how">
      <li>Pick <b>Claude</b> in the share menu and send.</li>
      <li>When Claude answers, tap <b>Copy</b> under its reply.</li>
      <li>Come back here. The tasks are added for you.</li>
    </ol>
    ${p ? `<p class="mut small" style="margin:0 0 8px">You asked: “${esc(p.text.length > 90 ? p.text.slice(0, 90) + '…' : p.text)}”</p>` : ''}
    <textarea id="rt-paste" rows="2" placeholder="Or paste Claude's reply here" aria-label="Claude's reply"></textarea>
    <div class="row" style="margin-top:10px">
      <button class="btn pri" data-act="rt:check">${icon('download', 18)}Add from Claude's reply</button>
      ${p ? `<button class="btn" data-act="rt:resend">${icon('send', 18)}Send again</button>` : ''}
    </div>
    <button class="link err" data-act="rt:cancel">Cancel</button>
    ${status(app.msg)}
  </section>`;
}

export const actions = {
  'rt:check': (el, app, ctx) => {
    const pasted = $('rt-paste') ? $('rt-paste').value.trim() : '';
    return check(app, ctx, { manual: true, text: pasted || null });
  },
  'rt:resend': async () => { const p = pending(); if (p) { try { await shareToClaude(p.prompt); } catch (e) { /* dismissed */ } } },
  'rt:hide': async (el, app, ctx) => { await closeSheet(); app.ui.waiting = false; ctx.render(); },
  'rt:cancel': async (el, app, ctx) => { clearPending(); await closeSheet(); app.ui.waiting = false; app.msg = null; ctx.render(); },
};
