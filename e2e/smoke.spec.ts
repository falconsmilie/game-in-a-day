import { expect, type Page, test } from '@playwright/test';
import type { DebugState } from '../src/debug/hook';
import { UPGRADES, upgradeDef } from '../src/rules/upgrades';
import { shot } from './shots';

/** Collects console errors and page errors; every test asserts this stays empty. */
function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(String(error)));
  return errors;
}

async function getState(page: Page): Promise<DebugState> {
  const state = await page.evaluate(() => window.__plinkplinkboom?.getState() ?? null);
  if (!state) throw new Error('the debug hook is not installed');
  return state;
}

/**
 * Whether the browser has Web Audio at all. Playwright's WebKit build for Windows does not,
 * and the game then plays without sound, as it is meant to.
 */
async function hasWebAudio(page: Page): Promise<boolean> {
  return page.evaluate(() => typeof AudioContext !== 'undefined');
}

async function waitForScene(page: Page, scene: string): Promise<void> {
  await page.waitForFunction((key) => window.__plinkplinkboom?.getState().scene === key, scene, {
    timeout: 20_000,
  });
}

/** Loads the build with the debug hook, fixes the seed and clicks through to a first run. */
async function startRun(page: Page, seed: number): Promise<void> {
  await page.goto('/?debug=1&autoquality=off');
  await waitForScene(page, 'Title');
  await page.evaluate((s) => window.__plinkplinkboom?.setSeed(s), seed);
  await page.mouse.click(640, 360);
  await waitForScene(page, 'Run');
}

/** Converts a position in the 1280x720 game to a position on the page. */
async function toPage(page: Page, x: number, y: number): Promise<{ x: number; y: number }> {
  const box = await page.locator('canvas').boundingBox();
  if (!box) throw new Error('the canvas has no size');
  return { x: box.x + (x / 1280) * box.width, y: box.y + (y / 720) * box.height };
}

interface Point {
  x: number;
  y: number;
}

/** Game seconds the scripted pointer plays for. */
const PLAY_SECONDS = 10;
/** Game seconds of the late-game run. Software rendering draws it slowly, so it is shorter. */
const LATE_PLAY_SECONDS = 6;

function isOnCrystal(state: DebugState, point: Point): boolean {
  return state.field.some((c) => Math.hypot(c.x - point.x, c.y - point.y) < 1);
}

/** The closest crystal to `from` that is not a Dense one, or null on an empty field. */
function nearestLightCrystal(state: DebugState, from: Point): Point | null {
  let best: Point | null = null;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const c of state.field) {
    if (c.kind === 'dense') continue;
    const distance = Math.hypot(c.x - from.x, c.y - from.y);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = { x: c.x, y: c.y };
    }
  }
  return best;
}

test('boots, plays 10 seconds with a scripted pointer and earns shards', async ({ page }) => {
  const errors = watchErrors(page);
  await startRun(page, 1);

  const start = await getState(page);
  expect(start.crystals).toBe(12);
  expect(start.timeLeft).toBeGreaterThan(44);

  // The pointer script: sit on the nearest crystal until it shatters, then move on.
  // Dense crystals take 14 pulses, so the script leaves them alone.
  // The 10 seconds are game time. Headless Chromium draws in software, where the bloom
  // pass holds the frame rate under 30 and the game then runs slower than the clock, so
  // the script plays until the run's own timer says 10 seconds have gone by.
  let target: Point = { x: 640, y: 400 };
  const giveUp = Date.now() + 45_000;
  while (Date.now() < giveUp) {
    const state = await getState(page);
    if (state.timeLeft <= start.timeLeft - PLAY_SECONDS) break;
    if (!isOnCrystal(state, target)) {
      const next = nearestLightCrystal(state, target);
      if (next) {
        target = next;
        const point = await toPage(page, next.x, next.y);
        await page.mouse.move(point.x, point.y, { steps: 8 });
      }
    }
    await page.waitForTimeout(80);
  }

  const state = await getState(page);
  expect(state.scene).toBe('Run');
  expect(state.shattered).toBeGreaterThan(0);
  expect(state.runShards).toBeGreaterThan(0);
  expect(state.timeLeft).toBeLessThanOrEqual(start.timeLeft - PLAY_SECONDS);
  if (await hasWebAudio(page)) {
    // The click on the Title screen unlocked the audio, and the run made sounds.
    expect(state.audio.ready).toBe(true);
    expect(state.audio.played).toBeGreaterThan(0);
  } else {
    // No Web Audio in this browser: the run above went through without it.
    expect(state.audio).toEqual({ ready: false, played: 0 });
  }
  await page.screenshot({ path: shot('m3-run-early') });
  expect(errors).toEqual([]);
});

test('a late-game run stays inside the particle and damage-number caps', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/?debug=1&autoquality=off');
  await waitForScene(page, 'Title');

  // Every upgrade at its maximum, without Core Breaker: the busiest field the game has.
  const levels = UPGRADES.filter((def) => def.id !== 'core').map(
    (def) => [def.id, def.maxLevel] as const,
  );
  await page.evaluate((all) => {
    for (const [id, level] of all) window.__plinkplinkboom?.setLevel(id, level);
    window.__plinkplinkboom?.setSeed(31);
    window.__plinkplinkboom?.startRun();
  }, levels);
  await waitForScene(page, 'Run');
  const start = await getState(page);
  expect(start.crystals).toBe(52);

  // Chase the nearest crystal for 6 seconds of game time and watch the SPEC 13 caps.
  let target: Point = { x: 640, y: 400 };
  let mostParticles = 0;
  let mostNumbers = 0;
  let pictured = false;
  const giveUp = Date.now() + 45_000;
  while (Date.now() < giveUp) {
    const state = await getState(page);
    mostParticles = Math.max(mostParticles, state.particles);
    mostNumbers = Math.max(mostNumbers, state.damageNumbers);
    const played = start.timeLeft - state.timeLeft;
    if (played >= LATE_PLAY_SECONDS) break;
    if (!pictured && played >= LATE_PLAY_SECONDS / 2) {
      pictured = true;
      await page.screenshot({ path: shot('m3-run-late') });
    }
    if (!isOnCrystal(state, target)) {
      const next = nearestLightCrystal(state, target);
      if (next) {
        target = next;
        const point = await toPage(page, next.x, next.y);
        await page.mouse.move(point.x, point.y, { steps: 4 });
      }
    }
    await page.waitForTimeout(60);
  }

  const state = await getState(page);
  expect(start.timeLeft - state.timeLeft).toBeGreaterThanOrEqual(LATE_PLAY_SECONDS);
  expect(pictured).toBe(true);
  expect(state.shattered).toBeGreaterThan(20);
  expect(mostParticles).toBeGreaterThan(0);
  expect(mostParticles).toBeLessThanOrEqual(600);
  expect(mostNumbers).toBeGreaterThan(0);
  expect(mostNumbers).toBeLessThanOrEqual(40);

  // The Tree as it looks late in the game, with a tooltip open.
  await page.evaluate(() => window.__plinkplinkboom?.endRun());
  await waitForScene(page, 'Results');
  await page.keyboard.press('Space');
  await waitForScene(page, 'Tree');
  const chain = upgradeDef('chain');
  const point = await toPage(page, chain.x, chain.y);
  await page.mouse.move(point.x, point.y);
  await page.waitForTimeout(400);
  await page.screenshot({ path: shot('m3-tree-late') });
  expect(errors).toEqual([]);
});

test('time-up opens Results, then Space twice goes through the Tree to a new run in under 2 seconds', async ({
  page,
}) => {
  const errors = watchErrors(page);
  await startRun(page, 2);

  await page.evaluate(() => window.__plinkplinkboom?.setTimeScale(30));
  await waitForScene(page, 'Results');
  await page.evaluate(() => window.__plinkplinkboom?.setTimeScale(1));

  const ended = await getState(page);
  expect(ended.ended).toBe(true);
  expect(ended.timeLeft).toBe(0);
  await page.waitForTimeout(1300);
  await page.screenshot({ path: shot('m3-results') });

  const pressed = Date.now();
  await page.keyboard.press('Space');
  await waitForScene(page, 'Tree');
  await page.keyboard.press('Space');
  await page.waitForFunction(() => {
    const s = window.__plinkplinkboom?.getState();
    return s !== undefined && s.scene === 'Run' && !s.ended && s.timeLeft > 44 && s.crystals > 0;
  });
  expect(Date.now() - pressed).toBeLessThan(2000);

  const fresh = await getState(page);
  expect(fresh.runShards).toBe(0);
  expect(fresh.shattered).toBe(0);
  expect(errors).toEqual([]);
});

test('endRun ends the run early and Enter also moves on', async ({ page }) => {
  const errors = watchErrors(page);
  await startRun(page, 3);

  await page.evaluate(() => window.__plinkplinkboom?.endRun());
  await waitForScene(page, 'Results');
  await page.keyboard.press('Enter');
  await waitForScene(page, 'Tree');
  await page.keyboard.press('Enter');
  await waitForScene(page, 'Run');
  expect((await getState(page)).ended).toBe(false);
  expect(errors).toEqual([]);
});

test('the fonts are self-hosted and loaded before the Title screen is drawn', async ({ page }) => {
  const errors = watchErrors(page);
  const requests: string[] = [];
  page.on('request', (request) => requests.push(request.url()));
  await page.goto('/?debug=1&autoquality=off');
  await waitForScene(page, 'Title');

  const loaded = await page.evaluate(() =>
    Array.from(document.fonts)
      .filter((face) => face.status === 'loaded')
      .map((face) => `${face.family.replaceAll('"', '')} ${face.weight}`)
      .sort(),
  );
  expect(loaded).toEqual(['JetBrains Mono 700', 'Rajdhani 500', 'Rajdhani 600', 'Rajdhani 700']);

  // Nothing is fetched from anywhere but the game's own host: no font service, no analytics.
  const origin = new URL(page.url()).origin;
  expect(requests.length).toBeGreaterThan(0);
  expect(requests.filter((url) => new URL(url).origin !== origin)).toEqual([]);
  expect(requests.some((url) => url.endsWith('.woff2'))).toBe(true);
  expect(errors).toEqual([]);
});

test('the debug hook is absent from a production page without ?debug=1', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/');
  await expect(page.locator('canvas')).toBeVisible();
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => typeof window.__plinkplinkboom)).toBe('undefined');
  await page.screenshot({ path: shot('m3-title') });

  // The game still starts and runs without the hook.
  await page.mouse.click(640, 360);
  await page.mouse.move(400, 400, { steps: 5 });
  await page.waitForTimeout(1000);
  expect(errors).toEqual([]);
});
