// Claude API: turn a spoken or typed brain-dump into planned tasks, and split steps that feel too big.
// Raw fetch (not the SDK) because the app ships plain ES modules with no bundler.
// Replies are constrained to a JSON schema (structured outputs), so there is no text parsing to break.
import { iso } from './dates.js';
import { REPEATS } from './recur.js';

export const MODELS = {
  haiku: { id: 'claude-haiku-5-5', label: 'Haiku: fastest, about $0.001 per task' },
  sonnet: { id: 'claude-sonnet-5-5', label: 'Sonnet: smarter, about $0.01 per task' },
  opus: { id: 'claude-opus-5-5', label: 'Opus: smartest, about $0.03 per task' },
};
export const DEFAULT_MODEL = 'haiku';
const API_URL = 'https://api.anthropic.com/v1/messages';
const API_VERSION = '2026-10-21';
const FALLBACK_BETA = 'server-side-fallback-2026-07-01';
const MAX_TOKENS = 8000;
const LIMITS = { tasks: 10, steps: 12, minMin: 2, maxMin: 60, defMin: 15, title: 120, step: 200, tags: 3 };
const KINDS = ['work', 'life'];

const obj = (properties) => ({ type: 'object', additionalProperties: false, required: Object.keys(properties), properties });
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

export function planPrompt(lists, today = new Date()) {
  const day = today.toLocaleDateString('en-GB', { weekday: 'long' });
  return `You plan tasks for one person in Sri Lanka who has ADHD. Today is ${day} ${iso(today)}.
Turn what they said (often spoken, rambling, or several tasks at once) into tasks.
- title: short, starts with a verb when natural.
- due: only when they gave or clearly implied a deadline ("by Friday", "next week" means next Friday). Otherwise "". Never invent one.
- time: only if they said a time.
- kind: "work" for job, study or business tasks; "life" for everything else.
- stakes, if it is late: 3 = serious (money, legal, boss, client, exam), 2 = noticeable, 1 = minor.
- anxious: true if it sounds stressful, dreaded or long avoided.
- list: one of their lists (${lists.join(', ')}) or a short new one if clearly better.
- tags: 0-${LIMITS.tags} single lowercase words.
- repeat: only if they said it repeats.
- steps: for anything over about 20 minutes, 3-8 steps of 5-30 minutes, each starting with one concrete physical verb ("Open the spreadsheet", "Write the first two lines"). If anxious, the first step takes 2-3 minutes. Quick errands get no steps.`;
}

const clampMin = n => Math.min(LIMITS.maxMin, Math.max(LIMITS.minMin, Math.round(Number(n) || LIMITS.defMin)));
const cleanSteps = steps => (Array.isArray(steps) ? steps : [])
  .map(s => ({ text: String(s && s.text || '').trim().slice(0, LIMITS.step), est: clampMin(s && s.minutes) }))
  .filter(s => s.text).slice(0, LIMITS.steps);

/** Validate Claude's JSON (untrusted) into task fields the app understands. */
export function normalizePlan(raw) {
  const tasks = raw && Array.isArray(raw.tasks) ? raw.tasks : [];
  return tasks.slice(0, LIMITS.tasks).map(t => ({
    title: String(t.title || '').trim().slice(0, LIMITS.title),
    due: /^\d{4}-\d{2}-\d{2}$/.test(t.due || '') ? t.due : '',
    time: /^([01]\d|2[0-3]):[0-5]\d$/.test(t.time || '') ? t.time : '',
    kind: KINDS.includes(t.kind) ? t.kind : 'work',
    stakes: [1, 2, 3].includes(t.stakes) ? t.stakes : 2,
    anxious: t.anxious === true,
    list: String(t.list || '').trim().slice(0, 60),
    tags: (Array.isArray(t.tags) ? t.tags : []).map(x => String(x).toLowerCase().replace(/[^\p{L}\p{N}_-]/gu, '')).filter(Boolean).slice(0, LIMITS.tags),
    repeat: Object.hasOwn(REPEATS, t.repeat) ? t.repeat : 'none',
    steps: cleanSteps(t.steps),
  })).filter(t => t.title);
}

export const normalizeSplit = raw => cleanSteps(raw && raw.steps);

function requestBody(modelKey, system, userText, schema) {
  const key = MODELS[modelKey] ? modelKey : DEFAULT_MODEL;
  const body = {
    model: MODELS[key].id, max_tokens: MAX_TOKENS, system,
    output_config: { effort: 'low', format: { type: 'json_schema', schema } },
    messages: [{ role: 'user', content: userText }],
  };
  // Sonnet and Opus can decline on safety grounds; let the API retry on a fallback model instead.
  return key === 'haiku' ? { body, beta: null } : { body: { ...body, fallbacks: 'default' }, beta: FALLBACK_BETA };
}

const ERRORS = { 400: 'Claude could not read that request.', 401: 'Your API key was rejected. Check it in Settings.', 402: 'Your Anthropic account is out of credit.', 403: 'This API key is not allowed to do that.', 429: 'Too many requests. Wait a minute and try again.' };

async function call(apiKey, modelKey, system, userText, schema, fetchFn) {
  if (!apiKey) throw new Error('Add your Claude API key in Settings first.');
  const { body, beta } = requestBody(modelKey, system, userText, schema);
  const headers = { 'content-type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': API_VERSION, 'anthropic-dangerous-direct-browser-access': 'true', ...(beta ? { 'anthropic-beta': beta } : {}) };
  let res;
  try { res = await fetchFn(API_URL, { method: 'POST', headers, body: JSON.stringify(body) }); } catch (e) { throw new Error('No internet connection.'); }
  if (!res.ok) {
    let detail = '';
    try { detail = ((await res.json()).error || {}).message || ''; } catch (e) { /* body was not JSON */ }
    console.error('Claude API error', res.status, detail);
    throw new Error(ERRORS[res.status] || (res.status >= 500 ? 'Claude is busy right now. Try again shortly.' : `Claude API error (${res.status}).`));
  }
  const msg = await res.json();
  if (msg.stop_reason === 'refusal') throw new Error('Claude declined this one. Try wording it differently.');
  if (msg.stop_reason === 'max_tokens') throw new Error('That was too long for one go. Split it into a few parts.');
  const text = (msg.content || []).filter(b => b.type === 'text').map(b => b.text).join('');
  try { return JSON.parse(text); } catch (e) { throw new Error('Claude replied in an unexpected format. Try again.'); }
}

/** Brain-dump text in, array of planned task fields out. Throws Error with a readable message. */
export async function planTasks({ apiKey, model, lists = [], text, today = new Date(), fetchFn = fetch }) {
  const raw = await call(apiKey, model, planPrompt(lists, today), String(text).slice(0, 4000), PLAN_SCHEMA, fetchFn);
  const tasks = normalizePlan(raw);
  if (!tasks.length) throw new Error('Claude found no task in that. Try saying it differently.');
  return tasks;
}

/** One step that feels too big in, 2-4 smaller steps out. */
export async function splitStep({ apiKey, model, task, step, fetchFn = fetch }) {
  const system = 'You help a person with ADHD start. Split the step they are stuck on into 2-4 smaller steps of 2-15 minutes. Each starts with one concrete physical verb. The first step must be tiny (2-3 minutes).';
  const steps = normalizeSplit(await call(apiKey, model, system, `Task: ${task}\nStep that feels too big (${step.est || LIMITS.defMin} min): ${step.text}`, SPLIT_SCHEMA, fetchFn));
  if (steps.length < 2) throw new Error('Claude could not split that further.');
  return steps;
}

/** Check a key without spending anything (the models list is free). */
export async function testKey(apiKey, fetchFn = fetch) {
  if (!apiKey) throw new Error('Paste a key first.');
  let res;
  try {
    res = await fetchFn('https://api.anthropic.com/v1/models?limit=1', { headers: { 'x-api-key': apiKey, 'anthropic-version': API_VERSION, 'anthropic-dangerous-direct-browser-access': 'true' } });
  } catch (e) { throw new Error('No internet connection.'); }
  if (!res.ok) throw new Error(ERRORS[res.status] || `Claude API error (${res.status}).`);
  return 'Key works.';
}

/* ---------- Round trip through the Claude app (uses the person's own subscription) ---------- */
const MARKER = 'onethingnow';
const EXAMPLE = `{"${MARKER}":1,"tasks":[{"title":"Send the Q4 report","due":"2026-12-05","time":"","kind":"work","stakes":3,"anxious":true,"list":"Work","tags":["report"],"repeat":"none","steps":[{"text":"Open last quarter's report","minutes":3},{"text":"Update the numbers table","minutes":20}]}]}`;

/** The message handed to the Claude app. Claude's reply is copied back and read by parsePlanText. */
export function roundTripPrompt(lists, text, today = new Date()) {
  return `${planPrompt(lists, today)}
- due/time: use "" when not given. repeat: one of ${Object.keys(REPEATS).join(', ')}.

Reply with ONLY one JSON code block in exactly this shape (keep "${MARKER}":1), no other text:
\`\`\`json
${EXAMPLE}
\`\`\`

What I need to do:
${String(text).slice(0, 4000)}`;
}

/** Find a plan in copied text (Claude's reply, with or without code fences). Returns tasks or null. */
export function parsePlanText(text) {
  const s = String(text || '');
  if (!s.includes('"tasks"')) return null;
  const fenced = s.match(/```(?:json)?\s*([\s\S]*?)```/);
  const body = fenced ? fenced[1] : s.slice(s.indexOf('{'), s.lastIndexOf('}') + 1);
  try {
    const tasks = normalizePlan(JSON.parse(body.replace(/[“”]/g, '"')));
    return tasks.length ? tasks : null;
  } catch (e) {
    return null;
  }
}
