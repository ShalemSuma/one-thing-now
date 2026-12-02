// One mic button for the add sheet and the parking lot.
// Tap to record and the words appear in the box as you speak (Gemini Live); tap Stop when done.
// After Stop the whole recording is transcribed once more for a cleaner final text. Without a key, the phone's recogniser is used.
import { transcribe } from '../ai.js';
import { openLive } from '../live.js';
import { canRecord, isRecording, startRecording, stopRecording, cancelRecording, listen } from '../voice.js';
import { icon } from './icons.js';
import { haptic } from './motion.js';

const NOTHING = "Didn't catch anything. Tap the mic and try again.";
const BOXES = { sheet: 'qa', park: 'parkin' };
const POLISH_WAIT_MS = 6000;
const LIVE_CHECK_MS = 5000; // by now a working live session has connected and received audio // past this, keep the live words rather than make the person wait

let live = null; // { session, base }: base is what was typed before recording started

const joinText = (a, b) => [a, b].filter(Boolean).join(' ');

export function micButton(app, target) {
  const r = app.ui.rec && app.ui.rec.target === target ? app.ui.rec : null;
  if (r && r.busy) return `<button type="button" class="ib mic-busy" disabled aria-label="Writing it down">${icon('sparkles')}</button>`;
  if (r) return `<button type="button" class="mic-on" data-act="${target}:voice" aria-label="Stop recording"><i></i>Stop</button>`;
  return `<button type="button" class="ib" data-act="${target}:voice" aria-label="Speak">${icon('mic')}</button>`;
}

/** Drop any recording in progress (sheet closed, screen changed). */
export function stopAll(app) {
  if (live) { live.session.cancel(); live = null; }
  cancelRecording();
  app.ui.rec = null;
}

async function phoneRecogniser(app, ctx, apply) {
  app.ui.listening = true;
  try {
    const heard = (await listen()).trim();
    if (!heard) return ctx.say(NOTHING);
    apply(heard);
  } catch (e) { ctx.say(e.message, true); }
  finally { app.ui.listening = false; }
}

const liveOff = (ctx, why) => ctx.say(`Live text is off: ${why}. Your words will appear after you tap Stop.`);

/** Explain a live session that connected nowhere or got no audio, so the cause can be reported. */
function checkLive(ctx, session) {
  if (!live || live.session !== session) return;
  const st = session.status();
  if (st.failed || st.text) return;
  if (!st.chunks) return liveOff(ctx, 'no sound is reaching the live stream');
  if (!st.ready) return liveOff(ctx, `Gemini Live did not answer (${st.chunks} audio chunks waiting)`);
}

/** Start the recorder and a live session whose words are written straight into the box. */
async function begin(app, ctx, target, apply) {
  const box = document.getElementById(BOXES[target]);
  const base = box ? box.value.trim() : '';
  const early = [];
  let session = null;
  const onPcm = b => (session ? session.send(b) : early.push(b));
  const { rate, why } = await startRecording(() => toggle(app, ctx, target, apply), onPcm);
  if (!rate) { liveOff(ctx, why || 'not supported here'); return; }
  session = openLive({
    apiKey: app.data.settings.aiKey, rate, vocab: app.data.lists,
    onText: t => { const el = document.getElementById(BOXES[target]); if (el && live) el.value = joinText(base, t); },
    onFail: reason => { if (live && live.session === session) liveOff(ctx, reason); },
  });
  early.forEach(b => session.send(b));
  live = { session, base };
  setTimeout(() => checkLive(ctx, session), LIVE_CHECK_MS);
}

/** Clean up the full recording (better with names and filler words); keep `draft` if that fails. */
async function polish(apiKey, clip, draft) {
  if (!clip) return draft;
  const clean = transcribe({ apiKey, ...clip, draft });
  try {
    if (!draft) return await clean;
    let timer;
    const late = new Promise(resolve => { timer = setTimeout(() => resolve(''), POLISH_WAIT_MS); });
    clean.catch(() => {}); // a late failure is irrelevant once the live words were used
    const out = await Promise.race([clean, late]);
    clearTimeout(timer);
    return out || draft;
  } catch (e) {
    if (!draft) throw e;
    console.error('polish failed, keeping live words', e);
    return draft;
  }
}

/** Stop both. The live words stay on screen while the recording is polished. Returns the new words only. */
async function finishWords(apiKey) {
  const l = live;
  live = null;
  const [clip, heard] = await Promise.all([stopRecording(), l ? l.session.finish() : { ok: false, text: '' }]);
  return { words: await polish(apiKey, clip, heard.text), base: l ? l.base : null };
}

/** First tap starts recording, second tap stops; `apply(text)` receives the new words. */
export async function toggle(app, ctx, target, apply) {
  const apiKey = app.data.settings.aiKey;
  if (!apiKey || !canRecord()) return phoneRecogniser(app, ctx, apply);
  if (app.ui.rec && app.ui.rec.busy) return;
  if (!isRecording()) {
    app.msg = null;
    try { await begin(app, ctx, target, apply); } catch (e) { return ctx.say(e.message, true); }
    app.ui.rec = { target };
    haptic('light'); ctx.render();
    return;
  }
  app.ui.rec = { target, busy: true };
  ctx.render();
  try {
    const { words, base } = await finishWords(apiKey);
    // Put the box back to what was typed before, so apply() appends the final words exactly once.
    const box = document.getElementById(BOXES[target]);
    if (box && base !== null) box.value = base;
    app.ui.rec = null;
    if (!words) { ctx.render(); return ctx.say(NOTHING); }
    haptic('light');
    apply(words);
  } catch (e) {
    app.ui.rec = null; ctx.render(); ctx.say(e.message, true);
  }
}
