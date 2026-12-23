import { expect, fake, finish, info, main, sheet, test } from './fixtures.mjs';

async function shot(page, name) {
  await page.evaluate(async () => { await document.fonts.ready; await document.getElementById('poster').decode(); });
  await expect(page).toHaveScreenshot(`${name}.png`);
}

for (const colorScheme of ['light', 'dark']) {
  test.describe(`@screens ${colorScheme}`, () => {
    test.use({ colorScheme });
    test.beforeEach(async ({ page }) => {
      // A clock that steps 50 ms per reading, so the time per frame is the same in every run.
      await page.addInitScript(() => { let t = 0; performance.now = () => (t += 50); });
      await page.emulateMedia({ reducedMotion: 'reduce', colorScheme });
    });

    test('idle and info sheet', async ({ page }) => {
      await page.goto('/');
      await shot(page, `idle-${colorScheme}`);
      await info(page).click();
      await expect(sheet(page)).toBeVisible();
      await shot(page, `info-${colorScheme}`);
    });

    test('running and done', async ({ page }) => {
      await page.goto('/');
      await fake(page, { holdAt: 90 });
      await main(page).click();
      await expect(main(page)).toHaveText('Counting, 7 of 14 s');
      await shot(page, `running-${colorScheme}`);
      await finish(page);
      await shot(page, `done-${colorScheme}`);
    });
  });
}
