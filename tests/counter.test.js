import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Counter, crossing, decode, letterbox, suppress } from '../site/counter.js';

const box = (y, x = 100, cls = 2, score = 0.9) => [x, y - 20, x + 60, y + 20, score, cls];
const drive = (ys, counter = new Counter(200)) => { ys.forEach((y) => counter.update(y === null ? [] : [box(y)])); return counter; };

test('crossing direction, including landing exactly on the line', () => {
  assert.equal(crossing(190, 210, 200), 'in');
  assert.equal(crossing(210, 190, 200), 'out');
  assert.equal(crossing(190, 200, 200), 'in');
  assert.equal(crossing(210, 200, 200), 'out');
  assert.equal(crossing(200, 210, 200), null);
  assert.equal(crossing(100, 110, 200), null);
});

test('a vehicle is counted once when it crosses, in either direction', () => {
  assert.deepEqual(drive([150, 170, 190, 210, 230, 250]).counts.car, { in: 1, out: 0 });
  assert.deepEqual(drive([250, 230, 210, 190, 170]).counts.car, { in: 0, out: 1 });
  assert.deepEqual(drive([120, 130, 140, 150]).counts.car, { in: 0, out: 0 });
});

test('a vehicle missed for a few frames at the line keeps its identity', () => {
  const counter = drive([140, 155, 170, 185, null, null, 230, 245]);
  assert.deepEqual(counter.counts.car, { in: 1, out: 0 });
  assert.equal(counter.nextId, 2);
});

test('two vehicles side by side are counted separately, by class', () => {
  const counter = new Counter(200);
  for (const y of [170, 185, 205, 220]) counter.update([box(y, 100, 2), box(y, 300, 7)]);
  assert.deepEqual([counter.counts.car.in, counter.counts.truck.in], [1, 1]);
});

test('one vehicle detected as two classes counts once', () => {
  const counter = new Counter(200);
  for (const y of [170, 185, 205]) counter.update([box(y, 100, 7, 0.8), box(y, 102, 2, 0.4)]);
  assert.deepEqual([counter.counts.truck.in, counter.counts.car.in], [1, 0]);
  assert.equal(suppress([box(10), box(10, 400)]).length, 2);
});

test('one odd frame at the line does not change the label', () => {
  const counter = new Counter(200);
  for (const [y, cls] of [[150, 7], [170, 7], [190, 7], [210, 5]]) counter.update([box(y, 100, cls)]);
  assert.deepEqual([counter.counts.truck.in, counter.counts.bus.in], [1, 0]);
});

test('a letterboxed box maps back to video pixels', () => {
  const fit = letterbox(960, 540, 640, 384);
  assert.deepEqual([fit.w, fit.h, fit.x, fit.y], [640, 360, 0, 12]);
  const data = new Float32Array(84);
  data.set([320, 192, 64, 36]);
  data[4 + 2] = 0.8;
  const [d] = decode(data, 1, fit);
  [432, 243, 528, 297].forEach((v, i) => assert.ok(Math.abs(d[i] - v) < 0.01));
  data[4 + 2] = 0; data[4 + 0] = 0.9; // a person
  assert.deepEqual(decode(data, 1, fit), []);
});

test('the bundled clip: the browser tracker on saved detections, close to but not the same as the Python version', () => {
  // Detections of every second frame, saved from Ultralytics (scripts/count_clip.py). The app starts at the second one
  // and its line is at 69%. Python's ByteTrack counted 14 cars in and 21 cars out on the same clip.
  const frames = JSON.parse(readFileSync(new URL('./fixtures/traffic-detections.json', import.meta.url)));
  const counter = new Counter(540 * 0.69);
  frames.slice(1).forEach((f) => counter.update(f));
  assert.deepEqual(counter.counts, {
    car: { in: 13, out: 21 }, motorcycle: { in: 0, out: 0 }, bus: { in: 0, out: 1 }, truck: { in: 1, out: 0 },
  });
});
