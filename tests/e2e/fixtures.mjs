import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test as base } from '@playwright/test';
import { watch } from '../checks.mjs';

export { expect };

const detections = JSON.parse(readFileSync(new URL('../fixtures/traffic-detections.json', import.meta.url)));
export const file = (name) => fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url));

// Stands in for worker.js in the page: answers with the saved detections for the video's position,
// so journeys are quick and exact. window.fake steers it.
function fakeWorker(frames) {
  window.fake = { failures: 0, holdDownload: false, holdAt: Infinity, delay: 0, release: () => {} };
  window.Worker = class {
    postMessage({ id, bitmap }) {
      const send = (data) => setTimeout(() => this.onmessage?.({ data }), window.fake.delay);
      if (bitmap) {
        bitmap.close();
        const index = Math.round(document.getElementById('source').currentTime / 0.08);
        if (index < window.fake.holdAt) send({ id, result: frames[index] ?? [] });
        return;
      }
      if (window.fake.failures > 0) { window.fake.failures -= 1; send({ id, error: 'Error: HTTP 500' }); return; }
      send({ progress: 42 });
      const done = () => send({ id, result: 'wasm' });
      if (window.fake.holdDownload) window.fake.release = done; else setTimeout(done, 20);
    }
    terminate() { this.onmessage = null; }
  };
}

// Journeys play only the clip's first 2.4 s, because a slow CI machine needs about 0.1 s to seek to each
// frame. One test asks for the whole clip. Open-source Chromium, and WebKit and Firefox on some Linux
// systems, cannot play H.264; they get the same pictures as WebM, and the message is tested on its own.
function testClip(whole) {
  const h264 = !!document.createElement('video').canPlayType('video/mp4; codecs="avc1.42E01E"');
  if (whole && h264) return;
  const file = `media/test-${whole ? 'traffic' : 'short'}.${h264 ? 'mp4' : 'webm'}`;
  const src = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'src');
  Object.defineProperty(HTMLMediaElement.prototype, 'src', {
    ...src,
    set(url) { src.set.call(this, url.replace(/media\/traffic\.mp4$/, file)); },
  });
}

export const test = base.extend({
  wholeClip: [false, { option: true }],
  worker_: [async ({ page, wholeClip }, provide) => {
    await page.addInitScript(fakeWorker, detections);
    await page.addInitScript(testClip, wholeClip);
    await provide();
  }, { auto: true }],
  healthy: [async ({ page }, provide) => {
    const check = watch(page);
    await provide();
    check();
  }, { auto: true }],
});

// Checks that set their own window size run once, in the desktop project.
export const once = () => test.skip(({ viewport }) => viewport.width < 700, 'sets its own widths');

export const h264 = (page) => page.evaluate(() => !!document.createElement('video').canPlayType('video/mp4; codecs="avc1.42E01E"'));
export const fake = (page, settings) => page.evaluate((s) => Object.assign(window.fake, s), settings);
export const main = (page) => page.locator('#sample');
export const status = (page) => page.getByRole('status');
export const line = (page) => page.getByRole('slider', { name: 'Counting line position' });
export const info = (page) => page.getByRole('button', { name: 'About, limits and appearance' });
export const sheet = (page) => page.getByRole('dialog');

/** The whole clip, as this browser version counts it. The Python version counts 14 cars in and 21 out. */
export const WHOLE_DONE = 'Done: 14 in (13 cars, 1 truck) and 22 out (21 cars, 1 bus) in the sample clip.';
export const WHOLE_COUNTS = { car: [13, 21], motorcycle: [0, 0], bus: [0, 1], truck: [1, 0] };

/** What its first 2.4 s hold. */
export const DONE = 'Done: 1 in (1 car) and 3 out (2 cars, 1 bus) in the sample clip.';

/** Row by row: in and out. */
export const counts = (page) => page.locator('#counts tr').evaluateAll((rows) => Object.fromEntries(
  rows.map((r) => [r.cells[0].textContent, [Number(r.cells[1].textContent), Number(r.cells[2].textContent)]])));
export const SAMPLE_COUNTS = { car: [1, 2], motorcycle: [0, 0], bus: [0, 1], truck: [0, 0] };

export async function finish(page) {
  await page.goto('/');
  await main(page).click();
  await expect(status(page)).toHaveText(DONE);
}
