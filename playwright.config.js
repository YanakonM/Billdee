import { defineConfig, devices } from '@playwright/test';
import { DEV_TEST_TOKEN } from './src/license/testKey.js';
import { LICENSE_STORAGE_KEY } from './src/license/licenseStore.js';

const BASE_URL = 'http://localhost:4174';

// Chrome on Linux can't write Thai file names (PDF downloads) under the
// POSIX "C" locale and falls back to "download" — run it with UTF-8.
if (!/utf-?8/i.test(process.env.LC_ALL || process.env.LANG || '')) process.env.LANG = 'C.UTF-8';

// E2E suite for Billdee. Runs against a production build (`vite build
// --mode e2e`, identical apart from trusting the test license key) served by
// `vite preview`. Each test gets a fresh browser context → fresh IndexedDB →
// clean app state.
export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: [['html', { open: 'never' }], ['list']],

  use: {
    baseURL: BASE_URL,
    // Every test starts licensed (test key, trusted only by the e2e build).
    // e2e/license.spec.js clears this to test the activation screen.
    storageState: {
      cookies: [],
      origins: [{ origin: BASE_URL, localStorage: [{ name: LICENSE_STORAGE_KEY, value: DEV_TEST_TOKEN }] }],
    },
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },

  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
  ],

  webServer: {
    // --mode e2e: same app as production, but it also trusts the public test
    // license key (src/license/testKey.js) so the tests can unlock it.
    command: 'npx vite build --mode e2e && npm run preview -- --port 4174 --strictPort',
    url: BASE_URL,
    reuseExistingServer: !process.env.CI,
    timeout: 180 * 1000,
  },
});
