// One mic button for the add sheet and the parking lot.
// Tap to record, tap Stop when done; Gemini writes it down. Without a key, the phone's recogniser is used.
import { transcribe } from '../ai.js';
import { canRecord, isRecording, startRecording, stopRecording, cancelRecording, listen } from '../voice.js';
import { icon } from './icons.js';
import { haptic } from './motion.js';

const NOTHING = "Didn't catch anything. Tap the mic and try again.";

export function micButton(app, target) {
  const r = app.ui.rec && app.ui.rec.target === target ? app.ui.rec : null;
  if (r && r.busy) return `<button type="button" class="ib mic-busy" disabled aria-label="Writing it down">${icon('sparkles')}</button>`;
  if (r) return `<button type="button" class="mic-on" data-act="${target}:voice" aria-label="Stop recording"><i></i>Stop</button>`;
  return `<button type="button" class="ib" data-act="${target}:voice" aria-label="Speak">${icon('mic')}</button>`;
}

/** Drop any recording in progress (sheet closed, screen changed). */
export function stopAll(app) {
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

/** First tap starts recording, second tap stops and transcribes; `apply(text)` receives the words. */
export async function toggle(app, ctx, target, apply) {
  const apiKey = app.data.settings.aiKey;
  if (!apiKey || !canRecord()) return phoneRecogniser(app, ctx, apply);
  if (app.ui.rec && app.ui.rec.busy) return;
  if (!isRecording()) {
    try { await startRecording(() => toggle(app, ctx, target, apply)); } catch (e) { return ctx.say(e.message, true); }
    app.ui.rec = { target }; app.msg = null;
    haptic('light'); ctx.render();
    return;
  }
  app.ui.rec = { target, busy: true };
  ctx.render();
  try {
    const clip = await stopRecording();
    const heard = clip ? await transcribe({ apiKey, ...clip }) : '';
    app.ui.rec = null;
    if (!heard) { ctx.render(); return ctx.say(NOTHING); }
    haptic('light');
    apply(heard);
  } catch (e) {
    app.ui.rec = null; ctx.render(); ctx.say(e.message, true);
  }
}
