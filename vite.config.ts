import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Relative base so dist/ works from a subfolder on a static host.
  base: './',
  build: {
    // Phaser alone is larger than Vite's default 500 kB warning.
    chunkSizeWarningLimit: 2500,
  },
  preview: {
    port: 4173,
    strictPort: true,
  },
  test: {
    include: ['tests/**/*.test.ts'],
    passWithNoTests: true,
  },
});
