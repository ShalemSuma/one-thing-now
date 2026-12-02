// Voice input. With a Gemini key: record in the app and let Gemini transcribe (much better than the
// phone's recogniser). Without one: fall back to Android's speech popup, or Web Speech in Chrome.
import { plugin } from './native.js';

export const MAX_RECORD_MS = 120000;
const MIN_RECORD_MS = 600;
const MIME_PREFS = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4'];

let session = null; // { mr, stream, stopped: Promise<Blob>, startedAt, timer }

export const canRecord = () => typeof navigator !== 'undefined' && !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia) && typeof MediaRecorder !== 'undefined';
export const isRecording = () => !!session;

function releaseMic(s) {
  clearTimeout(s.timer);
  s.stream.getTracks().forEach(t => t.stop());
}

/** Start recording. `onLimit` fires if it runs past MAX_RECORD_MS, so the caller can stop it. */
export async function startRecording(onLimit) {
  if (session) return;
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  } catch (e) {
    console.error('microphone failed', e);
    throw new Error(e && e.name === 'NotAllowedError' ? 'Microphone permission is off. Allow it in Android settings, or type instead.' : 'Could not start the microphone.');
  }
  const mime = MIME_PREFS.find(t => MediaRecorder.isTypeSupported(t)) || '';
  const mr = new MediaRecorder(stream, mime ? { mimeType: mime, audioBitsPerSecond: 32000 } : undefined);
  const chunks = [];
  mr.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
  const stopped = new Promise(resolve => { mr.onstop = () => resolve(new Blob(chunks, { type: mr.mimeType || mime || 'audio/webm' })); });
  mr.start(1000);
  session = { mr, stream, stopped, startedAt: Date.now(), timer: setTimeout(() => onLimit && onLimit(), MAX_RECORD_MS) };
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
