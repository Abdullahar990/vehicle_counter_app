/* glass-kit tests 1.0.0. Master copy: ui-kit/tests/playwright.base.mjs */
import { defineConfig, devices } from '@playwright/test';

const local = !process.env.CI;
const phone = { viewport: { width: 390, height: 844 }, hasTouch: true, deviceScaleFactor: 2 };
const desktop = { viewport: { width: 1440, height: 900 } };
// This Mac tests with the installed Chrome. GitHub runs Chromium, Firefox and WebKit.
const engines = local ? { chromium: { ...devices['Desktop Chrome'], channel: 'chrome' } }
  : { chromium: devices['Desktop Chrome'], firefox: devices['Desktop Firefox'], webkit: devices['Desktop Safari'] };

export const base = ({ port, command, env, ...rest }) => defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  forbidOnly: !local,
  retries: 0, // a flaky test is a bug to fix, not to hide
  workers: local ? 3 : 2,
  timeout: 45_000,
  expect: { timeout: 10_000, toHaveScreenshot: { maxDiffPixelRatio: 0.01, animations: 'disabled' } },
  reporter: local ? 'line' : [['list'], ['html', { open: 'never' }]],
  snapshotPathTemplate: '{testDir}/screens/{arg}-{projectName}{ext}',
  use: { baseURL: `http://127.0.0.1:${port}`, trace: 'retain-on-failure' },
  webServer: { command, url: `http://127.0.0.1:${port}`, reuseExistingServer: false, timeout: 120_000, env },
  projects: Object.entries(engines).flatMap(([name, use]) => [
    // Screenshots are compared in Chromium only, and only on GitHub, where fonts are always the same.
    { name: `${name}-1440`, use: { ...use, ...desktop }, grepInvert: name === 'chromium' && !local ? undefined : /@screens/ },
    { name: `${name}-390`, use: { ...use, ...phone }, grepInvert: name === 'chromium' && !local ? undefined : /@screens/ },
  ]),
  ...rest,
});
