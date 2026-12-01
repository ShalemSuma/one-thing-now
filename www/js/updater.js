// Live updates: download new screens/logic from GitHub and swap them in, without reinstalling the APK.
// Samsung Auto Blocker blocks side-loaded APK updates, but not this.
//
// Safety: a downloaded bundle only becomes permanent after it boots and renders (markBooted).
// If it fails to boot, index.html's guard falls back to the built-in bundle and marks it bad.
import { plugin, isNative } from './native.js';
import { BUILD, NATIVE_LEVEL } from './version.js';

export const BUNDLE_URL = 'https://github.com/ShalemSuma/one-thing-now/releases/latest/download/web-bundle.json';
const DIR = 'bundles';
const APK_KEY = 'otn.apk', READY_KEY = 'otn.ready', PENDING_KEY = 'otn.pending', BAD_KEY = 'otn.bad';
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

/** Native level of the installed APK, recorded whenever the APK's own built-in bundle runs. */
async function apkNative() {
  const App = plugin('App');
  if (!App) return null;
  const code = (await App.getInfo()).build;
  const rec = store.get(APK_KEY);
  return rec && rec.code === code ? rec.native : null;
}

/** Call once after the first successful render. */
export async function markBooted() {
  window.__otnBooted = true;
  if (!isNative) return;
  try {
    const path = await servedFrom();
    if (isDownloaded(path)) {
      await plugin('WebView').persistServerBasePath();
      store.del(PENDING_KEY);
      await cleanup(path);
    } else {
      const App = plugin('App');
      if (App) store.set(APK_KEY, { code: (await App.getInfo()).build, native: NATIVE_LEVEL });
    }
  } catch (e) { console.error('markBooted failed', e); }
}

async function cleanup(keepPath) {
  const fs = plugin('Filesystem');
  try {
    const { files } = await fs.readdir({ path: DIR, directory: 'DATA' });
    const keep = [keepPath, (store.get(READY_KEY) || {}).path || ''];
    for (const f of files) if (!keep.some(k => k.endsWith(`/${DIR}/${f.name}`))) await fs.rmdir({ path: `${DIR}/${f.name}`, directory: 'DATA', recursive: true });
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
