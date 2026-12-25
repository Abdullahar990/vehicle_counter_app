// Pictures of every state at every size, to be looked at. Run: TOUR=$(mktemp -d) npx playwright test tour --project='*1440*'
// FONT=Verdana stands in for the wider fonts of machines without Apple's.
import { expect, fake, file, info, main, sheet, status, test } from './fixtures.mjs';

const SIZES = [[320, 640], [390, 844], [768, 1024], [1024, 768], [1440, 900], [1920, 1080]];
const own = async (page, name) => { await page.getByLabel('Use my own video').setInputFiles(file(name)); await expect(status(page)).toHaveText(/in your video/); };
const counting = async (page) => { await fake(page, { holdAt: 16 }); await main(page).click(); await expect(main(page)).toHaveText('Counting, 1 of 2 s'); };
const failed = async (page) => { await fake(page, { failures: 1 }); await main(page).click(); await expect(main(page)).toHaveText('Try again'); };
const STATES = {
  first: async () => {},
  downloading: async (page) => { await fake(page, { holdDownload: true }); await main(page).click(); await expect(main(page)).toHaveText('Downloading 42%'); },
  counting,
  done: async (page) => { await main(page).click(); await expect(status(page)).toHaveText(/^Done/); },
  stopped: async (page) => { await counting(page); await page.getByRole('button', { name: 'Stop' }).click(); },
  'model-failed': failed,
  unplayable: async (page) => { await page.getByLabel('Use my own video').setInputFiles(file('junk.mp4')); await expect(status(page)).toHaveText(/play/); },
  slow: async (page) => { await page.evaluate(() => { let t = 0; performance.now = () => (t += 900); }); await main(page).click(); await expect(status(page)).toHaveText(/^Done/); },
  recorded: async (page) => { await page.getByRole('button', { name: 'Watch the recorded result' }).click(); await page.waitForFunction(() => document.getElementById('recorded').currentTime > 0.5); await page.evaluate(() => document.getElementById('recorded').pause()); },
  'own-upright': (page) => own(page, 'own.mp4'),
  'own-wide': (page) => own(page, 'traffic.webm'),
  'about-top': async (page) => { await info(page).click(); await expect(sheet(page)).toBeVisible(); },
  'about-end': async (page) => { await info(page).click(); await page.evaluate(() => { const el = document.querySelector('.sheet-scroll') ?? document.getElementById('sheet'); el.scrollTop = el.scrollHeight; }); },
  'not-found': async (page) => { await page.goto('/nope'); },
};

test.use({ launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'] }, healthy: async ({}, use) => use(), bypassCSP: !!process.env.FONT });
test.skip(!process.env.TOUR, 'set TOUR to a folder');

for (const [name, open] of Object.entries(STATES)) {
  test(`tour ${name}`, async ({ page }) => {
    test.setTimeout(240_000);
    for (const [width, height] of SIZES) {
      for (const theme of ['light', 'dark']) {
        await page.setViewportSize({ width, height });
        await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
        await page.goto('/');
        await page.evaluate(async () => { await document.fonts.ready; await document.getElementById('poster').decode(); });
        if (process.env.FONT) await page.addStyleTag({ content: `* { font-family: ${process.env.FONT}, sans-serif !important }` });
        await open(page);
        await page.waitForTimeout(150);
        const shot = (suffix) => page.screenshot({ path: `${process.env.TOUR}/${name}${suffix}__${width}-${theme}.png`, animations: 'disabled' });
        await shot('');
        if (await page.evaluate(() => document.documentElement.scrollHeight > innerHeight + 1 && getComputedStyle(document.body).overflow !== 'hidden')) {
          await page.evaluate(() => scrollTo(0, 1e5));
          await shot('-bottom');
        }
      }
    }
  });
}
