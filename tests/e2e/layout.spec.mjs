import { expectAccessible, expectLayout, expectLinks, expectTouchTargets, WIDTHS } from '../checks.mjs';
import { expect, fake, file, finish, info, main, once, sheet, status, test } from './fixtures.mjs';

const SCREENS = {
  idle: (page) => page.goto('/'),
  running: async (page) => { await page.goto('/'); await fake(page, { holdAt: 16 }); await main(page).click(); await expect(main(page)).toHaveText('Counting, 1 of 2 s'); },
  done: finish,
  'own video done': async (page) => { await page.goto('/'); await page.getByLabel('Use my own video').setInputFiles(file('own.webm')); await expect(status(page)).toHaveText(/in your video/); },
  error: async (page) => { await page.goto('/'); await fake(page, { failures: 1 }); await main(page).click(); await expect(main(page)).toHaveText('Try again'); },
  recorded: async (page) => { await page.goto('/'); await page.getByRole('button', { name: 'Watch the recorded result' }).click(); },
  sheet: async (page) => { await page.goto('/'); await info(page).click(); await expect(sheet(page)).toBeVisible(); },
};

test.describe('every width', () => {
  once();
  for (const [name, open] of Object.entries(SCREENS)) {
    test(`${name}: layout at every width and touch targets`, async ({ page }) => {
      await open(page);
      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: width < 700 ? 844 : width === 768 ? 1024 : 900 });
        await expectLayout(page);
        await expectTouchTargets(page);
      }
    });
  }

  test('the line is never under a panel at the default position', async ({ page }) => {
    for (const [width, height] of [[320, 568], [390, 844], [768, 1024], [1024, 768], [1440, 900], [1920, 1080]]) {
      await page.setViewportSize({ width, height });
      await page.goto('/');
      await fake(page, { holdAt: 2 }); // running, when the controls are tallest
      await main(page).click();
      await expect(page.getByText('The line is locked while counting')).toBeVisible();
      const covered = await page.locator('#line').evaluate((el) => {
        const r = el.getBoundingClientRect(), y = r.y + 22 + (59 / 80) * (r.height - 44);
        el.scrollIntoView({ block: 'center' });
        const moved = el.getBoundingClientRect().y - r.y;
        return [0.1, 0.5, 0.9].map((part) => document.elementFromPoint(innerWidth * part, y + moved)?.closest('.glass')?.className).filter(Boolean);
      });
      expect(covered, `${width}x${height}`).toEqual([]);
    }
  });
});

for (const [name, open] of Object.entries(SCREENS)) {
  test(`${name}: axe in light and dark`, async ({ page }) => {
    await open(page);
    for (const colorScheme of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
      await expectAccessible(page);
    }
  });
}

test('a phone starts with the footage, keeps every crossing in view and does not scroll', async ({ page, viewport }) => {
  test.skip(viewport.width < 700, 'sets its own sizes');
  for (const [width, height] of [[390, 844], [390, 664]]) {
    await page.setViewportSize({ width, height });
    await page.goto('/');
    await fake(page, { holdAt: 2 }); // running, when the controls are tallest
    for (const running of [false, true]) {
      if (running) await main(page).click();
      if (running) await expect(page.getByText('The line is locked while counting')).toBeVisible();
      const [stage, counts, dock] = await Promise.all(['#stage', '.counts', '.dock'].map((s) => page.locator(s).boundingBox()));
      expect(stage.y).toBe(0);
      expect(dock.y - (counts.y + counts.height), 'no gap above the dock').toBeLessThanOrEqual(9);
      expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight), `${width}x${height}`).toBeLessThanOrEqual(0);
      // In video pixels, the widest crossing vehicles of the sample span x 123 to 827 and reach down to y 466.
      const scale = stage.height / 540, left = (stage.width - 960 * scale) / 2;
      expect(left + 123 * scale).toBeGreaterThanOrEqual(0);
      expect(left + 827 * scale).toBeLessThanOrEqual(width);
      expect(counts.y).toBeGreaterThanOrEqual(466 * scale);
    }
  }
});

test('links and images answer', async ({ page, request }) => {
  await page.goto('/');
  await expectLinks(page, request);
  for (const path of ['media/traffic.mp4', 'media/python-result.mp4', 'media/poster.webp', 'og.png', 'inter.woff2', 'model/total.json']) {
    expect((await request.get(`/${path}`)).status(), path).toBe(200);
  }
});
