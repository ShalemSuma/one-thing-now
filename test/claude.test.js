import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planTasks, splitStep, normalizePlan, planPrompt, MODELS } from '../www/js/claude.js';

const reply = obj => async (url, init) => ({ ok: true, status: 200, json: async () => ({ stop_reason: 'end_turn', content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: JSON.stringify(obj) }], _init: init }) });

test('normalizePlan cleans untrusted fields', () => {
  const [t] = normalizePlan({ tasks: [{ title: '  File taxes ', due: 'friday', time: '25:00', kind: 'x', stakes: 7, anxious: 'yes', list: 'Work', tags: ['Money!', 'a', 'b', 'c'], repeat: 'hourly', steps: [{ text: 'Open portal', minutes: 1 }, { text: '', minutes: 5 }, { text: 'Fill form', minutes: 500 }] }, { title: '' }] });
  assert.deepEqual(t, { title: 'File taxes', due: '', time: '', kind: 'work', stakes: 2, anxious: false, list: 'Work', tags: ['money', 'a', 'b'], repeat: 'none', steps: [{ text: 'Open portal', est: 2 }, { text: 'Fill form', est: 60 }] });
  assert.deepEqual(normalizePlan(null), []);
});

test('planTasks sends a schema-constrained request and returns tasks', async () => {
  let sent;
  const fetchFn = async (url, init) => { sent = { url, init }; return reply({ tasks: [{ title: 'Pay rent', due: '2026-12-05', time: '17:00', kind: 'life', stakes: 3, anxious: false, list: 'Personal', tags: [], repeat: 'monthly', steps: [] }] })(); };
  const tasks = await planTasks({ apiKey: 'k', model: 'haiku', lists: ['Inbox', 'Work'], text: 'pay rent friday', fetchFn });
  assert.equal(tasks[0].repeat, 'monthly');
  const body = JSON.parse(sent.init.body);
  assert.equal(body.model, MODELS.haiku.id);
  assert.equal(body.output_config.format.type, 'json_schema');
  assert.equal(sent.init.headers['anthropic-beta'], undefined);
  assert.equal(body.fallbacks, undefined);
});

test('sonnet and opus opt into refusal fallbacks', async () => {
  let sent;
  await planTasks({ apiKey: 'k', model: 'opus', text: 'x', fetchFn: async (u, init) => { sent = init; return reply({ tasks: [{ title: 'X', due: '', time: '', kind: 'work', stakes: 2, anxious: false, list: '', tags: [], repeat: 'none', steps: [] }] })(); } });
  assert.equal(JSON.parse(sent.body).fallbacks, 'default');
  assert.match(sent.headers['anthropic-beta'], /server-side-fallback/);
});

test('readable errors', async () => {
  await assert.rejects(planTasks({ apiKey: '', text: 'x' }), /API key in Settings/);
  await assert.rejects(planTasks({ apiKey: 'k', text: 'x', fetchFn: async () => { throw new Error('net'); } }), /internet/);
  await assert.rejects(planTasks({ apiKey: 'k', text: 'x', fetchFn: async () => ({ ok: false, status: 401, json: async () => ({}) }) }), /rejected/);
  await assert.rejects(planTasks({ apiKey: 'k', text: 'x', fetchFn: async () => ({ ok: false, status: 529, json: async () => { throw new Error(); } }) }), /busy/);
  await assert.rejects(planTasks({ apiKey: 'k', text: 'x', fetchFn: async () => ({ ok: true, json: async () => ({ stop_reason: 'refusal', content: [] }) }) }), /declined/);
  await assert.rejects(planTasks({ apiKey: 'k', text: 'x', fetchFn: async () => ({ ok: true, json: async () => ({ stop_reason: 'end_turn', content: [{ type: 'text', text: 'nope' }] }) }) }), /unexpected/);
  await assert.rejects(planTasks({ apiKey: 'k', text: 'x', fetchFn: reply({ tasks: [] }) }), /no task/);
});

test('splitStep', async () => {
  const steps = await splitStep({ apiKey: 'k', task: 'Report', step: { text: 'Write it', est: 30 }, fetchFn: reply({ steps: [{ text: 'Open doc', minutes: 2 }, { text: 'Write intro', minutes: 10 }] }) });
  assert.deepEqual(steps, [{ text: 'Open doc', est: 2 }, { text: 'Write intro', est: 10 }]);
  await assert.rejects(splitStep({ apiKey: 'k', task: 'R', step: { text: 'W' }, fetchFn: reply({ steps: [{ text: 'one', minutes: 5 }] }) }), /could not split/);
});

test('prompt has date and lists', () => {
  assert.match(planPrompt(['Inbox', 'Uni'], new Date(2026, 11, 2)), /Wednesday 2026-12-02[\s\S]*Inbox, Uni/);
});

test('testKey', async () => {
  const { testKey } = await import('../www/js/claude.js');
  assert.equal(await testKey('k', async () => ({ ok: true })), 'Key works.');
  await assert.rejects(testKey('k', async () => ({ ok: false, status: 401 })), /rejected/);
  await assert.rejects(testKey(''), /Paste/);
});

test('round trip: prompt carries the request and the reply parses back', async () => {
  const { roundTripPrompt, parsePlanText } = await import('../www/js/claude.js');
  const p = roundTripPrompt(['Inbox', 'Work'], 'finish the deck by friday', new Date(2026, 11, 2));
  assert.match(p, /onethingnow/); assert.match(p, /finish the deck by friday$/);
  const reply = 'Here you go:\n```json\n{"onethingnow":1,"tasks":[{"title":"Finish deck","due":"2026-12-04","time":"","kind":"work","stakes":2,"anxious":false,"list":"Work","tags":[],"repeat":"none","steps":[{"text":"Open the deck","minutes":3}]}]}\n```';
  const tasks = parsePlanText(reply);
  assert.equal(tasks[0].title, 'Finish deck'); assert.equal(tasks[0].steps[0].est, 3);
  assert.equal(parsePlanText('{"onethingnow":1,"tasks":[{"title":"Raw JSON works"}]}')[0].title, 'Raw JSON works');
  assert.equal(parsePlanText('{“tasks”:[{“title”:“Smart quotes”}]}'), null); // no plain "tasks" key: not ours
  assert.equal(parsePlanText('just some copied text'), null);
  assert.equal(parsePlanText('{"tasks": [ broken'), null);
  assert.equal(parsePlanText('{"tasks":[]}'), null);
});
