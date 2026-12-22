/**
 * Allocation profile of the hot paths: what allocates memory, and how much per frame, while
 * the worst-case scene of SPEC section 13 runs (54 crystals, 400 pieces, 600 particles).
 *
 *   npm run profile              headless Chromium on software WebGL, about 15 frames a second
 *   PERF_GPU=1 npm run profile   in a window on this machine's graphics card
 *
 * The second is closer to what a player's browser does: at a full frame rate the engine
 * compiles the hot functions properly, and most of the small number allocations that the
 * slow software run shows are gone.
 *
 * It starts its own dev server, so function names and lines are those of the source files,
 * opens the game in headless Chromium, and samples every allocation for a few seconds with
 * the browser's heap profiler. Objects that were already collected are counted too.
 */
import { chromium } from '@playwright/test';
import { createServer } from 'vite';

const SECONDS = 10;
const WARM_UP_MS = 3000;
/** Bytes between samples. Small, so short-lived objects are seen. */
const SAMPLING_INTERVAL = 256;
const TOP = 25;

const server = await createServer({ logLevel: 'error', server: { port: 5199 } });
await server.listen();
const base = server.resolvedUrls?.local[0] ?? 'http://localhost:5199/';

const onGpu = process.env.PERF_GPU === '1';
const browser = await chromium.launch({
  headless: !onGpu,
  args: onGpu
    ? ['--ignore-gpu-blocklist']
    : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
await page.goto(`${base}?autoquality=off`);
await page.waitForFunction(() => window.__plinkplinkboom?.getState().scene === 'Title');
// A click starts the audio, as it does for a player, so sound is part of the profile.
await page.mouse.click(640, 360);
await page.waitForFunction(() => window.__plinkplinkboom?.getState().scene === 'Run');
await page.evaluate(() => window.__plinkplinkboom?.worstCase());
await page.waitForFunction(() => window.__plinkplinkboom?.getState().crystals === 54);

/** Moves the pointer round the playfield so pieces are pulled and crystals shatter. */
async function circle(ms) {
  const end = Date.now() + ms;
  let angle = 0;
  while (Date.now() < end) {
    angle += 0.12;
    await page.mouse.move(640 + Math.cos(angle) * 380, 400 + Math.sin(angle) * 200);
    await page.waitForTimeout(16);
  }
}

await circle(WARM_UP_MS);
const cdp = await page.context().newCDPSession(page);
await cdp.send('HeapProfiler.enable');
await page.evaluate(() => {
  window.__frames = 0;
  const tick = () => {
    window.__frames++;
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
});
await cdp.send('HeapProfiler.startSampling', {
  samplingInterval: SAMPLING_INTERVAL,
  includeObjectsCollectedByMajorGC: true,
  includeObjectsCollectedByMinorGC: true,
});
await circle(SECONDS * 1000);
const { profile } = await cdp.send('HeapProfiler.stopSampling');
const frames = await page.evaluate(() => window.__frames);
const state = await page.evaluate(() => window.__plinkplinkboom?.getState());
await browser.close();
await server.close();

/** Which part of the project a script belongs to. */
function groupOf(url) {
  const match = /\/src\/(\w+)\//.exec(url);
  if (match) return `src/${match[1]}`;
  if (url.includes('/src/')) return 'src';
  if (url.includes('phaser')) return 'phaser';
  if (url.includes('tweakpane')) return 'tweakpane (dev only)';
  if (url === '') return '(browser)';
  return 'other';
}

const byFunction = new Map();
const byGroup = new Map();
let total = 0;
const walk = (node) => {
  const frame = node.callFrame;
  if (node.selfSize > 0) {
    total += node.selfSize;
    const file = frame.url.replace(/^.*\/(src|node_modules)\//, '$1/').replace(/\?.*$/, '');
    const key = `${frame.functionName || '(anonymous)'}  ${file}:${frame.lineNumber + 1}`;
    byFunction.set(key, (byFunction.get(key) ?? 0) + node.selfSize);
    const group = groupOf(frame.url);
    byGroup.set(group, (byGroup.get(group) ?? 0) + node.selfSize);
  }
  for (const child of node.children) walk(child);
};
walk(profile.head);

const kb = (bytes) => `${(bytes / 1024).toFixed(1)} kB`.padStart(11);
const perFrame = (bytes) => `${Math.round(bytes / frames)} B/frame`.padStart(14);
const sorted = (map) => [...map.entries()].sort((a, b) => b[1] - a[1]);

console.log(
  `\nWorst-case scene, ${SECONDS} s, ${frames} frames, sampled every ${SAMPLING_INTERVAL} bytes.`,
);
console.log(
  `On the field at the end: ${state.crystals} crystals, ${state.pieces} pieces, ${state.particles} particles.`,
);
console.log(`Allocated in total: ${kb(total).trim()}, ${perFrame(total).trim()}.\n`);
console.log('By part of the project:');
for (const [group, bytes] of sorted(byGroup)) {
  console.log(`${kb(bytes)} ${perFrame(bytes)}  ${group}`);
}
console.log(`\nTop ${TOP} functions by their own allocations:`);
for (const [name, bytes] of sorted(byFunction).slice(0, TOP)) {
  console.log(`${kb(bytes)} ${perFrame(bytes)}  ${name}`);
}
console.log('\nFunctions of the game itself (src/):');
for (const [name, bytes] of sorted(byFunction).filter(([key]) => key.includes('  src/'))) {
  console.log(`${kb(bytes)} ${perFrame(bytes)}  ${name}`);
}
