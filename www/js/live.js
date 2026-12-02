// Live transcription with Gemini's Live API: words appear in the box while the person is still speaking.
// Browsers cannot set headers on a WebSocket, so the key goes in the URL (over TLS, to Google only).
const URL_BASE = 'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent';
export const LIVE_MODEL = 'gemini-3.5-transcribe-live';
const LIMITS = { vocab: 30, word: 60, text: 4000 };
const FINISH = { quietMs: 1200, maxMs: 3500 };

export const emptyLive = () => ({ finals: [], interim: '' });

const textOf = x => (x && typeof x.text === 'string' ? x.text.trim() : null);

/** Fold one server message into { finals, interim }. Interim text is the whole sentence so far, not a delta. */
export function reduceLive(state, msg) {
  const sc = msg && msg.serverContent;
  if (!sc) return state;
  const fin = textOf(sc.inputTranscription);
  if (fin !== null) return { finals: fin ? [...state.finals, fin] : state.finals, interim: '' };
  const mid = textOf(sc.interimInputTranscription);
  return mid !== null ? { ...state, interim: mid } : state;
}

export const liveText = s => [...s.finals, s.interim].filter(Boolean).join(' ').slice(0, LIMITS.text);

export const setupMessage = (vocab = []) => ({
  setup: {
    model: `models/${LIVE_MODEL}`,
    inputAudioTranscription: { customVocabulary: vocab.map(w => String(w).trim()).filter(w => w && w.length <= LIMITS.word).slice(0, LIMITS.vocab) },
  },
});

export const audioMessage = (data, rate) => ({ realtimeInput: { audio: { data, mimeType: `audio/pcm;rate=${rate}` } } });

export function pcmToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

/**
 * Open a live session. `send(pcmBuffer)` streams 16-bit PCM; `finish()` resolves { ok, text }.
 * ok=false means the connection failed, so the caller should fall back to transcribing the recording.
 */
export function openLive({ apiKey, rate, vocab = [], onText = () => {}, onFail = () => {}, WS = globalThis.WebSocket }) {
  let state = emptyLive(), ready = false, failed = !apiKey || !WS, ending = false, queue = [], poke = null, sent = 0, heard = 0;
  const ws = failed ? null : new WS(`${URL_BASE}?key=${encodeURIComponent(apiKey)}`);
  const push = m => { try { ws.send(JSON.stringify(m)); } catch (e) { fail(e); } };
  const fail = why => {
    if (!failed) { console.error('live transcription stopped', why); if (!ending) onFail(String(why && why.message ? why.message : why)); }
    failed = true; queue = [];
    if (poke) poke();
  };
  if (ws) {
    ws.onopen = () => push(setupMessage(vocab));
    ws.onmessage = async e => {
      let m;
      try { m = JSON.parse(typeof e.data === 'string' ? e.data : await e.data.text()); } catch (err) { return fail(err); }
      if (m.setupComplete) {
        ready = true;
        queue.forEach(push); queue = [];
        if (ending) push({ realtimeInput: { audioStreamEnd: true } });
        return;
      }
      heard += 1;
      const next = reduceLive(state, m);
      if (next !== state) { state = next; onText(liveText(state)); }
      if (poke) poke();
    };
    ws.onerror = () => fail('could not connect to Gemini Live');
    ws.onclose = e => { if (!ending || e.code !== 1000) fail(`Gemini Live closed (${e.code}${e.reason ? ': ' + String(e.reason).slice(0, 120) : ''})`); };
  }

  const send = buffer => {
    if (failed || ending) return;
    sent += 1;
    const m = audioMessage(pcmToBase64(buffer), rate);
    if (ready) push(m); else queue.push(m);
  };

  const close = () => { try { if (ws) ws.close(1000); } catch (e) { /* already closed */ } };

  const finish = ({ quietMs, maxMs } = FINISH) => new Promise(resolve => {
    let quiet = null, cap = null;
    const done = () => { clearTimeout(quiet); clearTimeout(cap); poke = null; close(); resolve({ ok: !failed, text: liveText(state) }); };
    if (failed) return done();
    ending = true;
    if (ready) push({ realtimeInput: { audioStreamEnd: true } });
    cap = setTimeout(done, maxMs);
    // Settle once the last sentence is final and nothing new has arrived for a moment.
    poke = () => {
      clearTimeout(quiet);
      if (failed) return done();
      if (!state.interim) quiet = setTimeout(done, quietMs);
    };
    poke();
  });

  const cancel = () => { ending = true; failed = true; queue = []; close(); };
  /** For diagnosing a silent live view on a phone. */
  const status = () => ({ ready, failed, chunks: sent, replies: heard, text: liveText(state) });
  return { send, finish, cancel, status };
}
