import { expect, type Page, test } from '@playwright/test';
import type { DebugState } from '../src/debug/hook';
import { upgradeDef } from '../src/rules/upgrades';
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

async function waitForScene(page: Page, scene: string, timeout = 20_000): Promise<void> {
  await page.waitForFunction((key) => window.__plinkplinkboom?.getState().scene === key, scene, {
    timeout,
  });
}

/** A position in the 1280x720 game as a position on the page, wherever the canvas sits. */
async function toPage(page: Page, x: number, y: number): Promise<{ x: number; y: number }> {
  const box = await page.locator('canvas').boundingBox();
  if (!box) throw new Error('the canvas has no size');
  return { x: box.x + (x / 1280) * box.width, y: box.y + (y / 720) * box.height };
}

async function clickGame(page: Page, x: number, y: number): Promise<void> {
  const point = await toPage(page, x, y);
  await page.mouse.click(point.x, point.y);
}

/**
 * Parks the pointer on a Common crystal and waits for the pulse to shatter it. That is
 * 0.8 s of game time; the wait is long because software rendering at this size runs the
 * game well below full speed.
 */
async function shatterACommon(page: Page): Promise<void> {
  const before = await getState(page);
  const target = before.field.find((c) => c.kind === 'common');
  if (!target) throw new Error('no Common crystal on the field');
  const point = await toPage(page, target.x, target.y);
  await page.mouse.move(point.x, point.y, { steps: 4 });
  await page.waitForFunction(
    (count) => (window.__plinkplinkboom?.getState().shattered ?? 0) > count,
    before.shattered,
    { timeout: 30_000 },
  );
}

/**
 * Plays the whole loop once: a run with a shatter, Results, a purchase on the Tree, the
 * pause overlay, and a second run.
 */
async function playTheLoop(page: Page): Promise<void> {
  await clickGame(page, 640, 300);
  await waitForScene(page, 'Run');
  await shatterACommon(page);

  await page.keyboard.press('Escape');
  await waitForScene(page, 'Pause');
  await page.keyboard.press('Escape');
  await waitForScene(page, 'Run');

  await page.evaluate(() => window.__plinkplinkboom?.endRun());
  await waitForScene(page, 'Results');
  await page.keyboard.press('Space');
  await waitForScene(page, 'Tree');
  await page.evaluate(() => window.__plinkplinkboom?.grant(100));
  const power = upgradeDef('power');
  await clickGame(page, power.x, power.y);
  expect((await getState(page)).levels.power).toBe(1);

  await page.keyboard.press('Space');
  await waitForScene(page, 'Run');
  await shatterACommon(page);
}

test('with no WebGL the game falls back to Canvas and runs with no bloom and no errors', async ({
  page,
}) => {
  const errors = watchErrors(page);
  // Take WebGL away before the page loads, as on a machine that cannot create a context.
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    const blocked = function (this: HTMLCanvasElement, kind: string, options?: unknown) {
      if (kind.includes('webgl')) return null;
      return Reflect.apply(original, this, [kind, options]);
    };
    Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', { value: blocked });
  });
  await page.goto('/?debug=1&autoquality=off');
  await waitForScene(page, 'Title');
  await page.evaluate(() => window.__plinkplinkboom?.setSeed(11));
  expect((await getState(page)).renderer).toBe('canvas');

  await playTheLoop(page);
  const state = await getState(page);
  expect(state.renderer).toBe('canvas');
  expect(state.bloom).toBe(false);
  await page.screenshot({ path: shot('m4-canvas-fallback') });
  expect(errors).toEqual([]);
});

test('on Low quality the game runs with no bloom and no errors', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/?debug=1&autoquality=off');
  await waitForScene(page, 'Title');
  await page.evaluate(() => window.__plinkplinkboom?.setSeed(12));

  // Switch to Low in the pause overlay of the first run, then start over from the Title.
  await clickGame(page, 640, 300);
  await waitForScene(page, 'Run');
  expect((await getState(page)).bloom).toBe(true);
  await page.keyboard.press('Escape');
  await waitForScene(page, 'Pause');
  // The Quality row of the pause overlay.
  await clickGame(page, 640, 394);
  await page.waitForFunction(() => window.__plinkplinkboom?.getState().quality === 'low');
  await page.reload();
  await waitForScene(page, 'Title');
  expect((await getState(page)).quality).toBe('low');
  await page.evaluate(() => window.__plinkplinkboom?.setSeed(12));

  await playTheLoop(page);
  const state = await getState(page);
  expect(state.renderer).toBe('webgl');
  expect(state.quality).toBe('low');
  expect(state.bloom).toBe(false);
  expect(state.renderScale).toBe(1);
  await page.screenshot({ path: shot('m4-low-quality') });
  expect(errors).toEqual([]);
});
