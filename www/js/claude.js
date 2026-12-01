// Two ways to get a step breakdown from Claude:
//  1. Free: open the Claude app with a prompt, paste the reply back (uses the subscription).
//  2. Optional: direct API call with the user's own key.
import { iso } from './dates.js';

export const API_MODEL = 'claude-haiku-5-5';
const API_URL = 'https://api.anthropic.com/v1/messages';
const MAX_STEP_MIN = 60, MIN_STEP_MIN = 2, DEFAULT_STEP_MIN = 15;

export function buildPrompt(text, today = new Date()) {
  return `Today is ${iso(today)}. I live in Sri Lanka and have ADHD. Turn this task into a plan.
Rules: 5-30 minute steps, each starting with ONE concrete verb ("Open the file", "Write the first paragraph"). If it sounds stressful, write ANXIOUS: yes and make the first step 2-3 minutes. KIND is work for job tasks, else life. STAKES: 3 serious if late (money, legal, boss, client), 2 noticeable, 1 minor.
Reply in EXACTLY this format, nothing else:
TITLE: short name
DUE: YYYY-MM-DD (or none)
KIND: work
STAKES: 2
ANXIOUS: no
- 5 | Open the folder
- 20 | Write the first paragraph

Task: ${text}`;
}

export const claudeAppUrl = prompt => `https://claude.ai/new?q=${encodeURIComponent(prompt)}`;

const clampEst = n => Math.min(MAX_STEP_MIN, Math.max(MIN_STEP_MIN, Math.round(Number(n) || DEFAULT_STEP_MIN)));

/** Tolerant parser for the reply format. Unknown lines are ignored. */
export function parseReply(reply) {
  const out = { title: '', due: '', kind: '', stakes: 0, anxious: false, steps: [] };
  for (const raw of String(reply || '').split('\n')) {
    const line = raw.replace(/\*\*/g, '').trim();
    let m;
    if ((m = line.match(/^title:\s*(.+)$/i))) out.title = m[1].trim().slice(0, 120);
    else if ((m = line.match(/^due:\s*(\d{4}-\d{2}-\d{2})/i))) out.due = m[1];
    else if ((m = line.match(/^kind:\s*(work|life)/i))) out.kind = m[1].toLowerCase();
    else if ((m = line.match(/^stakes:\s*([123])/i))) out.stakes = Number(m[1]);
    else if ((m = line.match(/^anxious:\s*(yes|no|true|false)/i))) out.anxious = /yes|true/i.test(m[1]);
    else if ((m = line.match(/^(?:[-*•]|\d+[.)])\s*(?:(\d{1,3})\s*(?:min|m)?\s*[|:–-]\s*)?(.+)$/i))) {
      const text = m[2].replace(/\(\s*\d+\s*min\s*\)$/i, '').trim();
      const tail = m[2].match(/\((\d+)\s*min\)$/i);
      if (text) out.steps.push({ text: text.slice(0, 200), est: clampEst(m[1] || (tail && tail[1])) });
    }
  }
  return out;
}

/** Direct API call. Throws Error with a user-readable message. */
export async function askApi(key, text, fetchFn = fetch) {
  if (!key) throw new Error('No API key set.');
  let res;
  try {
    res = await fetchFn(API_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
      body: JSON.stringify({ model: API_MODEL, max_tokens: 800, messages: [{ role: 'user', content: buildPrompt(text) }] }),
    });
  } catch (e) {
    throw new Error('No internet connection.');
  }
  if (res.status === 401) throw new Error('API key was rejected.');
  if (!res.ok) throw new Error(`Claude API error (${res.status}).`);
  const body = await res.json();
  const reply = (body.content || []).filter(b => b.type === 'text').map(b => b.text).join('\n');
  return parseReply(reply);
}
