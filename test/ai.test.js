import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planTasks, splitStep, transcribe, testKey, normalizePlan, planPrompt, readAnswer, MODEL_CHAIN, FAST_CHAIN } from '../www/js/ai.js';

const answer = obj => ({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: 'thinking…', thought: true }, { text: JSON.stringify(obj) }] } }] });
const ok = obj => async () => ({ ok: true, status: 200, json: async () => answer(obj) });
const fail = (status, message = '') => ({ ok: false, status, json: async () => ({ error: { message } }) });
const TASK = { title: 'Pay rent', due: '2026-12-05', time: '17:00', kind: 'life', stakes: 3, anxious: false, list: 'Personal', tags: [], repeat: 'monthly', steps: [] };

test('normalizePlan cleans untrusted fields', () => {
  const [t] = normalizePlan({ tasks: [{ title: '  File taxes ', due: 'friday', time: '25:00', kind: 'x', stakes: 7, anxious: 'yes', list: 'Work', tags: ['Money!', 'a', 'b', 'c'], repeat: 'hourly', steps: [{ text: 'Open portal', minutes: 1 }, { text: '', minutes: 5 }, { text: 'Fill form', minutes: 500 }] }, { title: '' }] });
  assert.deepEqual(t, { title: 'File taxes', due: '', time: '', kind: 'work', stakes: 2, anxious: false, list: 'Work', tags: ['money', 'a', 'b'], repeat: 'none', steps: [{ text: 'Open portal', est: 2 }, { text: 'Fill form', est: 60 }] });
  assert.deepEqual(normalizePlan(null), []);
});

test('planTasks sends a schema-constrained request with the key in a header', async () => {
  let sent;
  const fetchFn = async (url, init) => { sent = { url, init }; return ok({ tasks: [TASK] })(); };
  const tasks = await planTasks({ apiKey: 'k', lists: ['Inbox', 'Work'], text: 'pay rent friday', fetchFn });
  assert.equal(tasks[0].repeat, 'monthly');
  assert.equal(sent.url, `https://generativelanguage.googleapis.com/v1beta/models/${MODEL_CHAIN[0]}:generateContent`);
  assert.equal(sent.init.headers['x-goog-api-key'], 'k');
  assert.ok(!sent.url.includes('key='));
  const body = JSON.parse(sent.init.body);
  assert.equal(body.generationConfig.responseMimeType, 'application/json');
  assert.equal(body.generationConfig.responseJsonSchema.properties.tasks.type, 'array');
  assert.match(body.systemInstruction.parts[0].text, /ADHD/);
  assert.equal(body.contents[0].parts[0].text, 'pay rent friday');
});

test('a busy or rate-limited model falls through to the next one', async () => {
  const tried = [];
  const fetchFn = async url => { tried.push(url.split('/').pop()); return tried.length < 3 ? fail(tried.length === 1 ? 503 : 429) : ok({ tasks: [TASK] })(); };
  const tasks = await planTasks({ apiKey: 'k', text: 'x', fetchFn });
  assert.equal(tasks.length, 1);
  assert.deepEqual(tried, MODEL_CHAIN.slice(0, 3).map(m => `${m}:generateContent`));
});

test('readable errors', async () => {
  await assert.rejects(planTasks({ apiKey: '', text: 'x' }), /Gemini key in Settings/);
  await assert.rejects(planTasks({ apiKey: 'k', text: 'x', fetchFn: async () => { throw new Error('net'); } }), /internet/);
  await assert.rejects(planTasks({ apiKey: 'k', text: 'x', fetchFn: async () => fail(400, 'API key not valid. Please pass a valid API key.') }), /rejected/);
  await assert.rejects(planTasks({ apiKey: 'k', text: 'x', fetchFn: async () => fail(429) }), /free limit/);
  await assert.rejects(planTasks({ apiKey: 'k', text: 'x', fetchFn: async () => fail(503) }), /busy/);
  await assert.rejects(planTasks({ apiKey: 'k', text: 'x', fetchFn: ok({ tasks: [] }) }), /No task/);
  const abort = Object.assign(new Error('aborted'), { name: 'AbortError' });
  await assert.rejects(planTasks({ apiKey: 'k', text: 'x', fetchFn: async () => { throw abort; } }), /too long/);
});

test('a model that times out hands over to the next one', async () => {
  const abort = Object.assign(new Error('aborted'), { name: 'AbortError' });
  const tried = [];
  const fetchFn = async url => { tried.push(url.split('/').pop()); if (tried.length === 1) throw abort; return ok({ tasks: [TASK] })(); };
  assert.equal((await planTasks({ apiKey: 'k', text: 'x', fetchFn })).length, 1);
  assert.deepEqual(tried, [MODEL_CHAIN[0], MODEL_CHAIN[2]].map(m => `${m}:generateContent`)); // skips the busy alias
});

test('a non-retryable error stops at the first model', async () => {
  let calls = 0;
  await assert.rejects(planTasks({ apiKey: 'k', text: 'x', fetchFn: async () => { calls += 1; return fail(403); } }), /not allowed/);
  assert.equal(calls, 1);
});

test('readAnswer handles blocks, truncation and bad JSON', () => {
  assert.throws(() => readAnswer({ promptFeedback: { blockReason: 'SAFETY' } }), /would not answer/);
  assert.throws(() => readAnswer({ candidates: [{ finishReason: 'SAFETY', content: { parts: [] } }] }), /would not answer/);
  assert.throws(() => readAnswer({ candidates: [{ finishReason: 'MAX_TOKENS', content: { parts: [] } }] }), /too long/);
  assert.throws(() => readAnswer({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: 'nope' }] } }] }), /unexpected/);
  assert.throws(() => readAnswer({}), /empty/);
  assert.deepEqual(readAnswer(answer({ a: 1 })), { a: 1 });
});

test('splitStep', async () => {
  const steps = await splitStep({ apiKey: 'k', task: 'Report', step: { text: 'Write it', est: 30 }, fetchFn: ok({ steps: [{ text: 'Open doc', minutes: 2 }, { text: 'Write intro', minutes: 10 }] }) });
  assert.deepEqual(steps, [{ text: 'Open doc', est: 2 }, { text: 'Write intro', est: 10 }]);
  await assert.rejects(splitStep({ apiKey: 'k', task: 'R', step: { text: 'W' }, fetchFn: ok({ steps: [{ text: 'one', minutes: 5 }] }) }), /Could not split/);
});

test('transcribe sends the audio inline and returns trimmed text', async () => {
  let body, url;
  const text = await transcribe({ apiKey: 'k', audio: 'QUJD', mime: 'audio/webm;codecs=opus', fetchFn: async (u, init) => { url = u; body = JSON.parse(init.body); return ok({ text: '  book the dentist  ' })(); } });
  assert.equal(text, 'book the dentist');
  assert.ok(url.includes(`/${FAST_CHAIN[0]}:`));
  assert.deepEqual(body.contents[0].parts[0], { inlineData: { mimeType: 'audio/webm', data: 'QUJD' } });
  assert.equal(body.generationConfig.thinkingConfig.thinkingLevel, 'minimal');
  assert.equal(body.contents[0].parts[1].text, 'Transcribe this voice note.');
  await transcribe({ apiKey: 'k', audio: 'QUJD', mime: 'audio/wav', draft: ' call Nymal ', fetchFn: async (u, init) => { body = JSON.parse(init.body); return ok({ text: 'x' })(); } });
  assert.match(body.contents[0].parts[1].text, /live transcript.*"call Nymal"/);
  assert.equal(body.contents[0].parts[0].inlineData.mimeType, 'audio/wav');
  assert.equal(await transcribe({ apiKey: 'k', audio: '' }), '');
});

test('prompt has date and lists, and the rules learned from a real brain-dump', () => {
  const p = planPrompt(['Inbox', 'Uni'], new Date(2026, 11, 2));
  assert.match(p, /Wednesday 2026-12-02[\s\S]*Inbox, Uni/);
  assert.match(p, /One task per separate item/);
  assert.match(p, /cover the whole thing/);
  assert.match(p, /personal or for work, follow that/);
});

test('a brain-dump of many items is not cut off at ten', () => {
  const many = Array.from({ length: 14 }, (_, i) => ({ ...TASK, title: `Task ${i}` }));
  assert.equal(normalizePlan({ tasks: many }).length, 14);
});

test('testKey', async () => {
  let headers;
  assert.equal(await testKey('k', async (u, init) => { headers = init.headers; return { ok: true }; }), 'Key works.');
  assert.equal(headers['x-goog-api-key'], 'k');
  await assert.rejects(testKey('k', async () => ({ ok: false, status: 400 })), /rejected/);
  await assert.rejects(testKey(''), /Paste/);
});
