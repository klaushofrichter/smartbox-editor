import { defineConfig, devices } from '@playwright/test';

// The built app as GitHub Pages serves it (under /smartbox-editor/). No pedal is needed:
// - chromium runs every flow against a simulated pedal behind WebMIDI (e2e/fake-midi.entry.ts), and the demo;
// - firefox, iphone (WebKit) and pixel cover the page without a pedal: the notes, the demo, the terms, accessibility.
// A test that passes only on a second try is a failure: no retries, and flaky tests fail the run.
// `npm run screenshots` renders the README's screenshots into docs/screenshots/.
const withoutPedal = /(demo|a11y)\.spec\.ts/;

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  failOnFlakyTests: true,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  globalSetup: './e2e/global-setup.ts',
  use: { baseURL: 'http://localhost:4173/smartbox-editor/', trace: 'retain-on-failure' },
  // Always a fresh build, never a server that happens to be running: it could serve an older build. `exec` makes
  // the preview server the process Playwright stops at the end; without it the server outlives the tests.
  webServer: {
    command: 'node node_modules/vite/bin/vite.js build && exec node node_modules/vite/bin/vite.js preview --port 4173 --strictPort',
    url: 'http://localhost:4173/smartbox-editor/',
    reuseExistingServer: false,
    gracefulShutdown: { signal: 'SIGTERM', timeout: 2000 },
  },
  projects: [
    { name: 'chromium', testIgnore: /screenshots\.spec\.ts/, use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
    { name: 'pixel', testMatch: withoutPedal, use: { ...devices['Pixel 7'] } },
    { name: 'iphone', testMatch: withoutPedal, use: { ...devices['iPhone 15'] } },
    { name: 'firefox', testMatch: withoutPedal, use: { ...devices['Desktop Firefox'], viewport: { width: 1440, height: 900 } } },
    { name: 'screenshots', testMatch: /screenshots\.spec\.ts/, use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 } },
  ],
});
