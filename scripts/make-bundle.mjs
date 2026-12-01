// Packs www/ into one JSON file for live updates: { build, native, files: { path: text } }.
// Usage: node scripts/make-bundle.mjs <build-number> <out-file>
import { readdirSync, readFileSync, writeFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = 'www';
const TEXT = /\.(html|css|js|json|svg|txt)$/;

export function collect(dir, root = dir) {
  return readdirSync(dir).flatMap(name => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return collect(full, root);
    if (!TEXT.test(name)) throw new Error(`Live updates only carry text files; found ${full}`);
    return [[relative(root, full).split('\\').join('/'), readFileSync(full, 'utf8')]];
  });
}

export function makeBundle(build, root = ROOT) {
  const files = Object.fromEntries(collect(root));
  const native = Number((files['js/version.js'] || '').match(/NATIVE_LEVEL = (\d+)/)?.[1]);
  if (!Number.isInteger(build) || build < 1) throw new Error('build must be a positive integer');
  if (!Number.isInteger(native)) throw new Error('NATIVE_LEVEL not found in js/version.js');
  if (!/BUILD = (\d+)/.test(files['js/version.js']) || Number(files['js/version.js'].match(/BUILD = (\d+)/)[1]) !== build) throw new Error('js/version.js BUILD must be stamped before bundling');
  return { build, native, files };
}

if (process.argv[1] && process.argv[1].endsWith('make-bundle.mjs')) {
  const [build, out] = [Number(process.argv[2]), process.argv[3]];
  const b = makeBundle(build);
  writeFileSync(out, JSON.stringify(b));
  console.log(`bundle ${build}: ${Object.keys(b.files).length} files, native ${b.native}`);
}
