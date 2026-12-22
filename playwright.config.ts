import { defineConfig } from '@playwright/test';

declare const process: { env: Record<string, string | undefined> };

/** Headless Chromium has no GPU; SwiftShader gives it a WebGL context. */
const SOFTWARE_WEBGL = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
/** `PERF_GPU=1 npm run perf` times the worst-case scene on this machine's graphics card. */
const onGpu = process.env.PERF_GPU === '1';
/**
 * A browser draws no faster than the display. `PERF_UNCAPPED=1` with `PERF_GPU=1` lifts that
 * limit, so the frame time is what a frame costs, not the display's refresh interval.
 */
const uncapped = process.env.PERF_UNCAPPED === '1';
const GPU_ARGS = ['--ignore-gpu-blocklist'];
if (uncapped) GPU_ARGS.push('--disable-frame-rate-limit', '--disable-gpu-vsync');

export default defineConfig({
  testDir: 'e2e',
  outputDir: 'test-results',
  timeout: 60_000,
  retries: 0,
  workers: 1,
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:4173',
    viewport: { width: 1280, height: 720 },
  },
  projects: [
    {
      name: 'chromium',
      testIgnore: /perf\.spec\.ts/,
      use: { browserName: 'chromium', launchOptions: { args: SOFTWARE_WEBGL } },
    },
    { name: 'firefox', testIgnore: /perf\.spec\.ts/, use: { browserName: 'firefox' } },
    { name: 'webkit', testIgnore: /perf\.spec\.ts/, use: { browserName: 'webkit' } },
    {
      // Frame times of the worst-case scene. Not part of `npm run smoke`.
      name: 'perf',
      testMatch: /perf\.spec\.ts/,
      use: {
        browserName: 'chromium',
        // A window on the real display is the surest way to get the graphics card.
        headless: !onGpu,
        launchOptions: { args: onGpu ? GPU_ARGS : SOFTWARE_WEBGL },
      },
    },
  ],
  webServer: {
    command: 'npx vite preview',
    url: 'http://localhost:4173',
    reuseExistingServer: false,
    timeout: 30_000,
  },
});
