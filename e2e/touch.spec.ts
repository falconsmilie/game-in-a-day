import { expect, type Page, test } from '@playwright/test';
import type { DebugState } from '../src/debug/hook';
import { cost } from '../src/rules/upgrades';
import { shot } from './shots';

/**
 * Touch input (SPEC section 3): a tap is a click, and a finger dragged across the field
 * moves the pulse. Every test here runs in a browser context with a touch screen.
 */
test.use({ hasTouch: true });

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

async function waitForScene(page: Page, scene: string): Promise<void> {
  await page.waitForFunction((key) => window.__plinkplinkboom?.getState().scene === key, scene, {
    timeout: 20_000,
  });
}

/** Converts a position in the 1280x720 game to a position on the page. */
async function toPage(page: Page, x: number, y: number): Promise<{ x: number; y: number }> {
  const box = await page.locator('canvas').boundingBox();
  if (!box) throw new Error('the canvas has no size');
  return { x: box.x + (x / 1280) * box.width, y: box.y + (y / 720) * box.height };
}

async function tapGame(page: Page, x: number, y: number): Promise<void> {
  const at = await toPage(page, x, y);
  await page.touchscreen.tap(at.x, at.y);
}

async function openTitle(page: Page, seed: number): Promise<void> {
  await page.goto('/?debug=1&autoquality=off');
  await waitForScene(page, 'Title');
  await page.evaluate((s) => window.__plinkplinkboom?.setSeed(s), seed);
}

test('a tap starts the game, and a finger left on a crystal shatters it', async ({ page }) => {
  const errors = watchErrors(page);
  await openTitle(page, 21);
  await tapGame(page, 640, 300);
  await waitForScene(page, 'Run');

  const before = await getState(page);
  const target = before.field.find((c) => c.kind === 'common');
  if (!target) throw new Error('no Common crystal on the field');
  // The pulse stays where the finger last was, so one tap parks it on the crystal.
  await tapGame(page, target.x, target.y);
  await page.waitForFunction(
    (count) => (window.__plinkplinkboom?.getState().shattered ?? 0) > count,
    before.shattered,
    { timeout: 30_000 },
  );
  // Its pieces scatter for a moment, then the magnet brings them to the finger.
  await page.waitForFunction(() => (window.__plinkplinkboom?.getState().runShards ?? 0) > 0);
  await page.screenshot({ path: shot('m4-touch-run') });
  expect(errors).toEqual([]);
});

test('a tap on the pause button pauses, and a tap on Resume carries on', async ({ page }) => {
  const errors = watchErrors(page);
  await openTitle(page, 22);
  await tapGame(page, 640, 300);
  await waitForScene(page, 'Run');
  // The pause button at the right end of the HUD strip.
  await tapGame(page, 1280 - 16 - 19, 37);
  await waitForScene(page, 'Pause');
  const paused = (await getState(page)).timeLeft;
  await page.waitForTimeout(500);
  expect((await getState(page)).timeLeft).toBe(paused);
  // The Resume row of the pause overlay.
  await tapGame(page, 640, 278);
  await waitForScene(page, 'Run');
  await page.waitForFunction(
    (from) => (window.__plinkplinkboom?.getState().timeLeft ?? 0) < from,
    paused,
  );
  expect(errors).toEqual([]);
});

test('a tap on a node of the Tree buys one level', async ({ page }) => {
  const errors = watchErrors(page);
  await openTitle(page, 23);
  await tapGame(page, 640, 300);
  await waitForScene(page, 'Run');
  await page.evaluate(() => {
    window.__plinkplinkboom?.grant(100);
    window.__plinkplinkboom?.endRun();
  });
  await waitForScene(page, 'Results');
  // Any tap skips the count-up; the Upgrades button then leads to the Tree.
  await page.keyboard.press('Space');
  await waitForScene(page, 'Tree');
  const bank = (await getState(page)).bank;

  // Pulse Power, the first node of the Force branch.
  await tapGame(page, 500, 300);
  await page.waitForFunction(() => window.__plinkplinkboom?.getState().levels.power === 1);
  const after = await getState(page);
  expect(after.levels.power).toBe(1);
  expect(after.bank).toBe(bank - cost('power', 0));
  await page.screenshot({ path: shot('m4-touch-tree') });
  expect(errors).toEqual([]);
});

test('a finger dragged across the field moves the pulse with it', async ({ page, browserName }) => {
  // Only Chromium can be sent a touch that moves; the other engines only take a tap.
  test.skip(browserName !== 'chromium', 'a moving touch needs the Chromium DevTools protocol');
  const errors = watchErrors(page);
  await openTitle(page, 24);
  await tapGame(page, 640, 300);
  await waitForScene(page, 'Run');

  const start = await getState(page);
  // The heaviest crystal on the field: it has to survive a few pulses to show the damage.
  const target = [...start.field].sort((a, b) => b.hp - a.hp)[0];
  const from = await toPage(page, target.x < 640 ? 1180 : 100, 640);
  const to = await toPage(page, target.x, target.y);

  const cdp = await page.context().newCDPSession(page);
  const touch = (type: string, x: number, y: number) =>
    cdp.send('Input.dispatchTouchEvent', {
      type: type as 'touchStart' | 'touchMove' | 'touchEnd',
      touchPoints: type === 'touchEnd' ? [] : [{ x, y }],
    });
  await touch('touchStart', from.x, from.y);
  const STEPS = 12;
  for (let i = 1; i <= STEPS; i++) {
    const t = i / STEPS;
    await touch('touchMove', from.x + (to.x - from.x) * t, from.y + (to.y - from.y) * t);
    await page.waitForTimeout(16);
  }
  // The finger is still down on the crystal: the pulse followed it there and hits it.
  await page.waitForFunction(
    (c) => {
      const field = window.__plinkplinkboom?.getState().field ?? [];
      const same = field.find((f) => f.x === c.x && f.y === c.y);
      return !same || same.hp < c.hp;
    },
    target,
    { timeout: 30_000 },
  );
  await touch('touchEnd', to.x, to.y);
  // The drag moved the pulse, not the page.
  expect(await page.evaluate(() => [window.scrollX, window.scrollY])).toEqual([0, 0]);
  expect((await getState(page)).scene).toBe('Run');
  expect(errors).toEqual([]);
});
