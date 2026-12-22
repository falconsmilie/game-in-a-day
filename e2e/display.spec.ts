import { expect, type Page, test } from '@playwright/test';
import type { DebugState } from '../src/debug/hook';
import { cost, upgradeDef } from '../src/rules/upgrades';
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

async function waitForScene(page: Page, scene: string): Promise<void> {
  await page.waitForFunction((key) => window.__plinkplinkboom?.getState().scene === key, scene, {
    timeout: 20_000,
  });
}

/** The canvas's own pixel size, which is what the game is drawn at. */
async function canvasSize(page: Page): Promise<{ width: number; height: number }> {
  return page.evaluate(() => {
    const canvas = document.querySelector('canvas');
    return { width: canvas?.width ?? 0, height: canvas?.height ?? 0 };
  });
}

async function waitForCanvasWidth(page: Page, width: number): Promise<void> {
  await page.waitForFunction((w) => document.querySelector('canvas')?.width === w, width, {
    timeout: 10_000,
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

test.describe('in a 1920x1080 window', () => {
  test.use({ viewport: { width: 1920, height: 1080 } });

  test('the game is drawn at 1920x1080 and the pointer still lands where it points', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    await page.goto('/?debug=1&autoquality=off');
    await waitForScene(page, 'Title');
    expect(await canvasSize(page)).toEqual({ width: 1920, height: 1080 });
    expect((await getState(page)).renderScale).toBe(1.5);
    await page.evaluate(() => window.__plinkplinkboom?.setSeed(4));

    await clickGame(page, 640, 300);
    await waitForScene(page, 'Run');
    const start = await getState(page);
    expect(start.crystals).toBe(12);
    // Crystals are still placed on the 1280x720 playfield, not on the canvas pixels.
    for (const c of start.field) {
      expect(c.x).toBeLessThanOrEqual(1280);
      expect(c.y).toBeLessThanOrEqual(720);
    }
    await shatterACommon(page);
    await page.screenshot({ path: shot('m3-run-1080p') });
    expect(errors).toEqual([]);
  });

  test('Quality Low draws at 1280x720, High goes back, and the run carries on', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    await page.goto('/?debug=1&autoquality=off');
    await waitForScene(page, 'Title');
    await page.evaluate(() => window.__plinkplinkboom?.setSeed(5));
    await clickGame(page, 640, 300);
    await waitForScene(page, 'Run');
    // High quality on WebGL has the bloom pass.
    expect((await getState(page)).bloom).toBe(true);

    await page.keyboard.press('Escape');
    await waitForScene(page, 'Pause');
    // The Quality row of the pause overlay.
    await clickGame(page, 640, 394);
    await waitForCanvasWidth(page, 1280);
    expect(await canvasSize(page)).toEqual({ width: 1280, height: 720 });
    expect((await getState(page)).renderScale).toBe(1);
    await page.screenshot({ path: shot('m3-pause-low') });

    // Play on Low: the canvas is stretched now, and the pointer must still be right.
    await page.keyboard.press('Escape');
    await waitForScene(page, 'Run');
    await shatterACommon(page);
    // Low quality turns the bloom off.
    expect((await getState(page)).bloom).toBe(false);

    await page.keyboard.press('Escape');
    await waitForScene(page, 'Pause');
    await clickGame(page, 640, 394);
    await waitForCanvasWidth(page, 1920);
    await page.keyboard.press('Escape');
    await waitForScene(page, 'Run');
    await shatterACommon(page);
    expect((await getState(page)).bloom).toBe(true);
    expect(errors).toEqual([]);
  });

  test('the Tree is drawn at 1920x1080 and a node can be bought', async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto('/?debug=1&autoquality=off');
    await waitForScene(page, 'Title');
    await page.evaluate(() => window.__plinkplinkboom?.grant(5000));
    await clickGame(page, 640, 300);
    await waitForScene(page, 'Tree');

    const wide = upgradeDef('wide');
    await clickGame(page, wide.x, wide.y);
    const state = await getState(page);
    expect(state.levels.wide).toBe(1);
    expect(state.bank).toBe(5000 - cost('wide', 0));
    await page.waitForTimeout(300);
    await page.screenshot({ path: shot('m3-tree-1080p') });
    expect(errors).toEqual([]);
  });
});

test('resizing the window changes the size the game is drawn at', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/?debug=1&autoquality=off');
  await waitForScene(page, 'Title');
  expect(await canvasSize(page)).toEqual({ width: 1280, height: 720 });
  await page.evaluate(() => window.__plinkplinkboom?.grant(5000));
  await clickGame(page, 640, 300);
  await waitForScene(page, 'Tree');

  await page.setViewportSize({ width: 2560, height: 1440 });
  await waitForCanvasWidth(page, 2560);
  expect(await canvasSize(page)).toEqual({ width: 2560, height: 1440 });
  expect((await getState(page)).renderScale).toBe(2);

  // Still the same Tree, and its nodes are where the layout says.
  const power = upgradeDef('power');
  await clickGame(page, power.x, power.y);
  expect((await getState(page)).levels.power).toBe(1);

  await page.setViewportSize({ width: 1280, height: 720 });
  await waitForCanvasWidth(page, 1280);
  await clickGame(page, power.x, power.y);
  expect((await getState(page)).levels.power).toBe(2);
  expect(errors).toEqual([]);
});
