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

// Open-source Chromium, and WebKit and Firefox on some Linux systems, cannot play H.264. The sample
// journeys then get the same clip as WebM; the message for such browsers is tested on its own.
function webmWithoutH264() {
  if (document.createElement('video').canPlayType('video/mp4; codecs="avc1.42E01E"')) return;
  const src = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'src');
  Object.defineProperty(HTMLMediaElement.prototype, 'src', {
    ...src,
    set(url) { src.set.call(this, url.replace(/media\/traffic\.mp4$/, 'media/test-traffic.webm')); },
  });
}

export const test = base.extend({
  worker_: [async ({ page }, provide) => {
    await page.addInitScript(fakeWorker, detections);
    await page.addInitScript(webmWithoutH264);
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

export const DONE = 'Done: 4 in (3 cars, 1 truck) and 1 out (1 car) in the sample clip.';

/** Row by row: in and out. */
export const counts = (page) => page.locator('#counts tr').evaluateAll((rows) => Object.fromEntries(
  rows.map((r) => [r.cells[0].textContent, [Number(r.cells[1].textContent), Number(r.cells[2].textContent)]])));
export const SAMPLE_COUNTS = { car: [3, 1], motorcycle: [0, 0], bus: [0, 0], truck: [1, 0] };

export async function finish(page) {
  await page.goto('/');
  await main(page).click();
  await expect(status(page)).toHaveText(DONE);
}
