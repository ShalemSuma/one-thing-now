#!/usr/bin/env node
// Send tasks from this computer to the phone app through an encrypted secret gist.
//
//   node scripts/inbox-send.mjs setup          create the inbox (once) and print the phone's setup code
//   node scripts/inbox-send.mjs send FILE      send a tasks JSON file ("-" or nothing reads stdin)
//   node scripts/inbox-send.mjs status         how many batches the inbox holds
//   node scripts/inbox-send.mjs pull [--json]  read the phone's latest task snapshot (saved to snapshot.json, mode 600)
//   node scripts/inbox-send.mjs edit FILE      send edits ("one-thing-now-edits"); a missing "seen" is filled from the last pull
//
// Files: a task in a tasks file, or an "attach" edit, can list { "path": "/abs/file.pdf", "step": 2 } (step: a number
// in a tasks file, a step id in an edit; leave out for the whole task). Each file is encrypted with the same key and
// put in a second secret gist, so the inbox stays small. pull removes files no task uses any more.
//
// The key lives only in ~/.config/one-thing-now/inbox.json (mode 600) and in the phone's settings.
// Needs the GitHub CLI (gh), signed in.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { statSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import { sealBytes, newFileId, blobName, staleBlobs, safeName, MAX_BYTES, MAX_FILES } from '../www/js/files.js';
import { seal, toB64, GIST_FILE } from '../www/js/inbox.js';
import { parseImport } from '../www/js/backup.js';
import { parseEdits } from '../www/js/edits.js';
import { openSnapshot, SNAPSHOT_FILE } from '../www/js/snapshot.js';

const CONFIG_DIR = process.env.OTN_CONFIG_DIR || join(homedir(), '.config', 'one-thing-now'); // override only for testing
const CONFIG = join(CONFIG_DIR, 'inbox.json');
const SNAP = join(CONFIG_DIR, 'snapshot.json');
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

function readFile({ gist, user }, name) {
  const file = JSON.parse(gh(['api', `/gists/${gist}`], undefined, user)).files[name];
  return !file ? '' : file.truncated ? execFileSync('curl', ['-fsSL', file.raw_url], { encoding: 'utf8' }) : file.content;
}

function readItems(c) {
  try { const items = JSON.parse(readFile(c, GIST_FILE)).items; return Array.isArray(items) ? items : []; } catch (e) { return []; }
}

/** The files gist: made on first use, its id kept in the config. */
function filesGist(c) {
  if (c.filesGist) return c.filesGist;
  const body = JSON.stringify({ description: 'files', public: false, files: { 'README.md': { content: 'Encrypted files for a task app.' } } });
  const id = JSON.parse(gh(['api', '-X', 'POST', '/gists', '--input', '-'], body, c.user)).id;
  writeFileSync(CONFIG, JSON.stringify({ ...c, filesGist: id }, null, 1), { mode: 0o600 });
  return id;
}

const expand = p => resolve(String(p).replace(/^~(?=\/|$)/, homedir()));

/** Check every { path } before anything is uploaded. */
function checkFiles(list, where) {
  if (!Array.isArray(list)) fail(`Not sent: ${where}: files must be a list.`);
  if (list.length > MAX_FILES) fail(`Not sent: ${where}: at most ${MAX_FILES} files.`);
  list.forEach((f, i) => {
    if (!f || typeof f.path !== 'string') fail(`Not sent: ${where}: file ${i + 1} needs a path.`);
    let st;
    try { st = statSync(expand(f.path)); } catch (e) { fail(`Not sent: ${where}: no file at ${f.path}`); }
    if (!st.isFile()) fail(`Not sent: ${where}: ${f.path} is not a file.`);
    if (st.size > MAX_BYTES) fail(`Not sent: ${where}: ${f.path} is over ${MAX_BYTES / 1048576} MB.`);
  });
}

/** Encrypt and upload { path, step } files; returns the descriptions the phone keeps. */
async function upload(c, list) {
  if (!list.length) return [];
  const gist = filesGist(c);
  const out = [], files = {};
  for (const f of list) {
    const path = expand(f.path), id = newFileId();
    files[blobName(id)] = { content: await sealBytes(new Uint8Array(readFileSync(path)), c.key) };
    out.push({ id, name: safeName(f.name || basename(path)), size: statSync(path).size, step: f.step ?? '', user: c.user, gist });
  }
  gh(['api', '-X', 'PATCH', `/gists/${gist}`, '--input', '-'], JSON.stringify({ files }), c.user);
  return out;
}

const readInput = path => (path && path !== '-' ? readFileSync(path, 'utf8') : readFileSync(0, 'utf8'));

/** Encrypt one batch and add it to the inbox (keeping the newest KEEP). */
async function push(c, text) {
  const item = await seal(text, c.key, randomUUID(), Date.now());
  const items = [...readItems(c), item].slice(-KEEP);
  const body = JSON.stringify({ files: { [GIST_FILE]: { content: JSON.stringify({ items }) } } });
  gh(['api', '-X', 'PATCH', `/gists/${c.gist}`, '--input', '-'], body, c.user);
}

/** Upload the files a tasks file lists and put their descriptions in place of the paths. */
async function withUploads(c, text) {
  let raw;
  try { raw = JSON.parse(text); } catch (e) { return text; }
  const tasks = raw && Array.isArray(raw.tasks) ? raw.tasks : [];
  if (!tasks.some(t => t && t.files)) return text;
  tasks.forEach((t, i) => { if (t && t.files) checkFiles(t.files, `task ${i + 1}`); });
  const bare = { ...raw, tasks: tasks.map(t => ({ ...t, files: undefined })) };
  try { parseImport(JSON.stringify(bare)); } catch (e) { fail(`Not sent: ${e.message}`); }
  const done = [];
  for (const t of tasks) done.push(t && t.files ? { ...t, files: await upload(c, t.files) } : t);
  return JSON.stringify({ ...raw, tasks: done });
}

async function send(path) {
  const c = loadConfig();
  const text = await withUploads(c, readInput(path));
  let parsed;
  try { parsed = parseImport(text); } catch (e) { fail(`Not sent: ${e.message}`); }
  if (parsed.kind !== 'tasks') fail('Not sent: that is a full backup. Send a one-thing-now-tasks list.');
  await push(c, text);
  const lines = [
    ...parsed.tasks.map(t => `  • ${t.title} (${t.steps.length} step${t.steps.length === 1 ? '' : 's'}${t.files.length ? `, files: ${t.files.map(f => f.name).join(', ')}` : ''})`),
    ...(parsed.lists || []).map(l => `  • list: ${l.name} (${l.items.length} item${l.items.length === 1 ? '' : 's'}${l.replace ? ', replaces the items of a list with this name' : ''})`),
    ...(parsed.plans || []).map(p => `  • habit "${p.habit}" follows: ${p.days.map((d, i) => (d ? `${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][i]} ${d}` : '')).filter(Boolean).join(', ')}`),
  ];
  process.stdout.write(`Sent ${parsed.tasks.length} task${parsed.tasks.length === 1 ? '' : 's'}${parsed.lists?.length ? `, ${parsed.lists.length} lists` : ''}${parsed.plans?.length ? `, ${parsed.plans.length} habit plan(s)` : ''}. They appear next time the app opens.\n${lines.join('\n')}\n`);
}

function status() {
  const c = loadConfig();
  process.stdout.write(`Inbox holds ${readItems(c).length} batch(es) (the newest ${KEEP} are kept).\n`);
}

const ago = at => { const m = Math.round((Date.now() - at) / 60000); return m < 60 ? `${m} min ago` : m < 2880 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`; };
const open = t => t.steps.filter(s => !s.done);

function describe(snap) {
  const tasks = [...snap.tasks].sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999') || (a.time || '99').localeCompare(b.time || '99'));
  const line = t => {
    const when = [t.due, t.time].filter(Boolean).join(' ') || 'no date';
    const steps = t.steps.length ? ` · ${t.steps.length - open(t).length}/${t.steps.length} steps done` : '';
    const pin = snap.active && snap.active.taskId === t.id ? ' · SWITCHED TO' : '';
    const waiting = t.wait && !t.done ? ` · WAITING ON ${t.wait.on} since ${t.wait.since}, check in ${t.wait.back}${t.wait.nudges ? `, nudged ${t.wait.nudges}x` : ''}` : '';
    return `[${t.id}] ${t.title} · ${t.list} · ${when} · stakes ${t.stakes}${steps}${pin}${waiting}  (seen ${t.fp})`;
  };
  const openTasks = tasks.filter(t => !t.done), done = tasks.filter(t => t.done);
  const out = [`Snapshot from the phone, taken ${ago(snap.at)} (${new Date(snap.at).toLocaleString()}).`, '', `OPEN (${openTasks.length})`];
  for (const t of openTasks) {
    out.push(line(t));
    open(t).forEach(st => out.push(`    - [${st.id}] ${st.text} (${st.est} min)`));
    (t.files || []).forEach(f => out.push(`    file [${f.id}] ${f.name}${f.step ? ` (step ${f.step})` : ''}`));
  }
  out.push('', `DONE IN THE LAST 30 DAYS (${done.length})`, ...done.map(line));
  const notes = (snap.checklists || []).map(l => `[${l.id}] ${l.name} (${l.type === 'note' ? 'note' : `${l.items.length} items`})`);
  if (notes.length) out.push('', 'LISTS AND NOTES', ...notes);
  const last = (snap.edits || [])[0];
  if (last) out.push('', `Last edits from here (${ago(last.at)}): ${last.applied.length} applied, ${last.skipped.length} skipped${last.skipped.length ? `: ${last.skipped.map(x => `${x.id} ${x.op} (${x.reason})`).join('; ')}` : ''}.`);
  return out.join('\n');
}

/** Remove files from the files gist that no task in the snapshot uses (a quiet tidy-up; failures only warn). */
function prune(c, snap) {
  if (!c.filesGist) return;
  try {
    const names = Object.keys(JSON.parse(gh(['api', `/gists/${c.filesGist}`], undefined, c.user)).files || {});
    const old = staleBlobs(names, snap);
    if (!old.length) return;
    gh(['api', '-X', 'PATCH', `/gists/${c.filesGist}`, '--input', '-'], JSON.stringify({ files: Object.fromEntries(old.map(n => [n, null])) }), c.user);
    console.error(`Removed ${old.length} file(s) no task uses any more.`);
  } catch (e) { console.error('Could not tidy the files gist:', e.message); }
}

async function pull(flag) {
  const c = loadConfig();
  let snap;
  try { snap = await openSnapshot(readFile(c, SNAPSHOT_FILE), c.key); } catch (e) {
    fail(`${e.message} On the phone: Settings → Claude Code → paste a GitHub token, then tap Save and send now.`);
  }
  writeFileSync(SNAP, JSON.stringify(snap, null, 1), { mode: 0o600 });
  prune(c, snap);
  process.stdout.write(flag === '--json' ? `${JSON.stringify(snap, null, 1)}\n` : `${describe(snap)}\n\nFull snapshot: ${SNAP}\n`);
}

/** Fill a missing "seen" from the last pull, so edits can be written with just the task id. */
function withSeen(text) {
  let raw;
  try { raw = JSON.parse(text); } catch (e) { fail('Not sent: that is not JSON.'); }
  if (!raw || !Array.isArray(raw.edits) || raw.edits.every(e => e && e.seen)) return { text, raw };
  if (!existsSync(SNAP)) fail('Not sent: run pull first so edits know which version of each task they change.');
  const snap = JSON.parse(readFileSync(SNAP, 'utf8'));
  const fps = new Map(snap.tasks.map(t => [t.id, t.fp]));
  const edits = raw.edits.map((e, i) => {
    if (!e || e.seen || ((e.op === 'attach' || e.op === 'detach') && !fps.has(e.id))) return e;
    if (!fps.has(e.id)) fail(`Not sent: edit ${i + 1} names task ${e.id}, which is not in the last pull.`);
    return { ...e, seen: fps.get(e.id) };
  });
  const filled = { ...raw, edits };
  return { text: JSON.stringify(filled), raw: filled, snapAt: snap.at };
}

/** Upload the files of "attach" edits and put their descriptions in place of the paths. */
async function attachUploads(c, text) {
  let raw;
  try { raw = JSON.parse(text); } catch (e) { return text; }
  const edits = raw && Array.isArray(raw.edits) ? raw.edits : [];
  if (!edits.some(e => e && e.op === 'attach')) return text;
  edits.forEach((e, i) => { if (e && e.op === 'attach') checkFiles(e.files, `edit ${i + 1}`); });
  const done = [];
  for (const e of edits) done.push(e && e.op === 'attach' ? { ...e, files: await upload(c, e.files) } : e);
  return JSON.stringify({ ...raw, edits: done });
}

async function edit(path) {
  const { text, snapAt } = withSeen(await attachUploads(loadConfig(), readInput(path)));
  let edits;
  try { edits = parseEdits(text); } catch (e) { fail(`Not sent: ${e.message}`); }
  await push(loadConfig(), text);
  const age = snapAt ? ` (based on the snapshot from ${ago(snapAt)})` : '';
  const lines = edits.map(e => `  • ${e.op} ${e.id}${e.set ? ` ${Object.keys(e.set).join(', ')}` : ''}${e.steps ? ` → ${e.steps.length} steps` : ''}`);
  process.stdout.write(`Sent ${edits.length} edit${edits.length === 1 ? '' : 's'}${age}. They apply next time the app opens; any task changed on the phone since is skipped.\n${lines.join('\n')}\n`);
}

const [cmd, arg] = process.argv.slice(2);
const run = { setup, send: () => send(arg), status, pull: () => pull(arg), edit: () => edit(arg) }[cmd];
if (!run) fail('Usage: inbox-send.mjs setup | send [FILE|-] | status | pull [--json] | edit [FILE|-]');
Promise.resolve(run()).catch(e => fail(e.message || String(e)));
