// Speech to text: native Android recogniser on the phone, Web Speech in Chrome.
import { plugin } from './native.js';

export async function voiceAvailable() {
  const sr = plugin('SpeechRecognition');
  if (sr) { try { return (await sr.available()).available; } catch (e) { return false; } }
  return !!(window.SpeechRecognition || window.webkitSpeechRecognition);
}

/** Resolves with the spoken text ('' if nothing heard). Rejects with a readable Error. */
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
