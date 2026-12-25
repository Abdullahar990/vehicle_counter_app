import { counts, DONE, expect, fake, file, finish, h264, line, main, SAMPLE_COUNTS, status, test, WHOLE_COUNTS, WHOLE_DONE } from './fixtures.mjs';

const own = (page, name) => page.getByLabel('Use my own video').setInputFiles(file(name));

test('the first view is a frame of the sample clip and loads nothing of the model', async ({ page }) => {
  const asked = [];
  page.on('request', (r) => asked.push(new URL(r.url()).pathname));
  await page.goto('/');
  await expect(page.getByRole('img', { name: /frame of the sample clip/ })).toBeVisible();
  expect(await page.locator('#poster').evaluate((i) => i.naturalWidth)).toBe(960);
  await page.waitForLoadState('networkidle');
  expect(asked.filter((p) => /\/(ort|model)\/|worker|\.mp4|\.webm/.test(p))).toEqual([]);
});

test.describe('the whole sample clip', () => {
  test.use({ wholeClip: true });
  // One test per browser makes all 175 seeks. In Chromium that is the @model test, with the real model.
  test('is counted: 14 in and 22 out', async ({ page, browserName, viewport }) => {
    test.skip(viewport.width < 700, 'once per browser');
    test.skip(browserName === 'chromium', 'model.spec.mjs counts it');
    test.setTimeout(240_000);
    await page.goto('/');
    await main(page).click();
    await expect(status(page)).toHaveText(WHOLE_DONE, { timeout: 220_000 });
    expect(await counts(page)).toEqual(WHOLE_COUNTS);
  });
});

test('counting the sample clip ends with the counts and a summary in words', async ({ page }) => {
  await finish(page);
  expect(await counts(page)).toEqual(SAMPLE_COUNTS);
  await expect(main(page)).toHaveText('Count again');
  await main(page).click();
  await expect(status(page)).toHaveText(DONE);
  expect(await counts(page)).toEqual(SAMPLE_COUNTS);
});

test('the download shows percent, then starting, then the position', async ({ page }) => {
  await page.goto('/');
  await fake(page, { holdDownload: true, holdAt: 16 });
  await main(page).click();
  await expect(main(page)).toHaveText(/^Downloading 42%$/);
  await expect(main(page)).toBeDisabled();
  await expect(page.getByRole('progressbar')).toHaveAttribute('value', '0.42');
  await expect(line(page)).toBeDisabled();
  await expect(page.getByText('The line is locked while counting')).toBeVisible();
  await page.evaluate(() => window.fake.release());
  await expect(main(page)).toHaveText('Counting, 1 of 2 s');
  await expect(status(page)).toHaveText(/\d+ ms per frame on your processor\./);
});

test('stopping and starting again quickly gives the right counts', async ({ page }) => {
  await page.goto('/');
  await fake(page, { delay: 3, holdAt: 16 }); // never finishes, or a fast machine is done before Stop is pressed
  for (let i = 0; i < 4; i++) {
    await main(page).click();
    await page.getByRole('button', { name: 'Stop' }).click();
    await expect(status(page)).toHaveText('Stopped.');
    await expect(main(page)).toBeFocused();
    await expect(line(page)).toBeEnabled();
  }
  await fake(page, { delay: 0, holdAt: Infinity });
  await main(page).click();
  await expect(status(page)).toHaveText(DONE);
  expect(await counts(page)).toEqual(SAMPLE_COUNTS);
});

test('a failed download says so and Try again works', async ({ page }) => {
  await page.goto('/');
  await fake(page, { failures: 1 });
  await main(page).click();
  await expect(status(page)).toHaveText('The model could not be loaded or run. Try again, or watch the recorded result.');
  await expect(main(page)).toHaveText('Try again');
  await main(page).click();
  await expect(status(page)).toHaveText(DONE);
});

test('a WebM of your own is counted, and the sample clip is one press away', async ({ page }) => {
  await page.goto('/');
  await own(page, 'own.webm');
  await expect(status(page)).toHaveText(/^Done: .* in your video\.$/);
  await expect(main(page)).toHaveText('Count again');
  await page.getByRole('button', { name: 'Sample clip' }).click();
  await expect(status(page)).toHaveText(DONE);
  expect(await counts(page)).toEqual(SAMPLE_COUNTS);
});

test('a portrait MP4 is shown whole, or refused in words without H.264', async ({ page }) => {
  await page.goto('/');
  await own(page, 'own.mp4');
  if (await h264(page)) {
    await expect(status(page)).toHaveText(/in your video\.$/);
    await expect(page.locator('#stage')).toHaveAttribute('data-fit', 'contain');
  } else await expect(status(page)).toHaveText(/cannot be played|no video that can be played/);
});

test('a recording without a stored length is counted to its end', async ({ page }) => {
  await page.goto('/');
  await own(page, 'no-duration.webm');
  await expect(status(page)).toHaveText(/in your video\.$/);
});

for (const [kind, name] of [['junk', 'junk.mp4'], ['audio only', 'audio.webm']]) {
  test(`a file that is ${kind} is refused in words and the sample frame stays`, async ({ page }) => {
    await page.goto('/');
    await own(page, name);
    await expect(status(page)).toHaveText(/cannot be played|no video that can be played/);
    await expect(page.locator('#poster')).toBeVisible();
    await main(page).click();
    await expect(status(page)).toHaveText(DONE);
  });
}

test('without H.264 the sample clip says it cannot be played', async ({ browser, baseURL }) => {
  const page = await browser.newPage({ baseURL });
  await page.goto('/');
  if (!(await h264(page))) {
    await main(page).click();
    await expect(status(page)).toHaveText('This video cannot be played in your browser.');
  }
  await page.close();
});

test('a slow device gets a hint', async ({ page }) => {
  await page.addInitScript(() => { let t = 0; performance.now = () => (t += 900); });
  await finish(page);
  await expect(page.getByText('Your device is slow with this model.')).toBeVisible();
});

test('the recorded result replaces the live view and counting brings it back', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Watch the recorded result' }).click();
  await expect(page.getByLabel('Recorded result of the Python version')).toBeVisible();
  await expect(line(page)).toBeHidden();
  // Nothing lies over the recording: not its numbers, not its controls.
  const [recording, ...panels] = await Promise.all(['#recorded', '.top', '.dock'].map((s) => page.locator(s).boundingBox()));
  expect(panels[0].y + panels[0].height).toBeLessThanOrEqual(recording.y);
  expect(panels[1].y).toBeGreaterThanOrEqual(recording.y + recording.height);
  await expect(status(page)).toContainText('Recorded output of the original Python version');
  // The player is the recording's own shape, so its controls never hang over the page beside it.
  expect(Math.abs(recording.width / recording.height - 16 / 9)).toBeLessThan(0.02);
  await main(page).click();
  await expect(status(page)).toHaveText(DONE);
  await expect(line(page)).toBeVisible();
});

test('stopping before the first picture after the recorded result shows the still frame', async ({ page }) => {
  await page.goto('/');
  await fake(page, { holdDownload: true });
  await page.getByRole('button', { name: /recorded result/ }).click();
  await expect(page.locator('#recorded')).toBeVisible();
  await page.route(/\.(mp4|webm)$/, () => {}); // the clip never arrives
  await main(page).click();
  await page.getByRole('button', { name: 'Stop' }).click();
  await expect(page.locator('#poster')).toBeVisible();
});
