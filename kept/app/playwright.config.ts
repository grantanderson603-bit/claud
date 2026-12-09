import { defineConfig, devices } from '@playwright/test';

const PORT = 3210;

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 30_000,
  expect: { timeout: 7_000 },
  fullyParallel: true,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
    // Chromium is pre-installed on this machine as Google Chrome.
    launchOptions: {
      executablePath: process.env.PLAYWRIGHT_CHROME ?? '/usr/bin/google-chrome',
      // A fake microphone for Voice Mode tests.
      args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'],
    },
    permissions: ['microphone', 'clipboard-read', 'clipboard-write'],
    serviceWorkers: 'block',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 }, channel: undefined } },
    { name: 'iphone', use: { ...devices['iPhone 14'], browserName: 'chromium', defaultBrowserType: 'chromium' } },
  ],
  // The real server build. Every /api/ai call is answered by route mocks in the
  // tests; the server itself is started WITHOUT the proxy setting, so it could
  // not reach the AI Gateway even if a mock were missing.
  webServer: {
    // Uses the build made by `npm run build:e2e` (no Supabase keys → "this device only" mode).
    command: `npx next start -p ${PORT}`,
    port: PORT,
    reuseExistingServer: false,
    timeout: 120_000,
    env: { KEPT_DIST_DIR: '.next-e2e', AI_GATEWAY_API_KEY: 'e2e-not-a-key', NODE_USE_ENV_PROXY: '' },
  },
});
