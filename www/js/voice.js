// Voice input. With a Gemini key: record in the app and let Gemini transcribe (much better than the
// phone's recogniser). Without one: fall back to Android's speech popup, or Web Speech in Chrome.
import { plugin } from './native.js';
import { makeWav } from './wav.js';
import { pcmToBase64 } from './live.js';
import { addPcmTap, PCM_TAP_NAME } from './pcm-tap.js';

export const MAX_RECORD_MS = 120000;
const MIN_RECORD_MS = 600;
const MIME_PREFS = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4'];

const PCM_RATE = 16000;

let session = null; // { mr, stream, stopped: Promise<Blob>, startedAt, timer, audio, pcm: ArrayBuffer[] }

export const canRecord = () => typeof navigator !== 'undefined' && !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia) && typeof MediaRecorder !== 'undefined';
export const isRecording = () => !!session;

function releaseMic(s) {
  clearTimeout(s.timer);
  if (s.audio) s.audio.close().catch(e => console.error('audio close failed', e));
  s.stream.getTracks().forEach(t => t.stop());
}

const RESUME_WAIT_MS = 2000;

/** Make the audio context during the tap itself: WebViews may refuse to start audio once the tap is over. */
function makeAudioContext() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC || typeof AudioWorkletNode === 'undefined') return { ctx: null, why: 'this phone has no audio worklet' };
  try {
    const ctx = new AC({ sampleRate: PCM_RATE });
    ctx.resume().catch(() => {});
    return { ctx, why: '' };
  } catch (e) {
    return { ctx: null, why: `audio context failed (${e.name || e.message})` };
  }
}

/** Feed raw 16-bit PCM to `onPcm(buffer)` while recording. Resolves { ctx, why }: ctx is null if it failed. */
async function tapPcm(ctx, stream, onPcm) {
  try {
    await addPcmTap(ctx);
    const node = new AudioWorkletNode(ctx, PCM_TAP_NAME);
    node.port.onmessage = e => onPcm(e.data);
    ctx.createMediaStreamSource(stream).connect(node);
    node.connect(ctx.destination); // outputs silence; keeps the node running
    await Promise.race([ctx.resume(), new Promise(r => setTimeout(r, RESUME_WAIT_MS))]);
    if (ctx.state !== 'running') throw new Error(`audio is ${ctx.state}`);
    return { ctx, why: '' };
  } catch (e) {
    console.error('live audio tap failed', e);
    ctx.close().catch(() => {});
    return { ctx: null, why: `audio tap failed (${e.message || e.name})` };
  }
}

/**
 * Start recording. `onLimit` fires if it runs past MAX_RECORD_MS, so the caller can stop it.
 * With `onPcm`, raw PCM is streamed too; resolves { rate, why } (rate 0 when streaming is unavailable, why says why).
 */
export async function startRecording(onLimit, onPcm) {
  if (session) return { rate: 0, why: 'already recording' };
  const made = onPcm ? makeAudioContext() : { ctx: null, why: '' };
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  } catch (e) {
    if (made.ctx) made.ctx.close().catch(() => {});
    console.error('microphone failed', e);
    throw new Error(e && e.name === 'NotAllowedError' ? 'Microphone permission is off. Allow it in Android settings, or type instead.' : 'Could not start the microphone.');
  }
  const mime = MIME_PREFS.find(t => MediaRecorder.isTypeSupported(t)) || '';
  const mr = new MediaRecorder(stream, mime ? { mimeType: mime, audioBitsPerSecond: 32000 } : undefined);
  const chunks = [];
  mr.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
  const stopped = new Promise(resolve => { mr.onstop = () => resolve(new Blob(chunks, { type: mr.mimeType || mime || 'audio/webm' })); });
  mr.start(1000);
  const pcm = []; // kept for the final transcription: uncompressed audio is transcribed more accurately
  const s = { mr, stream, stopped, startedAt: Date.now(), timer: setTimeout(() => onLimit && onLimit(), MAX_RECORD_MS), audio: null, pcm };
  session = s;
  const tap = made.ctx ? await tapPcm(made.ctx, stream, b => { pcm.push(b.slice(0)); onPcm(b); }) : { ctx: null, why: made.why };
  const audio = tap.ctx;
  if (session !== s) { if (audio) audio.close().catch(() => {}); return { rate: 0, why: 'cancelled' }; } // cancelled meanwhile
  session = { ...s, audio };
  return { rate: audio ? audio.sampleRate : 0, why: tap.why };
}

const toBase64 = blob => new Promise((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(String(r.result).split(',')[1] || '');
  r.onerror = () => reject(new Error('Could not read the recording.'));
  r.readAsDataURL(blob);
});

/** Stop and return { audio (base64), mime }, or null when it was too short to hold any words. */
export async function stopRecording() {
  const s = session;
  if (!s) return null;
  session = null;
  if (s.mr.state !== 'inactive') s.mr.stop();
  const blob = await s.stopped;
  releaseMic(s);
  if (Date.now() - s.startedAt < MIN_RECORD_MS || !blob.size) return null;
  if (s.audio && s.pcm.length) return { audio: pcmToBase64(makeWav(s.pcm, s.audio.sampleRate)), mime: 'audio/wav' };
  return { audio: await toBase64(blob), mime: blob.type };
}

export function cancelRecording() {
  const s = session;
  if (!s) return;
  session = null;
  if (s.mr.state !== 'inactive') s.mr.stop();
  releaseMic(s);
}

/** Phone recogniser fallback. Resolves with the spoken text ('' if nothing heard). Rejects with a readable Error. */
export async function listen(lang = 'en-US') {
  const sr = plugin('SpeechRecognition');
  if (sr) {
    const perm = await sr.requestPermissions();
    if (perm.speechRecognition !== 'granted') throw new Error('Microphone permission is off. Type instead, or allow it in Android settings.');
    try {
      const r = await sr.start({ language: lang, maxResults: 1, popup: true, partialResults: false, prompt: 'Speak your task' });
      return (r && Array.isArray(r.matches) && r.matches[0]) || '';
    } catch (e) {
      // The popup rejects with its Android result code when closed without speech ("0" = cancelled).
      if (/^-?\d+$/.test(String(e && e.message))) return '';
      console.error('speech recognition failed', e);
      throw new Error('Could not hear you. Try again, or type it.');
    }
  }
  const Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Rec) throw new Error('Voice input is not available here.');
  return new Promise((resolve, reject) => {
    const rec = new Rec();
    rec.lang = lang;
    rec.onresult = e => resolve(e.results[0][0].transcript);
    rec.onerror = e => reject(new Error(e.error === 'not-allowed' ? 'Microphone permission is off.' : 'Could not hear you. Try again.'));
    rec.onend = () => resolve('');
    rec.start();
  });
}
