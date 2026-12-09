import { defineConfig } from 'vitest/config';
import path from 'node:path';

/** Real AI Gateway calls with the free-tier models (npm run test:ai-live). */
export default defineConfig({
  resolve: { alias: { '@': path.resolve(import.meta.dirname, 'src') } },
  test: {
    environment: 'node',
    include: ['tests/live/**/*.test.ts'],
    setupFiles: ['tests/live/setup.ts'],
    testTimeout: 120_000,
    hookTimeout: 120_000,
    fileParallelism: false,
  },
});
