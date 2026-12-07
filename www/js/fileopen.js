// Opening and saving an attached file on the phone. The first time, it is fetched from the files gist, decrypted
// with the inbox key and kept in the app's cache; after that it opens offline.
import { plugin, isNative } from './native.js';
import { parseSetup } from './inbox.js';
import { rawUrl, openBytes, bytesToB64, safeName } from './files.js';

const TIMEOUT_MS = 30000;
const SAVE_DIR = 'One Thing Now';
const cachePath = f => `files/${f.id}/${safeName(f.name)}`;

async function fetchText(url) {
  const Http = isNative && window.capacitorExports && window.capacitorExports.CapacitorHttp;
  if (Http) {
    const r = await Http.get({ url, responseType: 'text', connectTimeout: TIMEOUT_MS, readTimeout: TIMEOUT_MS });
    if (r.status !== 200) throw new Error(r.status === 404 ? 'That file is no longer online.' : `Could not fetch the file (${r.status}).`);
    return typeof r.data === 'string' ? r.data : JSON.stringify(r.data);
  }
  const r = await fetch(url);
  if (!r.ok) throw new Error(r.status === 404 ? 'That file is no longer online.' : `Could not fetch the file (${r.status}).`);
  return r.text();
}

async function bytesOf(f, key) {
  try { return await openBytes(await fetchText(rawUrl(f)), key); } catch (e) {
    console.error('file fetch failed', f.id, e);
    throw new Error(e && /no longer|Could not/.test(e.message) ? e.message : 'Could not open the file. Are you online?');
  }
}

/** The file in the app's cache (fetched the first time). Returns its file:// uri. */
async function cached(fs, f, key) {
  const path = cachePath(f);
  try { return (await fs.stat({ path, directory: 'CACHE' })).uri; } catch (e) { /* not cached yet: fetch it */ }
  const bytes = await bytesOf(f, key);
  return (await fs.writeFile({ path, data: bytesToB64(bytes), directory: 'CACHE', recursive: true })).uri;
}

const unimplemented = e => e && (e.code === 'UNIMPLEMENTED' || /not implemented/i.test(e.message || ''));

async function shareFile(uri, f) {
  await plugin('Share').share({ title: f.name, files: [uri] });
}

/** In a plain browser: decrypt and hand it to the browser's download. */
async function browserDownload(f, key) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([await bytesOf(f, key)], { type: f.type }));
  a.download = safeName(f.name); a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  return 'Downloaded.';
}

/** Open a file in an app that can show it. Returns a short message ('' when the file simply opened). */
export async function openFile(data, f) {
  const setup = parseSetup(data.settings.inboxCode);
  if (!setup) throw new Error('Add the Claude Code setup code first (Settings).');
  const fs = plugin('Filesystem');
  if (!fs) return browserDownload(f, setup.key);
  const uri = await cached(fs, f, setup.key);
  try {
    await plugin('WidgetBridge').openFile({ path: uri, mime: f.type });
    return '';
  } catch (e) {
    if (!unimplemented(e)) { console.error('open file failed', e); throw new Error(e.message || 'No app here can open this file.'); }
    await shareFile(uri, f); // an older install: the share sheet instead
    return '';
  }
}

/** Keep a copy in the phone's Documents/One Thing Now folder, or offer the share sheet if that fails. */
export async function saveFile(data, f) {
  const setup = parseSetup(data.settings.inboxCode);
  if (!setup) throw new Error('Add the Claude Code setup code first (Settings).');
  const fs = plugin('Filesystem');
  if (!fs) return browserDownload(f, setup.key);
  const uri = await cached(fs, f, setup.key);
  try {
    await fs.mkdir({ path: SAVE_DIR, directory: 'DOCUMENTS', recursive: true }).catch(() => {});
    await fs.copy({ from: cachePath(f), directory: 'CACHE', to: `${SAVE_DIR}/${safeName(f.name)}`, toDirectory: 'DOCUMENTS' });
    return `Saved to Documents › ${SAVE_DIR}.`;
  } catch (e) {
    console.error('save to Documents failed', e);
    await shareFile(uri, f);
    return 'Choose where to keep it.';
  }
}
