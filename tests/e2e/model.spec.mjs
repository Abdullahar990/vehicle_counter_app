import { expect, test } from '@playwright/test';
import { watch } from '../checks.mjs';
import { counts, main, once, status, WHOLE_COUNTS, WHOLE_DONE } from './fixtures.mjs';

// The real worker, runtime and model. Google Chrome, because it plays the H.264 sample clip.
test.use({ channel: 'chrome' });
test.skip(({ browserName }) => browserName !== 'chromium', 'one engine is enough for the real model');

once();

test('@model the real model counts the sample clip', async ({ page }) => {
  test.setTimeout(240_000);
  const check = watch(page);
  await page.goto('/');
  await main(page).click();
  await expect(status(page)).toHaveText(WHOLE_DONE, { timeout: 220_000 });
  expect(await counts(page)).toEqual(WHOLE_COUNTS);
  check();
});
