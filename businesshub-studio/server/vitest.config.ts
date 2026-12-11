import { defineConfig } from 'vitest/config';

export default defineConfig({
  envDir: false,
  test: {
    include: ['test/**/*.test.ts'],
    setupFiles: process.env.V2_OFFLINE_GUARD === '1' ? ['./test/v2-offline-guard.mjs'] : [],
  },
});
