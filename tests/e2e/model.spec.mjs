import { expect, test } from '@playwright/test';
import { watch } from '../checks.mjs';
import { counts, DONE, main, once, SAMPLE_COUNTS, status } from './fixtures.mjs';

// The real worker, runtime and model. Google Chrome, because it plays the H.264 sample clip.
test.use({ channel: 'chrome' });
test.skip(({ browserName }) => browserName !== 'chromium', 'one engine is enough for the real model');

once();

test('@model the real model counts the sample clip', async ({ page }) => {
  test.setTimeout(240_000);
  const check = watch(page);
  await page.goto('/');
  await main(page).click();
  await expect(status(page)).toHaveText(DONE, { timeout: 220_000 });
  expect(await counts(page)).toEqual(SAMPLE_COUNTS);
  check();
});
