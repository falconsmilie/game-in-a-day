/**
 * Checks the production build in `dist/` and reports its size.
 *
 *   npm run bundle     (after `npm run build`; `npm run verify` runs both)
 *
 * It fails when the build holds any Tweakpane code, when `index.html` points at a path
 * from the site root (the build has to work from a subfolder), or when a file is fetched
 * from another host.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { gzipSync } from 'node:zlib';

const DIST = 'dist';
/** Strings that only the dev-only tuning panel has: the library's name and its CSS classes. */
const PANEL_MARKS = [/tweakpane/i, /tp-dfwv/, /tp-rotv/, /Copy as JSON/];

function filesUnder(dir) {
  const found = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) found.push(...filesUnder(path));
    else found.push(path);
  }
  return found;
}

let files;
try {
  files = filesUnder(DIST);
} catch {
  console.error('No dist/ folder. Run `npm run build` first.');
  process.exit(1);
}

const problems = [];
const rows = [];
const totals = new Map();
for (const path of files) {
  const bytes = readFileSync(path);
  const name = relative(DIST, path).replaceAll('\\', '/');
  const kind = name.split('.').pop() ?? '';
  const isText = ['js', 'css', 'html'].includes(kind);
  const gzip = isText ? gzipSync(bytes).length : bytes.length;
  rows.push({ name, raw: bytes.length, gzip, isText });
  const total = totals.get(kind) ?? { raw: 0, gzip: 0, count: 0 };
  total.raw += bytes.length;
  total.gzip += gzip;
  total.count++;
  totals.set(kind, total);

  if (!isText) continue;
  const text = bytes.toString('utf8');
  for (const mark of PANEL_MARKS) {
    if (mark.test(text)) problems.push(`${name} holds tuning-panel code (${mark})`);
  }
  if (kind === 'html') {
    for (const match of text.matchAll(/(?:src|href)="([^"]+)"/g)) {
      const url = match[1];
      if (url.startsWith('data:')) continue;
      if (url.startsWith('/')) problems.push(`${name} points at ${url}, a path from the site root`);
      if (/^(https?:)?\/\//.test(url)) problems.push(`${name} fetches ${url} from another host`);
    }
  }
}

const kb = (bytes) => `${(bytes / 1000).toFixed(1)} kB`.padStart(11);
rows.sort((a, b) => b.raw - a.raw);
console.log('\nProduction build (dist/)');
console.log('        raw     gzipped  file');
for (const row of rows) {
  console.log(`${kb(row.raw)} ${row.isText ? kb(row.gzip) : '          -'}  ${row.name}`);
}

const sum = (pick) => rows.reduce((total, row) => total + pick(row), 0);
const woff2 = totals.get('woff2') ?? { raw: 0 };
const code = ['js', 'css', 'html'].reduce(
  (total, kind) => total + (totals.get(kind)?.gzip ?? 0),
  0,
);
console.log(`\n${rows.length} files, ${kb(sum((r) => r.raw)).trim()} on disk.`);
console.log(
  `A current browser downloads ${kb(code + woff2.raw).trim()}: ${kb(code).trim()} of gzipped code and ${kb(woff2.raw).trim()} of woff2 fonts.`,
);

if (problems.length > 0) {
  console.error(`\n${problems.length} problem(s):`);
  for (const problem of problems) console.error(`  ${problem}`);
  process.exit(1);
}
console.log('No tuning-panel code, no path from the site root, nothing fetched from another host.');
