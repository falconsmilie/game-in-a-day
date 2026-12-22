import { expect, type Page, test } from '@playwright/test';
import type { DebugState } from '../src/debug/hook';
import { SAVE_KEY } from '../src/rules/save';
import { cost, UPGRADES, upgradeDef } from '../src/rules/upgrades';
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

async function waitForScene(page: Page, scene: string, timeout = 20_000): Promise<void> {
  await page.waitForFunction((key) => window.__plinkplinkboom?.getState().scene === key, scene, {
    timeout,
  });
}

async function openTitle(page: Page): Promise<void> {
  await page.goto('/?debug=1&autoquality=off');
  await waitForScene(page, 'Title');
}

/** Clicks a position given in the 1280x720 game, wherever the canvas sits on the page. */
async function clickGame(page: Page, x: number, y: number): Promise<void> {
  const box = await page.locator('canvas').boundingBox();
  if (!box) throw new Error('the canvas has no size');
  await page.mouse.click(box.x + (x / 1280) * box.width, box.y + (y / 720) * box.height);
}

async function moveGame(page: Page, x: number, y: number): Promise<void> {
  const box = await page.locator('canvas').boundingBox();
  if (!box) throw new Error('the canvas has no size');
  await page.mouse.move(box.x + (x / 1280) * box.width, box.y + (y / 720) * box.height);
}

async function readSave(page: Page): Promise<{ stats: { won: boolean; runs: number } } | null> {
  const text = await page.evaluate((key) => window.localStorage.getItem(key), SAVE_KEY);
  return text ? JSON.parse(text) : null;
}

/** From the Title screen of a fresh game to the Tree screen, by way of one ended run. */
async function firstRunToTree(page: Page): Promise<void> {
  await clickGame(page, 640, 300);
  await waitForScene(page, 'Run');
  await page.evaluate(() => window.__plinkplinkboom?.endRun());
  await waitForScene(page, 'Results');
  await page.keyboard.press('Space');
  await waitForScene(page, 'Tree');
}

test('buying Extra Time on the Tree costs shards and makes the next run longer', async ({
  page,
}) => {
  const errors = watchErrors(page);
  await openTitle(page);
  await firstRunToTree(page);

  const before = await getState(page);
  expect(before.levels.time).toBe(0);
  await page.evaluate(() => window.__plinkplinkboom?.grant(100));
  const bank = (await getState(page)).bank;
  expect(bank).toBe(before.bank + 100);

  // A locked node takes no shards.
  const fracture = upgradeDef('fracture');
  await clickGame(page, fracture.x, fracture.y);
  expect((await getState(page)).bank).toBe(bank);
  expect((await getState(page)).levels.fracture).toBe(0);

  const time = upgradeDef('time');
  await clickGame(page, time.x, time.y);
  const bought = await getState(page);
  expect(bought.levels.time).toBe(1);
  expect(bought.bank).toBe(bank - cost('time', 0));
  await page.waitForTimeout(300);
  await page.screenshot({ path: shot('m3-tree') });

  // The stat change: a run is now 50 s, not 45 s.
  await page.keyboard.press('Space');
  await waitForScene(page, 'Run');
  const run = await getState(page);
  expect(run.timeLeft).toBeGreaterThan(49);
  expect(run.timeLeft).toBeLessThanOrEqual(50);
  expect(errors).toEqual([]);
});

test('holding the button on a node keeps buying', async ({ page }) => {
  const errors = watchErrors(page);
  await openTitle(page);
  await firstRunToTree(page);
  await page.evaluate(() => window.__plinkplinkboom?.grant(100000));

  const power = upgradeDef('power');
  await moveGame(page, power.x, power.y);
  await page.mouse.down();
  await page.waitForFunction(() => (window.__plinkplinkboom?.getState().levels.power ?? 0) >= 4);
  await page.mouse.up();
  const levels = (await getState(page)).levels.power;
  await page.waitForTimeout(400);
  // Letting go stops it.
  expect((await getState(page)).levels.power).toBe(levels);
  expect(errors).toEqual([]);
});

test('the save survives a reload', async ({ page }) => {
  const errors = watchErrors(page);
  await openTitle(page);
  await firstRunToTree(page);
  await page.evaluate(() => window.__plinkplinkboom?.grant(500));
  const wide = upgradeDef('wide');
  await clickGame(page, wide.x, wide.y);
  await clickGame(page, wide.x, wide.y);
  const saved = await getState(page);
  expect(saved.levels.wide).toBe(2);

  await page.reload();
  await waitForScene(page, 'Title');
  const loaded = await getState(page);
  expect(loaded.bank).toBe(saved.bank);
  expect(loaded.levels).toEqual(saved.levels);
  expect((await readSave(page))?.stats.runs).toBe(1);

  // With a save, the Title screen leads to the Tree, not to a first run.
  await clickGame(page, 640, 300);
  await waitForScene(page, 'Tree');
  expect(errors).toEqual([]);
});

test('a corrupt save starts a fresh game without an error', async ({ page }) => {
  const errors = watchErrors(page);
  await openTitle(page);
  for (const text of ['{"version":1,"bank":', 'not json', '{"version":99,"bank":5,"levels":{}}']) {
    await page.evaluate(
      ([key, value]) => window.localStorage.setItem(key, value),
      [SAVE_KEY, text],
    );
    await page.reload();
    await waitForScene(page, 'Title');
    const state = await getState(page);
    expect(state.bank).toBe(0);
    expect(Object.values(state.levels).every((level) => level === 0)).toBe(true);
  }

  // A fresh game: the Title click starts a first run.
  await clickGame(page, 640, 300);
  await waitForScene(page, 'Run');
  expect((await getState(page)).timeLeft).toBeGreaterThan(44);
  expect(errors).toEqual([]);
});

test('Esc pauses the run and Esc resumes it', async ({ page }) => {
  const errors = watchErrors(page);
  await openTitle(page);
  await clickGame(page, 640, 300);
  await waitForScene(page, 'Run');
  await page.waitForTimeout(400);

  await page.keyboard.press('Escape');
  await waitForScene(page, 'Pause');
  const paused = (await getState(page)).timeLeft;
  expect(paused).toBeGreaterThan(40);
  await page.waitForTimeout(700);
  expect((await getState(page)).timeLeft).toBe(paused);
  await page.screenshot({ path: shot('m3-pause') });

  await page.keyboard.press('Escape');
  await waitForScene(page, 'Run');
  await page.waitForTimeout(500);
  expect((await getState(page)).timeLeft).toBeLessThan(paused);
  expect(errors).toEqual([]);
});

test('Screen shake Off stops every shake, and the setting is saved', async ({ page }) => {
  const errors = watchErrors(page);
  await openTitle(page);
  await page.evaluate(() => window.__plinkplinkboom?.setSeed(21));
  await clickGame(page, 640, 300);
  await waitForScene(page, 'Run');

  /** Parks on a Common crystal until one more crystal has shattered. */
  const shatterOne = async () => {
    const before = await getState(page);
    const target = before.field.find((c) => c.kind === 'common');
    if (!target) throw new Error('no Common crystal on the field');
    await moveGame(page, target.x, target.y);
    await page.waitForFunction(
      (count) => (window.__plinkplinkboom?.getState().shattered ?? 0) > count,
      before.shattered,
      { timeout: 30_000 },
    );
  };

  // On by default: a shatter shakes the screen.
  await shatterOne();
  const shaken = (await getState(page)).shakes;
  expect(shaken).toBeGreaterThan(0);

  await page.keyboard.press('Escape');
  await waitForScene(page, 'Pause');
  // The Screen shake row of the pause overlay.
  await clickGame(page, 640, 452);
  await page.keyboard.press('Escape');
  await waitForScene(page, 'Run');
  await shatterOne();
  await shatterOne();
  expect((await getState(page)).shakes).toBe(shaken);

  const saved = await page.evaluate((key) => window.localStorage.getItem(key), SAVE_KEY);
  expect(JSON.parse(saved ?? '{}').settings.shake).toBe(false);
  expect(errors).toEqual([]);
});

test('M mutes: no sound starts while muted, and the setting survives a reload', async ({
  page,
}) => {
  const errors = watchErrors(page);
  await openTitle(page);
  await clickGame(page, 640, 300);
  await waitForScene(page, 'Run');
  // Park the pointer in the HUD strip, where the pulse hits nothing and ticks every time.
  await moveGame(page, 640, 40);
  // Without Web Audio there are no sounds to count; the setting itself is still checked.
  const audible = await hasWebAudio(page);
  if (audible) {
    await page.waitForFunction(() => window.__plinkplinkboom?.getState().audio.ready === true);
  }
  const played = async () => (await getState(page)).audio.played;
  const waitForMoreThan = async (count: number) => {
    if (!audible) return;
    await page.waitForFunction(
      (n) => (window.__plinkplinkboom?.getState().audio.played ?? 0) > n,
      count,
      { timeout: 20_000 },
    );
  };
  /** Waits until the run timer has dropped by `seconds` of game time. */
  const playFor = async (seconds: number) => {
    const from = (await getState(page)).timeLeft;
    await page.waitForFunction(
      (until) => (window.__plinkplinkboom?.getState().timeLeft ?? 0) <= until,
      from - seconds,
      { timeout: 20_000 },
    );
  };

  await waitForMoreThan(await played());

  await page.keyboard.press('m');
  expect((await getState(page)).muted).toBe(true);
  const whileMuted = await played();
  await playFor(2);
  expect(await played()).toBe(whileMuted);

  await page.keyboard.press('m');
  expect((await getState(page)).muted).toBe(false);
  await waitForMoreThan(whileMuted);

  // The mute button in the HUD strip does the same as the key.
  await clickGame(page, 1280 - 16 - 19 - 48, 37);
  expect((await getState(page)).muted).toBe(true);
  await page.reload();
  await waitForScene(page, 'Title');
  expect((await getState(page)).muted).toBe(true);
  expect(errors).toEqual([]);
});

test('"Reset progress" on the Title screen wipes the save after a second click', async ({
  page,
}) => {
  const errors = watchErrors(page);
  await openTitle(page);
  await firstRunToTree(page);
  await page.evaluate(() => window.__plinkplinkboom?.grant(500));
  await page.reload();
  await waitForScene(page, 'Title');
  expect((await getState(page)).bank).toBeGreaterThanOrEqual(500);

  // "Reset progress" sits at the bottom of the Title screen.
  await clickGame(page, 640, 660);
  await page.waitForTimeout(200);
  expect((await getState(page)).bank).toBeGreaterThanOrEqual(500);
  await clickGame(page, 640, 660);
  await page.waitForFunction(() => window.__plinkplinkboom?.getState().bank === 0);
  await waitForScene(page, 'Title');
  expect((await readSave(page))?.stats.runs).toBe(0);
  expect(errors).toEqual([]);
});

test('a forced Core break reaches the Win screen', async ({ page }) => {
  const errors = watchErrors(page);
  await openTitle(page);

  // Force it: every upgrade at its maximum, then park on the Core with time sped up.
  const levels = UPGRADES.map((def) => [def.id, def.maxLevel] as const);
  await page.evaluate((all) => {
    for (const [id, level] of all) window.__plinkplinkboom?.setLevel(id, level);
    window.__plinkplinkboom?.setSeed(7);
  }, levels);
  expect((await getState(page)).levels.core).toBe(1);

  await page.evaluate(() => window.__plinkplinkboom?.startRun());
  await waitForScene(page, 'Run');
  const start = await getState(page);
  const core = start.field.find((c) => c.kind === 'core');
  expect(core).toMatchObject({ x: 640, y: 400, hp: 50000 });
  await moveGame(page, 640, 400);
  await page.waitForTimeout(600);
  await page.screenshot({ path: shot('m3-core') });

  await page.evaluate(() => window.__plinkplinkboom?.setTimeScale(12));
  await page.waitForFunction(() => window.__plinkplinkboom?.getState().ended === true, null, {
    timeout: 45_000,
  });
  await page.evaluate(() => window.__plinkplinkboom?.setTimeScale(1));
  // The explosion plays for 1.5 s before the Win screen. It has more than 200 particles
  // (SPEC section 8) and never more than the cap of 600 (SPEC section 13).
  let mostParticles = 0;
  for (;;) {
    const state = await getState(page);
    if (state.scene !== 'Run') break;
    mostParticles = Math.max(mostParticles, state.particles);
    await page.waitForTimeout(40);
  }
  expect(mostParticles).toBeGreaterThanOrEqual(200);
  expect(mostParticles).toBeLessThanOrEqual(600);
  await waitForScene(page, 'Win', 20_000);
  await page.waitForTimeout(300);
  await page.screenshot({ path: shot('m3-win') });
  expect((await readSave(page))?.stats.won).toBe(true);

  // "Keep playing" goes back to the Tree with everything still owned.
  await page.keyboard.press('Space');
  await waitForScene(page, 'Tree');
  expect((await getState(page)).levels.core).toBe(1);
  expect(errors).toEqual([]);
});
