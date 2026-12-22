import { expect, type Page, test } from '@playwright/test';
import type { DebugState } from '../src/debug/hook';
import { newGame, type Quality } from '../src/rules/game';
import { SAVE_KEY, serialise } from '../src/rules/save';

/**
 * Frame times of the worst-case scene (SPEC section 13): 54 crystals, 400 shard pieces and
 * 600 particles, held by the debug hook while the pointer circles the field.
 *
 *   npm run perf              headless Chromium on software WebGL (SwiftShader)
 *   PERF_GPU=1 npm run perf   Chromium on this machine's graphics card, in a window
 *
 * Software rendering pays for every pixel on the CPU, so its numbers show relative cost.
 * Only a run on real graphics hardware says anything about the 60 fps budget.
 */

/** Seconds of frames gathered per case, after the warm-up. */
const SAMPLE_SECONDS = 8;
const WARM_UP_SECONDS = 2;

const CASES: { width: number; height: number; quality: Quality }[] = [
  { width: 1280, height: 720, quality: 'high' },
  { width: 1280, height: 720, quality: 'low' },
  { width: 1920, height: 1080, quality: 'high' },
  { width: 1920, height: 1080, quality: 'low' },
];

interface Row {
  window: string;
  quality: Quality;
  canvas: string;
  renderer: string;
  frames: number;
  meanMs: number;
  p95Ms: number;
  maxMs: number;
  fps: number;
  crystals: number;
  pieces: number;
  particles: number;
}

const rows: Row[] = [];

async function getState(page: Page): Promise<DebugState> {
  const state = await page.evaluate(() => window.__plinkplinkboom?.getState() ?? null);
  if (!state) throw new Error('the debug hook is not installed');
  return state;
}

/** The time between animation frames, in ms, over `seconds`. */
function sampleFrames(page: Page, seconds: number): Promise<number[]> {
  return page.evaluate(
    (ms) =>
      new Promise<number[]>((resolve) => {
        const deltas: number[] = [];
        const start = performance.now();
        let last = start;
        const tick = (now: number) => {
          deltas.push(now - last);
          last = now;
          if (now - start < ms) requestAnimationFrame(tick);
          else resolve(deltas);
        };
        requestAnimationFrame(tick);
      }),
    seconds * 1000,
  );
}

/** Moves the pointer round the middle of the playfield for `seconds`. */
async function circlePointer(page: Page, seconds: number): Promise<void> {
  const box = await page.locator('canvas').boundingBox();
  if (!box) throw new Error('the canvas has no size');
  const end = Date.now() + seconds * 1000;
  let angle = 0;
  while (Date.now() < end) {
    angle += 0.12;
    const x = 640 + Math.cos(angle) * 380;
    const y = 400 + Math.sin(angle) * 200;
    await page.mouse.move(box.x + (x / 1280) * box.width, box.y + (y / 720) * box.height);
    await page.waitForTimeout(16);
  }
}

/** What draws the page: the graphics card's name, or the software renderer's. */
function rendererName(page: Page): Promise<string> {
  return page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl');
    if (!gl) return 'no WebGL';
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    return String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  });
}

for (const item of CASES) {
  const name = `${item.width}x${item.height}, ${item.quality === 'high' ? 'High' : 'Low'}`;
  test(`worst-case frame times: ${name}`, async ({ page }) => {
    test.setTimeout(120_000);
    const errors: string[] = [];
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    page.on('pageerror', (error) => errors.push(String(error)));

    await page.setViewportSize({ width: item.width, height: item.height });
    const save = newGame();
    save.settings.quality = item.quality;
    // Muted: a full field makes a sound on almost every step.
    save.settings.muted = true;
    await page.addInitScript(
      ([key, value]) => window.localStorage.setItem(key, value),
      [SAVE_KEY, serialise(save)],
    );
    // Quality is held where the case put it: this measures a setting, not the switch.
    await page.goto('/?debug=1&autoquality=off');
    await page.waitForFunction(() => window.__plinkplinkboom?.getState().scene === 'Title');
    await page.evaluate(() => window.__plinkplinkboom?.worstCase());
    await page.waitForFunction(() => window.__plinkplinkboom?.getState().scene === 'Run');

    await circlePointer(page, WARM_UP_SECONDS);
    const [deltas] = await Promise.all([
      sampleFrames(page, SAMPLE_SECONDS),
      circlePointer(page, SAMPLE_SECONDS),
    ]);
    const state = await getState(page);
    const canvas = await page.evaluate(() => {
      const el = document.querySelector('canvas');
      return el ? `${el.width}x${el.height}` : 'none';
    });

    const sorted = [...deltas].sort((a, b) => a - b);
    const mean = deltas.reduce((sum, d) => sum + d, 0) / deltas.length;
    const row: Row = {
      window: `${item.width}x${item.height}`,
      quality: item.quality,
      canvas,
      renderer: await rendererName(page),
      frames: deltas.length,
      meanMs: Math.round(mean * 10) / 10,
      p95Ms: Math.round(sorted[Math.floor(sorted.length * 0.95)] * 10) / 10,
      maxMs: Math.round(sorted[sorted.length - 1] * 10) / 10,
      fps: Math.round(10000 / mean) / 10,
      crystals: state.crystals,
      pieces: state.pieces,
      particles: state.particles,
    };
    rows.push(row);
    await test.info().attach('frame-times.json', {
      body: JSON.stringify(row, null, 2),
      contentType: 'application/json',
    });

    // The scene really is the worst case: the load was there when the frames were timed.
    expect(state.quality).toBe(item.quality);
    expect(state.crystals).toBe(54);
    expect(state.pieces).toBeGreaterThanOrEqual(380);
    expect(state.particles).toBeGreaterThanOrEqual(item.quality === 'high' ? 560 : 280);
    expect(state.particles).toBeLessThanOrEqual(600);
    expect(state.damageNumbers).toBeLessThanOrEqual(40);
    // Nothing from the scene reaches the save.
    expect(state.bank).toBe(0);
    expect(errors).toEqual([]);
  });
}

test.afterAll(() => {
  if (rows.length === 0) return;
  console.log(`\nWorst-case scene, ${SAMPLE_SECONDS} s per case. Renderer: ${rows[0].renderer}`);
  console.log(
    '| Window | Quality | Canvas | Mean frame | 95th percentile | Longest | Frames per second |',
  );
  console.log('|---|---|---|---|---|---|---|');
  for (const r of rows) {
    console.log(
      `| ${r.window} | ${r.quality === 'high' ? 'High' : 'Low'} | ${r.canvas} | ${r.meanMs} ms | ${r.p95Ms} ms | ${r.maxMs} ms | ${r.fps} |`,
    );
  }
});
