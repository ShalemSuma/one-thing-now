// Gemini (Google AI Studio key): plan a brain-dump into tasks, split steps that feel too big, transcribe voice.
// Raw fetch because the app ships plain ES modules with no bundler. The key stays on the phone.
// Replies are constrained to a JSON schema, and everything that comes back is validated before use.
import { cleanPath } from './folders.js';
import { iso } from './dates.js';
import { REPEATS } from './recur.js';

const API = 'https://generativelanguage.googleapis.com/v1beta/models';
// Tried in order. When one is busy, rate-limited or retired, the next one answers instead.
export const MODEL_CHAIN = ['gemini-3.5-flash', 'gemini-flash-latest', 'gemini-3.5-flash-lite', 'gemini-flash-lite-latest'];
// Transcription and splitting one step are just as good on Flash-Lite, and several times faster when Flash is busy.
export const FAST_CHAIN = ['gemini-3.5-flash-lite', 'gemini-flash-lite-latest', 'gemini-3.5-flash', 'gemini-flash-latest'];
const TRY_NEXT = new Set([404, 429, 500, 502, 503, 504]);
// Per model. A model that times out is treated like a busy one: the next model in the chain is tried.
const TIMEOUT_MS = { text: 25000, audio: 60000 };
const LIMITS = { tasks: 20, steps: 12, minMin: 2, maxMin: 60, defMin: 15, title: 120, step: 200, tags: 3, input: 4000, transcript: 4000 };
const KINDS = ['work', 'life'];

const obj = properties => ({ type: 'object', required: Object.keys(properties), properties });
const STEP_SCHEMA = obj({ text: { type: 'string' }, minutes: { type: 'integer' } });
const PLAN_SCHEMA = obj({
  tasks: {
    type: 'array',
    items: obj({
      title: { type: 'string' },
      due: { type: 'string', description: 'YYYY-MM-DD, or empty string when no deadline was given' },
      time: { type: 'string', description: 'HH:MM 24-hour, or empty string' },
      kind: { type: 'string', enum: KINDS },
      stakes: { type: 'integer', enum: [1, 2, 3] },
      anxious: { type: 'boolean' },
      list: { type: 'string' },
      tags: { type: 'array', items: { type: 'string' } },
      repeat: { type: 'string', enum: Object.keys(REPEATS) },
      steps: { type: 'array', items: STEP_SCHEMA },
    }),
  },
});
const SPLIT_SCHEMA = obj({ steps: { type: 'array', items: STEP_SCHEMA } });
const TRANSCRIPT_SCHEMA = obj({ text: { type: 'string' } });

export function planPrompt(lists, today = new Date()) {
  const day = today.toLocaleDateString('en-GB', { weekday: 'long' });
  return `You plan tasks for one person in Sri Lanka who has ADHD. Today is ${day} ${iso(today)}.
Turn what they said (often spoken, rambling, or several tasks at once) into tasks.
- One task per separate item. If they name several books, people or courses, or say "3 separate courses", make one task each.
  Use the real names when you know them (the actual courses in a named specialization). If they name an author rather than a book, pick the author's best-known work.
- title: short, starts with a verb when natural.
- due: only when they gave or clearly implied a deadline ("by Friday", "next week" means next Friday). Otherwise "". Never invent one.
- time: only if they said a time, as HH:MM 24-hour. Otherwise "".
- kind: if they say a task is personal or for work, follow that. Otherwise "work" for job or business tasks, "life" for everything else.
- stakes, if it is late: 3 = serious (money, legal, boss, client, exam), 2 = noticeable, 1 = minor.
- anxious: true if it sounds stressful, dreaded or long avoided.
- list: one of their folders, written as a path with / (${lists.join(', ')}). Pick the most specific folder that fits; a short new top-level one only if none fits.
- tags: 0-${LIMITS.tags} single lowercase words. Include the organisation it is for, if they said one.
- repeat: "none" unless they said it repeats.
- steps: the task is marked done when its last step is done, so the steps must cover the whole thing, start to finish.
  - Quick errands (under about 20 minutes): no steps.
  - Medium tasks (up to about 3 hours): 3-8 steps of 5-30 minutes.
  - Every step is at most 60 minutes and its minutes must be realistic for its scope.
  - Big projects (a book, a course, a paper, building software): 6-${LIMITS.steps} steps that are work sessions of 30-60 minutes, each with a concrete scope (which chapters, which course week or assignment, which section). Group scope so it fits in ${LIMITS.steps} steps.
  - Use chapter, week and assignment numbers. Add a chapter or module title only when you are certain of it; a wrong title is worse than none.
  - To understand a thinker, read their key primary works (named), not only summaries.
  - Learning goals end with a step that produces something, such as writing the core arguments in your own words.
  - Every step starts with one concrete physical verb ("Open", "Read", "Write", "Watch"). The first step of any task with steps takes 2-5 minutes, such as opening the book or the course page.`;
}

const SPLIT_PROMPT = `You help a person with ADHD start. Split the step they are stuck on into 2-6 smaller steps of 2-20 minutes.
The smaller steps replace the original, so together they must cover all of it, to the end; their minutes should add up to roughly the original.
Each starts with one concrete physical verb. The first step must be tiny (2-3 minutes).`;
const TRANSCRIBE_PROMPT = `Transcribe this voice note word for word. The speaker is in Sri Lanka and is dictating tasks; it may include Sri Lankan names and places.
Leave out filler words (um, uh, er, like) and repeated words. Keep dates, times and numbers exactly as said. Do not add anything.
If there is no speech, return an empty text.`;

const clampMin = n => Math.min(LIMITS.maxMin, Math.max(LIMITS.minMin, Math.round(Number(n) || LIMITS.defMin)));
const cleanSteps = steps => (Array.isArray(steps) ? steps : [])
  .map(s => ({ text: String((s && s.text) || '').trim().slice(0, LIMITS.step), est: clampMin(s && s.minutes) }))
  .filter(s => s.text).slice(0, LIMITS.steps);

/** Validate the model's JSON (untrusted) into task fields the app understands. */
export function normalizePlan(raw) {
  const tasks = raw && Array.isArray(raw.tasks) ? raw.tasks : [];
  return tasks.slice(0, LIMITS.tasks).map(t => ({
    title: String(t.title || '').trim().slice(0, LIMITS.title),
    due: /^\d{4}-\d{2}-\d{2}$/.test(t.due || '') ? t.due : '',
    time: /^([01]\d|2[0-3]):[0-5]\d$/.test(t.time || '') ? t.time : '',
    kind: KINDS.includes(t.kind) ? t.kind : 'work',
    stakes: [1, 2, 3].includes(t.stakes) ? t.stakes : 2,
    anxious: t.anxious === true,
    list: cleanPath(t.list),
    tags: (Array.isArray(t.tags) ? t.tags : []).map(x => String(x).toLowerCase().replace(/[^\p{L}\p{N}_-]/gu, '')).filter(Boolean).slice(0, LIMITS.tags),
    repeat: Object.hasOwn(REPEATS, t.repeat) ? t.repeat : 'none',
    steps: cleanSteps(t.steps),
  })).filter(t => t.title);
}

export const normalizeSplit = raw => cleanSteps(raw && raw.steps);

export function requestBody(system, parts, schema, thinking = 'low') {
  return {
    systemInstruction: { parts: [{ text: system }] },
    contents: [{ role: 'user', parts }],
    generationConfig: { responseMimeType: 'application/json', responseJsonSchema: schema, thinkingConfig: { thinkingLevel: thinking } },
  };
}

function httpError(status, detail) {
  if (status === 400 && /api key|api_key/i.test(detail)) return 'Your Gemini key was rejected. Check it in Settings.';
  if (status === 401 || status === 403) return 'This Gemini key is not allowed to do that. Check it in Settings.';
  if (status === 429) return "You've hit Gemini's free limit for now. Try again in a minute.";
  if (status >= 500) return 'Gemini is busy right now. Try again shortly.';
  if (status === 404) return 'Gemini models changed. Update the app.';
  return `Gemini could not read that (${status}).`;
}

/** Pull the JSON answer out of a generateContent response, or throw a readable Error. */
export function readAnswer(d) {
  if (d && d.promptFeedback && d.promptFeedback.blockReason) throw new Error('Gemini would not answer that. Try wording it differently.');
  const c = d && Array.isArray(d.candidates) ? d.candidates[0] : null;
  if (!c) throw new Error('Gemini sent an empty reply. Try again.');
  if (c.finishReason === 'MAX_TOKENS') throw new Error('That was too long for one go. Split it into a few parts.');
  if (['SAFETY', 'PROHIBITED_CONTENT', 'BLOCKLIST', 'RECITATION', 'SPII'].includes(c.finishReason)) throw new Error('Gemini would not answer that. Try wording it differently.');
  const text = ((c.content && c.content.parts) || []).filter(p => p && !p.thought && typeof p.text === 'string').map(p => p.text).join('');
  try { return JSON.parse(text); } catch (e) { throw new Error('Gemini replied in an unexpected format. Try again.'); }
}

async function post(fetchFn, url, apiKey, body, timeoutMs) {
  const ctl = typeof AbortController === 'undefined' ? null : new AbortController();
  const timer = ctl && setTimeout(() => ctl.abort(), timeoutMs);
  try {
    return await fetchFn(url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey }, body: JSON.stringify(body), signal: ctl && ctl.signal });
  } catch (e) {
    if (e && e.name === 'AbortError') throw Object.assign(new Error('Gemini took too long. Try again.'), { timedOut: true });
    throw new Error('No internet connection.');
  } finally { if (timer) clearTimeout(timer); }
}

/** Call Gemini, moving down MODEL_CHAIN when a model is busy or out of free quota. */
export async function call({ apiKey, system, parts, schema, thinking = 'low', kind = 'text', models = MODEL_CHAIN, fetchFn = fetch }) {
  if (!apiKey) throw new Error('Add your Gemini key in Settings first.');
  let last = 0, lastDetail = '', timeout = null;
  const slow = new Set(); // model families that timed out; their aliases are as busy
  const family = m => (/lite/.test(m) ? 'lite' : 'full');
  for (const model of models) {
    if (slow.has(family(model))) continue;
    let res;
    try {
      res = await post(fetchFn, `${API}/${model}:generateContent`, apiKey, requestBody(system, parts, schema, thinking), TIMEOUT_MS[kind]);
    } catch (e) {
      if (!e.timedOut) throw e;
      console.error('Gemini timed out', model);
      timeout = e;
      slow.add(family(model));
      continue;
    }
    if (res.ok) return readAnswer(await res.json());
    let detail = '';
    try { detail = ((await res.json()).error || {}).message || ''; } catch (e) { /* body was not JSON */ }
    console.error('Gemini error', model, res.status, detail);
    last = res.status; lastDetail = detail;
    if (!TRY_NEXT.has(res.status)) break;
  }
  if (!last && timeout) throw timeout;
  throw new Error(httpError(last, lastDetail));
}

/** Brain-dump text in, array of planned task fields out. Throws Error with a readable message. */
export async function planTasks({ apiKey, lists = [], text, today = new Date(), models = MODEL_CHAIN, thinking = 'low', fetchFn = fetch }) {
  const raw = await call({ apiKey, system: planPrompt(lists, today), parts: [{ text: String(text).slice(0, LIMITS.input) }], schema: PLAN_SCHEMA, models, thinking, fetchFn });
  const tasks = normalizePlan(raw);
  if (!tasks.length) throw new Error('No task found in that. Try saying it differently.');
  return tasks;
}

/** One step that feels too big in, 2-4 smaller steps out. */
export async function splitStep({ apiKey, task, step, fetchFn = fetch }) {
  const text = `Task: ${task}\nStep that feels too big (${step.est || LIMITS.defMin} min): ${step.text}`;
  const steps = normalizeSplit(await call({ apiKey, system: SPLIT_PROMPT, parts: [{ text }], schema: SPLIT_SCHEMA, models: FAST_CHAIN, fetchFn }));
  if (steps.length < 2) throw new Error('Could not split that further.');
  return steps;
}

/**
 * Recorded audio (base64 + mime type) in, transcript out ('' when nothing was said).
 * `draft` is the live transcript, if any: a hint that helps with names, never copied blindly.
 */
export async function transcribe({ apiKey, audio, mime, draft = '', fetchFn = fetch }) {
  if (!audio) return '';
  const hint = String(draft).trim().slice(0, LIMITS.transcript);
  const ask = hint ? `Transcribe this voice note. A rough live transcript, which may mishear names, was: "${hint}"` : 'Transcribe this voice note.';
  const parts = [{ inlineData: { mimeType: String(mime || 'audio/webm').split(';')[0], data: audio } }, { text: ask }];
  const raw = await call({ apiKey, system: TRANSCRIBE_PROMPT, parts, schema: TRANSCRIPT_SCHEMA, thinking: 'minimal', kind: 'audio', models: FAST_CHAIN, fetchFn });
  return String((raw && raw.text) || '').trim().slice(0, LIMITS.transcript);
}

/** Check a key without using any quota (listing models is free). */
export async function testKey(apiKey, fetchFn = fetch) {
  if (!apiKey) throw new Error('Paste a key first.');
  let res;
  try { res = await fetchFn(`${API}?pageSize=1`, { headers: { 'x-goog-api-key': apiKey } }); } catch (e) { throw new Error('No internet connection.'); }
  if (!res.ok) throw new Error(res.status === 400 || res.status === 403 ? 'Your Gemini key was rejected. Check it in Settings.' : httpError(res.status, ''));
  return 'Key works.';
}
