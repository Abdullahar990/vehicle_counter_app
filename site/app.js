import { CLASSES, Counter } from './counter.js';
import { initRefraction } from './glass.js';

const $ = (id) => document.getElementById(id);
const video = $('source'), canvas = $('view'), ctx = canvas.getContext('2d');
const stage = $('stage'), overlay = $('overlay'), poster = $('poster'), slider = $('line'), main = $('sample');
const STEP = 0.08; // seconds between analysed frames: every second frame at 25 fps, like the original
const MAX_SECONDS = 60;
const SAMPLE = [new URL('./media/traffic.mp4', location.href).href, 'the sample clip'];

let loaded = 0, loading = false;
let worker, ready, run = 0, own = null, nextId = 0, current = null, last = SAMPLE;
const waiting = new Map();

function ask(message, transfer = []) {
  return new Promise((resolve, reject) => {
    const id = nextId++;
    waiting.set(id, { resolve, reject });
    worker.postMessage({ id, ...message }, transfer);
  });
}

function loadModel() {
  ready ??= new Promise((resolve, reject) => {
    worker = new Worker('./worker.js', { type: 'module' });
    worker.onmessage = ({ data: { id, result, error, progress } }) => {
      if (progress !== undefined) { loaded = progress; showLoading(); return; }
      const call = waiting.get(id);
      waiting.delete(id);
      if (error) call.reject(new Error(error)); else call.resolve(result);
    };
    worker.onerror = () => reject(new Error('worker failed to start'));
    ask({}).then(resolve, reject);
  });
  // Forget a failed load, so the next click tries again.
  ready.catch(() => {
    worker.terminate();
    waiting.clear();
    ready = undefined;
    loaded = 0;
  });
  return ready;
}

const status = (text, isError = false) => {
  $('status').textContent = text;
  $('status').parentElement.classList.toggle('error', isError);
};

function showLoading() {
  if (!loading) return;
  $('progress').value = loaded / 100;
  main.textContent = loaded < 100 ? `Downloading ${loaded}%` : 'Starting';
  status(loaded < 100 ? 'Downloading the model. This happens once. On a slow connection, watch the recorded result instead.'
    : 'Starting the model.');
}

const rows = Object.values(CLASSES).map((name) => {
  const row = document.createElement('tr');
  row.innerHTML = `<th scope="row">${name}</th><td></td><td></td>`;
  $('counts').append(row);
  return [name, row];
});

function showCounts(counts) {
  for (const [name, row] of rows) {
    const { in: down, out: up } = counts?.[name] ?? { in: 0, out: 0 };
    row.cells[1].textContent = down;
    row.cells[2].textContent = up;
    row.classList.toggle('none', !down && !up);
  }
}

const once = (target, good, bad = 'error') => new Promise((resolve, reject) => {
  const done = (ok) => () => { target.removeEventListener(good, yes); target.removeEventListener(bad, no); ok(); };
  const yes = done(resolve), no = done(() => reject(new Error('This video cannot be played in your browser.')));
  target.addEventListener(good, yes);
  target.addEventListener(bad, no);
});

async function open(url) {
  if (video.src === url && video.readyState >= 2) return;
  const loaded = once(video, 'loadeddata');
  video.src = url;
  video.load();
  await loaded;
  if (!video.videoWidth) throw new Error('This file has no video that can be played in your browser.');
  if (video.duration === Infinity) { // recorded webm files have no length until the browser has seen the end
    const atEnd = once(video, 'seeked');
    video.currentTime = 1e7;
    await atEnd; // the length can arrive earlier, but then this jump would still be running during the first count
    if (video.duration === Infinity) await once(video, 'durationchange');
  }
}

async function seek(time) {
  if (Math.abs(video.currentTime - time) < 0.001) return;
  const seeked = once(video, 'seeked');
  // On a busy processor Chromium can say "seeked" while it still holds the frame before (measured: 48 of 2088 jumps).
  // It always reports the shown frame, so a busy machine gets a full second. Safari does not report a jump within the same
  // picture, and no browser reports anything in a background tab: there the wait stays short.
  const limit = navigator.userAgentData && !document.hidden ? 1000 : 150;
  const shown = video.requestVideoFrameCallback && new Promise((done) => { video.requestVideoFrameCallback(done); });
  video.currentTime = time;
  await seeked;
  // The clock starts here: a jump that itself takes long must not use up the wait.
  if (shown) await Promise.race([shown, new Promise((done) => { setTimeout(done, limit); })]);
  if (video.readyState < 2) await once(video, 'canplay'); // Firefox sometimes says "seeked" before it has the picture
}

const lineY = () => canvas.height * Number(slider.value) / 100;

// Fill the window only when the picture's shape is close to it, so little is cut off and the line stays in view.
// An upright window shows every video whole: vehicles cross the sample clip's line from edge to edge.
function fit() {
  const upright = matchMedia('(orientation: portrait) and (max-width: 899px)').matches;
  const wide = matchMedia('(min-width: 900px) and (min-height: 560px)').matches;
  const ratio = (stage.clientWidth / stage.clientHeight) / (canvas.width / canvas.height);
  stage.dataset.fit = !upright && ratio > 0.85 && ratio < 1.2 ? 'cover' : 'contain';
  stage.style.aspectRatio = wide ? '' : `${canvas.width} / ${canvas.height}`;
}

// The line and boxes are drawn in screen pixels over the picture, so they stay thin and sharp at any size.
function paint() {
  const width = stage.clientWidth, height = stage.clientHeight, ratio = devicePixelRatio;
  overlay.width = Math.round(width * ratio);
  overlay.height = Math.round(height * ratio);
  const pen = overlay.getContext('2d');
  pen.scale(ratio, ratio);
  const cover = getComputedStyle(canvas).objectFit === 'cover';
  const scale = Math[cover ? 'max' : 'min'](canvas.clientWidth / canvas.width, canvas.clientHeight / canvas.height);
  const left = (canvas.clientWidth - canvas.width * scale) / 2, top = (canvas.clientHeight - canvas.height * scale) / 2;
  // On a narrow picture the handle goes nearer the edge, off the vehicles that cross there.
  const x1 = Math.max(left + canvas.width * scale * 0.04, width < 600 ? 22 : 38), x2 = Math.min(left + canvas.width * scale * 0.96, width - 8);
  const y = top + lineY() * scale;

  for (const [colour, thick] of [['rgb(10 8 4 / .75)', 7], [getComputedStyle(slider).getPropertyValue('--accent'), 3]]) {
    pen.strokeStyle = colour;
    pen.lineWidth = thick;
    pen.beginPath();
    pen.moveTo(x1, y);
    pen.lineTo(x2, y);
    pen.stroke();
  }

  pen.font = `600 ${width < 600 ? 10 : 13}px system-ui, sans-serif`;
  pen.textBaseline = 'middle';
  const tag = width < 600 ? 14 : 19;
  for (const { box, name, id } of current ?? []) {
    const [a, b, c, d] = box.map((v, i) => v * scale + (i % 2 ? top : left));
    for (const [colour, thick] of width < 600 ? [['rgb(0 0 0 / .55)', 2.5], ['#fff', 1]] : [['rgb(0 0 0 / .55)', 3.5], ['#fff', 1.5]]) {
      pen.strokeStyle = colour;
      pen.lineWidth = thick;
      pen.strokeRect(a, b, c - a, d - b);
    }
    // A label wider than its box would cover the neighbours, so small boxes go without one.
    const label = `${name} ${id}`, wideness = pen.measureText(label).width + 10;
    if (wideness > c - a) continue;
    const over = Math.max(b - tag, 0); // a vehicle at the top edge keeps its label in the picture
    pen.fillStyle = 'rgb(12 14 16 / .85)';
    pen.fillRect(a - 0.75, over, wideness, tag);
    pen.fillStyle = '#fff';
    pen.fillText(label, a + 4, over + tag / 2 + 0.5);
  }

  // The handle sits on the line's left end; its travel matches 10% to 90% of the picture.
  const travel = canvas.height * scale;
  Object.assign(slider.style, { left: `${x1 - 22}px`, top: `${top + travel * 0.1 - 22}px`, height: `${travel * 0.8 + 44}px` });
}

const layout = () => { fit(); paint(); };

function draw(tracks) {
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
  poster.hidden = true;
  current = tracks;
  paint();
}

// Back to the still frame of the sample clip.
function rest() {
  canvas.width = 960;
  canvas.height = 540;
  poster.hidden = false;
  current = null;
  layout();
}

function showRecorded(on) {
  $('recorded').hidden = !on;
  overlay.hidden = slider.hidden = $('panel').hidden = canvas.hidden = on;
  if (on) poster.hidden = true;
  else $('recorded').pause();
}

function setRunning(running) {
  slider.disabled = running; // moving the line halfway would mix two different counts
  slider.title = running ? 'The line is locked while counting.' : '';
  $('locked').hidden = !running;
  $('stop').hidden = !running;
  main.disabled = $('file').disabled = running;
  $('progress').hidden = !running;
  if (running) $('again-sample').hidden = true;
}

/** The main button and its neighbour once nothing is running. */
function idle(label) {
  setRunning(false);
  main.textContent = label;
  $('again-sample').hidden = last === SAMPLE;
}

const words = (counts, way) => {
  const parts = Object.entries(counts).filter(([, c]) => c[way]).map(([name, c]) => `${c[way]}\u00a0${name}${c[way] > 1 ? (name === 'bus' ? 'es' : 's') : ''}`);
  const total = Object.values(counts).reduce((sum, c) => sum + c[way], 0);
  return [total, parts.length ? ` (${parts.join(', ')})` : ''];
};

async function count(url, name) {
  const me = ++run;
  last = url === SAMPLE[0] ? SAMPLE : [url, name];
  showRecorded(false);
  setRunning(true);
  showCounts();
  $('slow').hidden = true;
  $('progress').value = 0;
  current = null;
  main.textContent = 'Opening the video';
  try {
    status('Opening the video.');
    await open(url);
    if (me !== run) return;
    // Work on at most 1280 px so large phone videos stay fast.
    const scale = Math.min(1, 1280 / Math.max(video.videoWidth, video.videoHeight));
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    fit();
    await seek(0);
    if (me !== run) return;
    const counter = new Counter(lineY());
    draw([]);
    loading = true;
    showLoading();
    const provider = await loadModel();
    if (me !== run) return;
    loading = false;
    const end = Math.min(video.duration, MAX_SECONDS), started = performance.now();
    let frames = 0;
    for (let time = STEP; time < end; time += STEP) {
      await seek(time);
      const bitmap = await createImageBitmap(video, { resizeWidth: canvas.width, resizeHeight: canvas.height });
      const tracks = counter.update(await ask({ bitmap }, [bitmap]));
      if (me !== run) return;
      draw(tracks);
      showCounts(counter.counts);
      frames += 1;
      const perFrame = (performance.now() - started) / frames;
      $('progress').value = time / end;
      main.textContent = `Counting, ${time.toFixed(0)} of ${end.toFixed(0)} s`;
      status(`Counting in ${name}: ${perFrame.toFixed(0)} ms per frame on your ${provider === 'webgpu' ? 'graphics chip' : 'processor'}.`);
      if (frames === 10 && perFrame > 700) $('slow').hidden = false;
    }
    const [down, downParts] = words(counter.counts, 'in'), [up, upParts] = words(counter.counts, 'out');
    status((down || up ? `Done: ${down} in${downParts} and ${up} out${upParts} in ${name}.` : `Done: no vehicle crossed the line in ${name}.`)
      + (video.duration > MAX_SECONDS ? ` Only the first ${MAX_SECONDS} seconds were analysed.` : ''));
    idle('Count again');
  } catch (error) {
    if (me !== run) return;
    loading = false;
    const unplayable = /played/.test(error.message);
    if (unplayable) { last = SAMPLE; rest(); }
    status(unplayable ? error.message : 'The model could not be loaded or run. Try again, or watch the recorded result.', true);
    idle(unplayable ? 'Count the sample clip' : 'Try again');
  }
}

function halt() {
  run += 1;
  loading = false;
}

main.addEventListener('click', () => count(...last));
$('again-sample').addEventListener('click', () => count(...SAMPLE));
$('file').addEventListener('change', ({ target }) => {
  const [file] = target.files;
  if (!file) return;
  if (own) URL.revokeObjectURL(own);
  own = URL.createObjectURL(file);
  target.value = '';
  count(own, 'your video');
});
$('stop').addEventListener('click', () => {
  halt();
  if (!current) rest(); // no frame was drawn yet
  idle('Count again');
  status('Stopped.');
  main.focus();
});
function moved() {
  slider.setAttribute('aria-valuetext', `${slider.value}% from the top`);
  paint();
}
slider.addEventListener('input', moved);
// Browsers disagree on which arrow raises a vertical slider. Here an arrow moves the line the way it points.
slider.addEventListener('keydown', (event) => {
  const step = { ArrowUp: -1, ArrowDown: 1, PageUp: -10, PageDown: 10 }[event.key];
  if (!step) return;
  event.preventDefault();
  slider.value = Number(slider.value) + step;
  moved();
});
$('show-recorded').addEventListener('click', () => {
  halt();
  showRecorded(true);
  idle(last === SAMPLE ? 'Count the sample clip' : 'Count again');
  $('slow').hidden = true;
  // Only now: Safari loads a video with an address even with preload="none".
  if (!$('recorded').src) $('recorded').src = 'media/python-result.mp4';
  $('recorded').play().catch(() => {}); // autoplay may be refused, the controls remain
  status('Recorded output of the original Python version: 14\u00a0in, 21\u00a0out. This browser version: 14\u00a0in, 22\u00a0out. No accuracy has been measured.');
});

const sheet = $('sheet');
$('info').addEventListener('click', () => {
  $('dark').checked = document.documentElement.dataset.theme === 'dark';
  sheet.showModal();
});
$('close').addEventListener('click', () => sheet.close());
sheet.addEventListener('click', ({ target }) => { if (target === sheet) sheet.close(); });
$('dark').addEventListener('change', ({ target }) => {
  const theme = target.checked ? 'dark' : 'light';
  document.documentElement.dataset.theme = theme;
  try { localStorage.setItem('theme', theme); } catch { /* private mode: the choice lasts for this visit */ }
  paint();
});

showCounts();
// One frame later: layout() can change the stage's own shape, which the observer must not see in the same frame.
new ResizeObserver(() => requestAnimationFrame(layout)).observe(stage);
initRefraction();
