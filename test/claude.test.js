import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseReply, buildPrompt, claudeAppUrl, askApi } from '../www/js/claude.js';

test('parses the requested format, tolerating markdown', () => {
  const r = parseReply(`Sure!\n**TITLE:** Q4 report\nDUE: 2026-12-10\nKIND: work\nSTAKES: 3\nANXIOUS: yes\n- 2 | Open the file\n- 20 | Write the summary\n* Email Kamal (10 min)\n1. 99 | Huge step`);
  assert.equal(r.title, 'Q4 report'); assert.equal(r.due, '2026-12-10'); assert.equal(r.kind, 'work');
  assert.equal(r.stakes, 3); assert.equal(r.anxious, true);
  assert.deepEqual(r.steps, [{ text: 'Open the file', est: 2 }, { text: 'Write the summary', est: 20 }, { text: 'Email Kamal', est: 10 }, { text: 'Huge step', est: 60 }]);
});
test('empty reply is safe', () => { assert.deepEqual(parseReply('').steps, []); });
test('prompt and url', () => {
  assert.match(buildPrompt('do taxes', new Date(2026, 11, 1)), /Today is 2026-12-01[\s\S]*Task: do taxes/);
  assert.match(claudeAppUrl('a b'), /^https:\/\/claude\.ai\/new\?q=a%20b$/);
});
test('askApi handles errors and success', async () => {
  await assert.rejects(askApi('', 'x'), /No API key/);
  await assert.rejects(askApi('k', 'x', async () => ({ status: 401, ok: false })), /rejected/);
  await assert.rejects(askApi('k', 'x', async () => { throw new Error('net'); }), /internet/);
  const ok = await askApi('k', 'x', async () => ({ status: 200, ok: true, json: async () => ({ content: [{ type: 'text', text: 'TITLE: T\n- 5 | Open it' }] }) }));
  assert.equal(ok.title, 'T'); assert.equal(ok.steps.length, 1);
});
