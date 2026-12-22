import { expect, type Page, test } from '@playwright/test';
import type { DebugState } from '../src/debug/hook';
import { SAVE_KEY } from '../src/rules/save';
import { shot } from './shots';

/**
 * The automatic switch to Low quality (SPEC section 13). It needs a renderer that is known
 * to be slow: headless Chromium draws in software, where the worst-case scene with bloom in
 * a 1920x1080 window runs far under 45 frames per second.
 */
test.skip(({ browserName }) => browserName !== 'chromium', 'needs the software renderer');
test.use({ viewport: { width: 1920, height: 1080 } });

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

async function clickGame(page: Page, x: number, y: number): Promise<void> {
  const box = await page.locator('canvas').boundingBox();
  if (!box) throw new Error('the canvas has no size');
  await page.mouse.click(box.x + (x / 1280) * box.width, box.y + (y / 720) * box.height);
}

async function canvasWidth(page: Page): Promise<number> {
  return page.evaluate(() => document.querySelector('canvas')?.width ?? 0);
}

test('a slow machine is switched to Low quality once, and told so', async ({ page }) => {
  test.setTimeout(120_000);
  const errors = watchErrors(page);
  await page.goto('/?debug=1');
  await waitForScene(page, 'Title');
  const title = await getState(page);
  expect(title.quality).toBe('high');
  expect(title.autoLow).toBe(false);
  expect(await canvasWidth(page)).toBe(1920);

  await page.evaluate(() => window.__plinkplinkboom?.worstCase());
  await waitForScene(page, 'Run');
  expect((await getState(page)).bloom).toBe(true);

  // Three slow seconds in a row, on a renderer that takes its time over each of them.
  await page.waitForFunction(() => window.__plinkplinkboom?.getState().quality === 'low', null, {
    timeout: 60_000,
  });
  const low = await getState(page);
  expect(low.autoLow).toBe(true);
  expect(low.notice).toContain('Quality set to Low');
  expect(low.bloom).toBe(false);
  expect(low.renderScale).toBe(1);
  expect(await canvasWidth(page)).toBe(1280);
  await page.screenshot({ path: shot('m4-auto-low') });

  // The setting is saved, so the next visit starts on Low.
  const saved = await page.evaluate((key) => window.localStorage.getItem(key), SAVE_KEY);
  expect(JSON.parse(saved ?? '{}').settings.quality).toBe('low');

  // Once only: a player who turns High back on keeps it, however slow the game is.
  await page.keyboard.press('Escape');
  await waitForScene(page, 'Pause');
  // The Quality row of the pause overlay.
  await clickGame(page, 640, 394);
  await page.waitForFunction(() => window.__plinkplinkboom?.getState().quality === 'high');
  await page.keyboard.press('Escape');
  await waitForScene(page, 'Run');
  await page.waitForTimeout(8_000);
  const high = await getState(page);
  expect(high.quality).toBe('high');
  expect(high.bloom).toBe(true);
  expect(errors).toEqual([]);
});

test('with autoquality=off the Quality setting stays where it is', async ({ page }) => {
  test.setTimeout(120_000);
  const errors = watchErrors(page);
  await page.goto('/?debug=1&autoquality=off');
  await waitForScene(page, 'Title');
  await page.evaluate(() => window.__plinkplinkboom?.worstCase());
  await waitForScene(page, 'Run');
  await page.waitForTimeout(8_000);
  const state = await getState(page);
  // Slow enough that the switch would have happened.
  expect(state.fps).toBeLessThan(45);
  expect(state.quality).toBe('high');
  expect(state.autoLow).toBe(false);
  expect(state.notice).toBe('');
  expect(errors).toEqual([]);
});
