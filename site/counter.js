// Tracking and line-crossing logic, ported from legacy-flask/app.py. No browser APIs, so it can be tested in Node.
// A detection is [x1, y1, x2, y2, score, classId] in video pixels.
export const CLASSES = { 2: 'car', 3: 'motorcycle', 5: 'bus', 7: 'truck' };

export function iou(a, b) {
  const w = Math.min(a[2], b[2]) - Math.max(a[0], b[0]);
  const h = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
  if (w <= 0 || h <= 0) return 0;
  const area = (r) => (r[2] - r[0]) * (r[3] - r[1]);
  return (w * h) / (area(a) + area(b) - w * h);
}

/** Keeps the best box where several overlap, across classes, so a van is not both a car and a truck. */
export function suppress(detections, limit = 0.6) {
  const kept = [];
  for (const d of [...detections].sort((a, b) => b[4] - a[4])) {
    if (kept.every((k) => iou(k, d) < limit)) kept.push(d);
  }
  return kept;
}

/** 'in' when the centre moves down over the line, 'out' when it moves up. */
export function crossing(previousY, y, line) {
  if (previousY < line && y >= line) return 'in';
  if (previousY > line && y <= line) return 'out';
  return null;
}

// The model can call one vehicle a truck, then a bus. Use the label with the most confidence so far;
// the original used the label of the single frame at the line.
function label(track, [, , , , score, classId]) {
  const name = CLASSES[classId];
  track.votes[name] = (track.votes[name] || 0) + score;
  track.name = Object.keys(track.votes).reduce((a, b) => (track.votes[b] > track.votes[a] ? b : a));
}

export class Counter {
  // The original uses ByteTrack. This matches boxes by overlap with a predicted position,
  // shortcut: vehicles that hide each other can swap ids, use ByteTrack if crowded scenes matter.
  constructor(line, { minOverlap = 0.15, keepLost = 12 } = {}) {
    Object.assign(this, { line, minOverlap, keepLost, tracks: [], nextId: 1 });
    this.counts = Object.fromEntries(Object.values(CLASSES).map((c) => [c, { in: 0, out: 0 }]));
  }

  update(detections) {
    const boxes = suppress(detections);
    const pairs = [];
    for (const track of this.tracks) {
      const age = track.lost + 1;
      const predicted = track.box.map((v, i) => v + track.velocity[i] * age);
      boxes.forEach((box, b) => {
        const overlap = iou(predicted, box);
        if (overlap >= this.minOverlap) pairs.push({ track, b, overlap });
      });
    }
    pairs.sort((p, q) => q.overlap - p.overlap);
    const usedTracks = new Set(), usedBoxes = new Set();
    for (const { track, b } of pairs) {
      if (usedTracks.has(track) || usedBoxes.has(b)) continue;
      usedTracks.add(track);
      usedBoxes.add(b);
      const box = boxes[b].slice(0, 4), age = track.lost + 1;
      const middle = (r) => (r[1] + r[3]) / 2;
      const direction = crossing(middle(track.box), middle(box), this.line);
      label(track, boxes[b]);
      if (direction) this.counts[track.name][direction] += 1;
      track.velocity = box.map((v, i) => (v - track.box[i]) / age);
      track.box = box;
      track.lost = 0;
    }
    for (const track of this.tracks) if (!usedTracks.has(track)) track.lost += 1;
    this.tracks = this.tracks.filter((t) => t.lost <= this.keepLost);
    boxes.forEach((box, b) => {
      if (usedBoxes.has(b)) return;
      const track = { id: this.nextId++, box: box.slice(0, 4), velocity: [0, 0, 0, 0], lost: 0, votes: {} };
      label(track, box);
      this.tracks.push(track);
    });
    return this.tracks.filter((t) => t.lost === 0);
  }
}

/** Where a video frame lands inside the model input (scaled to fit, centred, padded). */
export function letterbox(width, height, inputWidth, inputHeight) {
  const scale = Math.min(inputWidth / width, inputHeight / height);
  const w = Math.round(width * scale), h = Math.round(height * scale);
  return { scale, w, h, x: Math.floor((inputWidth - w) / 2), y: Math.floor((inputHeight - h) / 2) };
}

/** Turns raw YOLOv8 output (84 rows: cx, cy, w, h, 80 class scores) into detections in video pixels. */
export function decode(data, count, box, minScore = 0.25) {
  const out = [];
  for (let i = 0; i < count; i++) {
    let best = 0, classId = -1;
    for (let c = 0; c < 80; c++) {
      const score = data[(4 + c) * count + i];
      if (score > best) { best = score; classId = c; }
    }
    if (best < minScore || !CLASSES[classId]) continue;
    const [cx, cy, w, h] = [0, 1, 2, 3].map((r) => data[r * count + i]);
    out.push([(cx - w / 2 - box.x) / box.scale, (cy - h / 2 - box.y) / box.scale,
      (cx + w / 2 - box.x) / box.scale, (cy + h / 2 - box.y) / box.scale, best, classId]);
  }
  return out;
}
