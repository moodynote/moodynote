import { defineConfig, devices } from '@playwright/test';

const PORT = 4173;

const DEVICE_BY_BROWSER = {
  chromium: 'Desktop Chrome',
  firefox: 'Desktop Firefox',
  webkit: 'Desktop Safari',
} as const;

// Bits of Firefox's pointer capability preferences.
const POINTER_IS_FINE = 0x02;
const POINTER_HOVERS = 0x04;

// Headless Firefox on Linux reports no pointing device before Firefox 161 (bugzilla.mozilla.org
// 2083712), and the suite moves a mouse.
const FIREFOX_MOUSE_PREFERENCES = {
  'ui.primaryPointerCapabilities': POINTER_IS_FINE | POINTER_HOVERS,
  'ui.allPointerCapabilities': POINTER_IS_FINE | POINTER_HOVERS,
};

export default defineConfig({
  testDir: './e2e',
  // Not Playwright's default *.spec.ts, which Vitest collects.
  testMatch: '**/*.e2e.ts',
  // One worker: every test signs into the same instance and writes to the same board.
  workers: 1,
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  // list in CI too: a run cut short still shows how far it got and what took the time.
  reporter: process.env.CI ? [['list'], ['github'], ['html', { open: 'never' }]] : [['list']],
  timeout: 30_000,
  // Ends the run before the CI job's own limit: a run Playwright stops still writes its report.
  globalTimeout: process.env.CI ? 20 * 60_000 : 0,
  expect: { timeout: 10_000 },

  use: {
    baseURL: `http://localhost:${String(PORT)}`,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    // The application moves nothing under reduced motion, so no test waits on an animation.
    contextOptions: { reducedMotion: 'reduce' },
  },

  // Chromium alone unless E2E_BROWSERS names more, so only the browsers named need installing.
  projects: (process.env.E2E_BROWSERS ?? 'chromium')
    .split(',')
    .map((name) => name.trim())
    .filter((name): name is keyof typeof DEVICE_BY_BROWSER => name in DEVICE_BY_BROWSER)
    .map((name) => ({
      name,
      use: {
        ...devices[DEVICE_BY_BROWSER[name]],
        ...(name === 'firefox'
          ? { launchOptions: { firefoxUserPrefs: FIREFOX_MOUSE_PREFERENCES } }
          : {}),
      },
    })),

  // Playwright starts only the web server: the API must already be listening.
  webServer: {
    command: `pnpm exec vite preview --port ${String(PORT)} --strictPort`,
    url: `http://localhost:${String(PORT)}`,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
    // A board's state vector travels in a header, which can pass the 16 KB Node reads by default.
    env: { NODE_OPTIONS: '--max-http-header-size=262144' },
  },
});
