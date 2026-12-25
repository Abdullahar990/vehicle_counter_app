import { expectBlur, expectGlassContrast, expectScrollbars, expectSheetKeyboard, withoutBackdropFilter } from '../checks.mjs';
import { DONE, expect, fake, finish, info, main, sheet, status, test } from './fixtures.mjs';

// The checks put style tags into the page, which the site's own policy would refuse.
test.describe('contrast', () => {
  test.use({ bypassCSP: true });
  for (const colorScheme of ['light', 'dark']) {
    test(`${colorScheme}: text keeps its contrast on every piece of glass`, async ({ page }) => {
      await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
      await finish(page);
      for (const glass of ['.top', '.counts', '.dock']) await expectGlassContrast(page, glass);
      await info(page).click();
      await expectGlassContrast(page, '.sheet');
      await page.keyboard.press('Escape');
      await fake(page, { holdAt: 16 });
      await main(page).click();
      await expect(main(page)).toHaveText('Counting, 1 of 2 s');
      await expectGlassContrast(page, '.dock');
      await page.goto('/');
      await fake(page, { failures: 1 });
      await main(page).click();
      await expect(main(page)).toHaveText('Try again');
      await expectGlassContrast(page, '.dock');
    });
  }

  for (const colorScheme of ['light', 'dark']) {
    test(`${colorScheme}: the glass still blurs when the lens cannot draw`, async ({ page }) => {
      await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
      await page.goto('/');
      for (const glass of ['.top', '.counts', '.dock']) await expectBlur(page, glass);
      await info(page).click();
      await expectBlur(page, '.sheet');
    });
  }

  test('no backdrop-filter: solid panels and counting works', async ({ page }) => {
    await withoutBackdropFilter(page);
    await finish(page);
    expect(await solid(page)).toBe(true);
  });
});

const solid = (page) => page.locator('.dock').evaluate((el) => {
  const s = getComputedStyle(el);
  return s.backdropFilter === 'none' || s.webkitBackdropFilter === 'none';
});

test('no page or sheet shows a raw scrollbar', async ({ page }) => {
  for (const [width, height] of [[390, 844], [320, 640]]) {
    await page.setViewportSize({ width, height });
    await page.goto('/');
    await expectScrollbars(page);
    await info(page).click();
    await expectScrollbars(page);
    await expect(page.locator('#sheet > .sheet-scroll')).toBeVisible();
  }
});

test('at most four elements refract', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('[data-refract]')).toHaveCount(4);
});

test('keyboard: the sheet holds focus, Esc returns it', async ({ page }) => {
  await page.goto('/');
  await expectSheetKeyboard(page, info(page), sheet(page));
});

test('the whole journey by keyboard', async ({ page, browserName }) => {
  test.skip(browserName === 'webkit', 'Safari tabs to buttons only with a system setting');
  await page.goto('/');
  const order = [info(page), page.getByRole('slider'), main(page)];
  const seen = [];
  for (let i = 0; i < 6 && seen.length < order.length; i++) {
    await page.keyboard.press('Tab');
    if (await order[seen.length].evaluate((el) => el === document.activeElement)) seen.push(i);
  }
  expect(seen.length).toBe(order.length);
  await page.keyboard.press('Enter');
  await expect(status(page)).toHaveText(DONE);
});

test('the theme follows the system, and the switch is remembered and applied before paint', async ({ page }) => {
  await page.addInitScript(() => {
    new MutationObserver((_, watcher) => {
      if (!document.body) return;
      window.themeAtFirstPaint = document.documentElement.dataset.theme;
      watcher.disconnect();
    }).observe(document, { childList: true, subtree: true });
  });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await info(page).click();
  await page.getByRole('switch', { name: 'Dark appearance' }).check();
  await page.reload();
  expect(await page.evaluate(() => window.themeAtFirstPaint)).toBe('dark');
});

test('reduced motion: nothing animates and counting works', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await finish(page);
  expect(await main(page).evaluate((el) => parseFloat(getComputedStyle(el).transitionDuration))).toBeLessThan(0.01);
});

test('more contrast: solid panels and counting works', async ({ page }) => {
  await page.emulateMedia({ contrast: 'more' });
  await finish(page);
  expect(await solid(page)).toBe(true);
});

test('forced colours: panels are outlined and counting works', async ({ page, browserName }) => {
  await page.emulateMedia({ forcedColors: 'active' });
  await finish(page);
  if (browserName === 'webkit') return; // has no forced-colours mode to switch on
  expect(await page.locator('.dock').evaluate((el) => getComputedStyle(el).borderTopStyle)).toBe('solid');
});

test('reduced transparency: solid panels, no lens, counting works', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'only Chromium can emulate this preference');
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-transparency', value: 'reduce' }] });
  await finish(page);
  expect(await solid(page)).toBe(true);
  await expect(page.locator('body > svg filter')).toHaveCount(0);
});
