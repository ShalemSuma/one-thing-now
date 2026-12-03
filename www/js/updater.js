// Live updates: download new screens/logic from GitHub and swap them in, without reinstalling the APK.
// Samsung Auto Blocker blocks side-loaded APK updates, but not this.
//
// Safety: a downloaded bundle only becomes permanent after it boots and renders (markBooted).
// If it fails to boot, index.html's guard falls back to the built-in bundle and marks it bad.
// If the built-in bundle ever runs while a newer good download is on disk, it switches back (healOnBoot).
import { plugin, isNative } from './native.js';
import { BUILD, NATIVE_LEVEL } from './version.js';

export const BUNDLE_URL = 'https://github.com/ShalemSuma/one-thing-now/releases/latest/download/web-bundle.json';
const DIR = 'bundles';
const APK_KEY = 'otn.apk', READY_KEY = 'otn.ready', PENDING_KEY = 'otn.pending', BAD_KEY = 'otn.bad', LIVE_KEY = 'otn.live', LOG_KEY = 'otn.log';
const MAX_LOG = 10;
const SAFE_PATH = /^[A-Za-z0-9_-]+(\/[A-Za-z0-9_.-]+)*\.(html|css|js|json|svg|txt)$/;
const MAX_FILES = 200;

/** Untrusted download: right shape, safe relative paths, has the entry page. */
export function validBundle(b) {
  if (!b || typeof b !== 'object' || !Number.isInteger(b.build) || !Number.isInteger(b.native) || !b.files || typeof b.files !== 'object') return false;
  const paths = Object.keys(b.files);
  return paths.length > 0 && paths.length <= MAX_FILES && paths.includes('index.html')
    && paths.every(p => SAFE_PATH.test(p) && !p.includes('..') && typeof b.files[p] === 'string');
}

export const shouldInstall = (b, { current, apkNative, bad }) =>
  validBundle(b) && b.build > current && apkNative !== null && b.native === apkNative && b.build !== bad;

/** The persisted download to return to, if the built-in version is running instead. */
export const healTarget = (live, { build, bad }) =>
  live && Number.isInteger(live.build) && typeof live.path === 'string' && live.path && live.build > build && live.build !== bad ? live.path : null;

const dirName = p => (typeof p === 'string' ? p.replace(/\/+$/, '').split('/').pop() : '');
/** Bundle folders that are safe to delete: everything not in `keepPaths`. */
export const staleDirs = (names, keepPaths) => {
  const keep = new Set(keepPaths.map(dirName).filter(Boolean));
  return names.filter(n => !keep.has(n));
};

export const addLog = (log, what, at = Date.now()) => [{ at, what }, ...(Array.isArray(log) ? log : [])].slice(0, MAX_LOG);

const store = {
  get: k => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } },
  set: (k, v) => localStorage.setItem(k, JSON.stringify(v)),
  del: k => localStorage.removeItem(k),
};

async function servedFrom() {
  const W = plugin('WebView');
  try { return W ? (await W.getServerBasePath()).path || '' : ''; } catch (e) { return ''; }
}
const isDownloaded = path => path.includes(`/${DIR}/`);
const log = what => { try { store.set(LOG_KEY, addLog(store.get(LOG_KEY), what)); } catch (e) { console.error('update log failed', e); } };
export const updateLog = () => (Array.isArray(store.get(LOG_KEY)) ? store.get(LOG_KEY) : []);

/** Native level of the installed APK, recorded whenever the APK's own built-in bundle runs. */
async function apkNative() {
  const App = plugin('App');
  if (!App) return null;
  const code = (await App.getInfo()).build;
  const rec = store.get(APK_KEY);
  return rec && rec.code === code ? rec.native : null;
}

/**
 * Call once after the first successful render. The widget pop-up passes quick: it may be running an older
 * copy than the main screen, so it never persists a path or deletes folders.
 */
export async function markBooted({ quick = false } = {}) {
  window.__otnBooted = true;
  if (!isNative || quick) return;
  try {
    const path = await servedFrom();
    if (isDownloaded(path)) {
      await plugin('WebView').persistServerBasePath();
      store.set(LIVE_KEY, { build: BUILD, path });
      if (store.get(PENDING_KEY)) log(`Started 1.0.${BUILD}`);
      store.del(PENDING_KEY);
      await cleanup(path);
    } else {
      const App = plugin('App');
      if (App) store.set(APK_KEY, { code: (await App.getInfo()).build, native: NATIVE_LEVEL });
    }
  } catch (e) { console.error('markBooted failed', e); }
}

async function exists(path) {
  try { await plugin('Filesystem').stat({ path: `file://${path}/index.html` }); return true; } catch (e) { return false; }
}

/**
 * The built-in version is running: go back to the newer download if it is still on disk.
 * Returns true if reloading. If the download is gone, the caller should check for an update now.
 */
export async function healOnBoot() {
  if (!isNative) return false;
  const path = await servedFrom();
  if (isDownloaded(path)) return false;
  const live = store.get(LIVE_KEY);
  const target = healTarget(live, { build: BUILD, bad: store.get(BAD_KEY) });
  if (!target) return false;
  if (!(await exists(target))) { log(`1.0.${live.build} was missing; downloading again`); store.del(LIVE_KEY); return false; }
  log(`Built-in 1.0.${BUILD} opened; switched back to 1.0.${live.build}`);
  await plugin('WebView').setServerBasePath({ path: target });
  return true;
}

/** True while the version built into the APK is the one running. */
export async function runningBuiltIn() { return isNative && !isDownloaded(await servedFrom()); }

async function cleanup(keepPath) {
  const fs = plugin('Filesystem');
  try {
    const { files } = await fs.readdir({ path: DIR, directory: 'DATA' });
    const keep = [keepPath, (store.get(READY_KEY) || {}).path, (store.get(LIVE_KEY) || {}).path];
    for (const name of staleDirs(files.map(f => f.name), keep)) await fs.rmdir({ path: `${DIR}/${name}`, directory: 'DATA', recursive: true });
  } catch (e) { console.error('bundle cleanup failed', e); }
}

async function download() {
  const Http = window.capacitorExports && window.capacitorExports.CapacitorHttp;
  const res = await Http.get({ url: BUNDLE_URL, responseType: 'text', connectTimeout: 15000, readTimeout: 30000 });
  if (res.status !== 200) throw new Error(`update download failed (${res.status})`);
  return typeof res.data === 'string' ? JSON.parse(res.data) : res.data;
}

async function writeBundle(b) {
  const fs = plugin('Filesystem');
  const base = `${DIR}/${b.build}`;
  for (const [p, data] of Object.entries(b.files)) await fs.writeFile({ path: `${base}/${p}`, data, directory: 'DATA', encoding: 'utf8', recursive: true });
  const { uri } = await fs.getUri({ path: base, directory: 'DATA' });
  return decodeURIComponent(uri.replace(/^file:\/\//, ''));
}

/**
 * Check GitHub for a newer bundle and stage it. Returns a status string for Settings.
 * The swap happens later in applyReady(), so the screen never reloads mid-tap.
 */
export async function checkForUpdate() {
  if (!isNative) return 'Updates work in the installed app.';
  const current = Math.max(BUILD, (store.get(READY_KEY) || {}).build || 0);
  const b = await download();
  const ctx = { current, apkNative: await apkNative(), bad: store.get(BAD_KEY) };
  if (validBundle(b) && b.native !== ctx.apkNative && b.build > current) return `Version 1.0.${b.build} needs a fresh install from the Releases page.`;
  if (!shouldInstall(b, ctx)) return 'You have the latest version.';
  store.set(READY_KEY, { build: b.build, path: await writeBundle(b) });
  log(`Downloaded 1.0.${b.build}`);
  return `Version 1.0.${b.build} downloaded. It loads next time you open the app.`;
}

/** Swap to a staged bundle. Call at boot and on resume, after saving data. Returns true if reloading. */
export async function applyReady() {
  const ready = store.get(READY_KEY);
  if (!ready || ready.build <= BUILD) { if (ready) store.del(READY_KEY); return false; }
  store.del(READY_KEY);
  store.set(PENDING_KEY, ready.build);
  await plugin('WebView').setServerBasePath({ path: ready.path });
  return true;
}
