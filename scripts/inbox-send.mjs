#!/usr/bin/env node
// Send tasks from this computer to the phone app through an encrypted secret gist.
//
//   node scripts/inbox-send.mjs setup          create the inbox (once) and print the phone's setup code
//   node scripts/inbox-send.mjs send FILE      send a tasks JSON file ("-" or nothing reads stdin)
//   node scripts/inbox-send.mjs status         how many batches the inbox holds
//
// The key lives only in ~/.config/one-thing-now/inbox.json (mode 600) and in the phone's settings.
// Needs the GitHub CLI (gh), signed in.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { seal, toB64, GIST_FILE } from '../www/js/inbox.js';
import { parseImport } from '../www/js/backup.js';

const CONFIG_DIR = join(homedir(), '.config', 'one-thing-now');
const CONFIG = join(CONFIG_DIR, 'inbox.json');
const KEEP = 50;

// Always the account the inbox was made with, even if another gh account is active later.
const tokenFor = user => execFileSync('gh', ['auth', 'token', '--user', user], { encoding: 'utf8' }).trim();
const gh = (args, input, user) => execFileSync('gh', args, {
  input, encoding: 'utf8', stdio: ['pipe', 'pipe', 'inherit'], env: user ? { ...process.env, GH_TOKEN: tokenFor(user) } : process.env,
});
const fail = msg => { console.error(msg); process.exit(1); };

function loadConfig() {
  if (!existsSync(CONFIG)) fail('No inbox yet. Run: node scripts/inbox-send.mjs setup');
  const c = JSON.parse(readFileSync(CONFIG, 'utf8'));
  if (!/^[0-9a-f]{20,40}$/.test(c.gist || '') || !/^[A-Za-z0-9_-]{43}$/.test(c.key || '')) fail(`Broken config: ${CONFIG}`);
  return c;
}

const codeOf = c => `otn1:${c.gist}:${c.key}`;

function setup() {
  if (existsSync(CONFIG)) { process.stdout.write(`Inbox already set up. Setup code for the phone:\n${codeOf(loadConfig())}\n`); return; }
  const key = toB64(crypto.getRandomValues(new Uint8Array(32)));
  const body = JSON.stringify({ description: 'inbox', public: false, files: { [GIST_FILE]: { content: JSON.stringify({ items: [] }) } } });
  const user = process.env.OTN_GH_USER || JSON.parse(gh(['api', '/user'])).login;
  const gist = JSON.parse(gh(['api', '-X', 'POST', '/gists', '--input', '-'], body, user)).id;
  mkdirSync(CONFIG_DIR, { recursive: true, mode: 0o700 });
  writeFileSync(CONFIG, JSON.stringify({ user, gist, key }, null, 1), { mode: 0o600 });
  process.stdout.write(`Inbox created on GitHub account ${user}. Paste this into the app: Settings → Tasks from Claude Code:\n${codeOf({ gist, key })}\n`);
}

function readItems({ gist, user }) {
  const file = JSON.parse(gh(['api', `/gists/${gist}`], undefined, user)).files[GIST_FILE];
  const text = !file ? '' : file.truncated ? execFileSync('curl', ['-fsSL', file.raw_url], { encoding: 'utf8' }) : file.content;
  try { const items = JSON.parse(text).items; return Array.isArray(items) ? items : []; } catch (e) { return []; }
}

async function send(path) {
  const text = path && path !== '-' ? readFileSync(path, 'utf8') : readFileSync(0, 'utf8');
  let parsed;
  try { parsed = parseImport(text); } catch (e) { fail(`Not sent: ${e.message}`); }
  if (parsed.kind !== 'tasks') fail('Not sent: that is a full backup. Send a one-thing-now-tasks list.');
  const c = loadConfig();
  const item = await seal(text, c.key, randomUUID(), Date.now());
  const items = [...readItems(c), item].slice(-KEEP);
  const body = JSON.stringify({ files: { [GIST_FILE]: { content: JSON.stringify({ items }) } } });
  gh(['api', '-X', 'PATCH', `/gists/${c.gist}`, '--input', '-'], body, c.user);
  const lines = parsed.tasks.map(t => `  • ${t.title} (${t.steps.length} step${t.steps.length === 1 ? '' : 's'})`);
  process.stdout.write(`Sent ${parsed.tasks.length} task${parsed.tasks.length === 1 ? '' : 's'}. They appear next time the app opens.\n${lines.join('\n')}\n`);
}

function status() {
  const c = loadConfig();
  process.stdout.write(`Inbox holds ${readItems(c).length} batch(es) (the newest ${KEEP} are kept).\n`);
}

const [cmd, arg] = process.argv.slice(2);
const run = { setup, send: () => send(arg), status }[cmd];
if (!run) fail('Usage: inbox-send.mjs setup | send [FILE|-] | status');
Promise.resolve(run()).catch(e => fail(e.message || String(e)));
