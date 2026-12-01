// Export / import a JSON backup.
import { plugin } from './native.js';
import { iso } from './dates.js';
import { normalize } from './store.js';

export async function exportBackup(data) {
  const name = `one-thing-now-${iso(new Date())}.json`;
  const json = JSON.stringify({ ...data, settings: { ...data.settings, apiKey: '' } }, null, 1);
  const fs = plugin('Filesystem'), share = plugin('Share');
  if (fs && share) {
    const { uri } = await fs.writeFile({ path: name, data: json, directory: 'CACHE', encoding: 'utf8' });
    await share.share({ title: 'One Thing Now backup', files: [uri] });
    return 'Choose where to keep the backup (Drive, email, Files).';
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
  a.download = name; a.click();
  return 'Backup downloaded.';
}

/** Parse a backup file's text. Throws a readable Error when it is not a backup. */
export function parseBackup(text) {
  let raw;
  try { raw = JSON.parse(text); } catch (e) { throw new Error('That file is not a backup (not JSON).'); }
  if (!raw || !Array.isArray(raw.tasks)) throw new Error('That file is not a One Thing Now backup.');
  return normalize(raw);
}
