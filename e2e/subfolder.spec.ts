import { expect, test } from '@playwright/test';

/**
 * The build has to run from any folder of a static host, not only from the site root.
 * Here it is served under /games/plink/ and every request outside that folder fails, so a
 * single path from the site root in the HTML, the scripts, the CSS or a lazy chunk breaks
 * the page.
 */
const FOLDER = '/games/plink/';

test('the build runs when it is served from a subfolder', async ({ page, baseURL }) => {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(String(error)));

  const served: string[] = [];
  const refused: string[] = [];
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (!url.pathname.startsWith(FOLDER)) {
      refused.push(url.pathname);
      await route.abort();
      return;
    }
    // The same file, from where the preview server really has it.
    const inside = url.pathname.slice(FOLDER.length);
    served.push(inside);
    const response = await page.request.fetch(`${baseURL}/${inside}${url.search}`);
    await route.fulfill({ response });
  });

  await page.goto(`${FOLDER}?debug=1&autoquality=off`);
  await page.waitForFunction(() => window.__plinkplinkboom?.getState().scene === 'Title');
  // The fonts come from the CSS, by a path of their own.
  const fonts = await page.evaluate(() => [
    document.fonts.check('700 32px Rajdhani'),
    document.fonts.check('700 32px "JetBrains Mono"'),
  ]);
  expect(fonts).toEqual([true, true]);

  // The click loads the sound chunk, which is fetched on demand.
  await page.mouse.click(640, 300);
  await page.waitForFunction(() => window.__plinkplinkboom?.getState().scene === 'Run');
  const from = await page.evaluate(() => window.__plinkplinkboom?.getState().timeLeft ?? 0);
  await page.waitForFunction(
    (start) => (window.__plinkplinkboom?.getState().timeLeft ?? 0) < start - 1,
    from,
  );
  if (await page.evaluate(() => typeof AudioContext !== 'undefined')) {
    await page.waitForFunction(() => window.__plinkplinkboom?.getState().audio.ready === true);
  }

  expect(refused).toEqual([]);
  expect(served.some((path) => path.endsWith('.js'))).toBe(true);
  expect(served.some((path) => path.endsWith('.css'))).toBe(true);
  expect(served.some((path) => path.endsWith('.woff2'))).toBe(true);
  expect(served.filter((path) => path.includes('ZzFX')).length).toBe(1);
  expect(errors).toEqual([]);
});
