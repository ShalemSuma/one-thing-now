import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reduceLive, liveText, emptyLive, setupMessage, audioMessage, pcmToBase64, openLive, LIVE_MODEL } from '../www/js/live.js';

const interim = text => ({ serverContent: { interimInputTranscription: { text } } });
const final = text => ({ serverContent: { inputTranscription: { text } } });

test('interim text grows, a final locks the sentence in and starts a new one', () => {
  let s = emptyLive();
  s = reduceLive(s, interim('Um, call'));
  s = reduceLive(s, interim('Um, call Nimal'));
  assert.equal(liveText(s), 'Um, call Nimal');
  s = reduceLive(s, final('Call Nimal.'));
  assert.deepEqual(s, { finals: ['Call Nimal.'], interim: '' });
  s = reduceLive(s, interim('Then groceries'));
  assert.equal(liveText(s), 'Call Nimal. Then groceries');
});

test('unrelated or malformed messages leave the state untouched', () => {
  const s = { finals: ['a'], interim: 'b' };
  for (const m of [null, {}, { setupComplete: {} }, { serverContent: { generationComplete: true } }, { serverContent: { inputTranscription: { text: 5 } } }]) {
    assert.equal(reduceLive(s, m), s);
  }
  assert.deepEqual(reduceLive(s, final('  ')), { finals: ['a'], interim: '' });
});

test('setup asks the transcription model for input transcription with vocabulary', () => {
  const m = setupMessage(['Work', ' Kandy ', '', 'x'.repeat(200)]);
  assert.equal(m.setup.model, `models/${LIVE_MODEL}`);
  assert.deepEqual(m.setup.inputAudioTranscription.customVocabulary, ['Work', 'Kandy']);
  assert.deepEqual(audioMessage('QUJD', 16000), { realtimeInput: { audio: { data: 'QUJD', mimeType: 'audio/pcm;rate=16000' } } });
});

test('pcmToBase64 encodes little-endian bytes', () => {
  assert.equal(pcmToBase64(new Int16Array([1, -1]).buffer), Buffer.from([1, 0, 255, 255]).toString('base64'));
});

class FakeWS {
  static last;
  constructor(url) { this.url = url; this.sent = []; this.closed = false; FakeWS.last = this; }
  send(x) { this.sent.push(JSON.parse(x)); }
  close() { this.closed = true; }
  emit(m) { this.onmessage({ data: JSON.stringify(m) }); }
}

test('audio waits for setup, text streams out, finish returns the transcript', async () => {
  const seen = [];
  const live = openLive({ apiKey: 'k y', rate: 16000, onText: t => seen.push(t), WS: FakeWS });
  const ws = FakeWS.last;
  assert.ok(ws.url.endsWith('?key=k%20y'));
  live.send(new Int16Array([1]).buffer);
  ws.onopen();
  assert.equal(ws.sent.length, 1); // only setup so far
  ws.emit({ setupComplete: {} });
  assert.ok(ws.sent[1].realtimeInput.audio);
  ws.emit(interim('Book the'));
  const done = live.finish({ quietMs: 10, maxMs: 500 });
  assert.deepEqual(ws.sent.at(-1), { realtimeInput: { audioStreamEnd: true } });
  ws.emit(final('Book the dentist.'));
  assert.deepEqual(await done, { ok: true, text: 'Book the dentist.' });
  assert.deepEqual(seen, ['Book the', 'Book the dentist.']);
  assert.ok(ws.closed);
});

test('a dropped connection reports not ok so the caller can fall back', async () => {
  const live = openLive({ apiKey: 'k', rate: 16000, WS: FakeWS });
  FakeWS.last.onclose({ code: 1008, reason: 'quota' });
  assert.deepEqual(await live.finish({ quietMs: 10, maxMs: 50 }), { ok: false, text: '' });
  assert.deepEqual(await openLive({ apiKey: '', WS: FakeWS }).finish(), { ok: false, text: '' });
});

test('finish keeps an unfinished sentence when no final arrives', async () => {
  const live = openLive({ apiKey: 'k', rate: 16000, WS: FakeWS });
  const ws = FakeWS.last;
  ws.onopen(); ws.emit({ setupComplete: {} }); ws.emit(interim('pick up rice'));
  assert.deepEqual(await live.finish({ quietMs: 10, maxMs: 60 }), { ok: true, text: 'pick up rice' });
});

test('a connection failure is reported once with its reason; status counts traffic', async () => {
  const reasons = [];
  const live = openLive({ apiKey: 'k', rate: 16000, onFail: r => reasons.push(r), WS: FakeWS });
  const ws = FakeWS.last;
  live.send(new Int16Array([1]).buffer);
  assert.deepEqual(live.status(), { ready: false, failed: false, chunks: 1, replies: 0, text: '' });
  ws.onclose({ code: 1008, reason: 'Quota exceeded' });
  ws.onerror();
  assert.deepEqual(reasons, ['Gemini Live closed (1008: Quota exceeded)']);
  assert.equal(live.status().failed, true);
});

test('closing normally after finish is not reported as a failure', async () => {
  const reasons = [];
  const live = openLive({ apiKey: 'k', rate: 16000, onFail: r => reasons.push(r), WS: FakeWS });
  const ws = FakeWS.last;
  ws.onopen(); ws.emit({ setupComplete: {} });
  const done = live.finish({ quietMs: 5, maxMs: 30 });
  ws.onclose({ code: 1000 });
  await done;
  assert.deepEqual(reasons, []);
});
