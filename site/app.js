import { CLASSES, Counter } from './counter.js';

const $ = (id) => document.getElementById(id);
const video = $('source'), canvas = $('view'), ctx = canvas.getContext('2d');
const STEP = 0.08; // seconds between analysed frames: every second frame at 25 fps, like the original
const MAX_SECONDS = 60;

let loaded = 0, loading = false;
let worker, ready, run = 0, own = null, nextId = 0, current = null;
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
  $('status').classList.toggle('error', isError);
};

function showLoading() {
  if (!loading) return;
  $('progress').value = loaded / 100;
  status(loaded < 100 ? `Downloading the model: ${loaded}%. This happens once. On a slow connection, watch the recorded result below instead.`
    : 'Starting the model.');
}

function showCounts(counts) {
  $('counts').replaceChildren(...Object.values(CLASSES).map((name) => {
    const row = document.createElement('tr');
    for (const [i, text] of [name, counts?.[name].in ?? 0, counts?.[name].out ?? 0].entries()) {
      const cell = document.createElement(i ? 'td' : 'th');
      if (!i) cell.scope = 'row';
      cell.textContent = text;
      row.append(cell);
    }
    return row;
  }));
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
    const known = once(video, 'durationchange');
    video.currentTime = 1e7;
    await known;
  }
}

async function seek(time) {
  if (Math.abs(video.currentTime - time) < 0.001) return;
  const seeked = once(video, 'seeked');
  video.currentTime = time;
  await seeked;
}

function draw(tracks, line) {
  const unit = canvas.width / 960;
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = '#22e06a';
  ctx.lineWidth = 3 * unit;
  ctx.beginPath();
  ctx.moveTo(canvas.width * 0.04, line);
  ctx.lineTo(canvas.width * 0.96, line);
  ctx.stroke();
  ctx.font = `600 ${15 * unit}px system-ui, sans-serif`;
  for (const { box: [x1, y1, x2, y2], name, id } of tracks) {
    ctx.strokeStyle = '#ffd23f';
    ctx.lineWidth = 2 * unit;
    ctx.strokeRect(x1, y1, x2 - x1, y2 - y1);
    const label = `${name} ${id}`, width = ctx.measureText(label).width + 8 * unit;
    ctx.fillStyle = '#ffd23f';
    ctx.fillRect(x1, y1 - 19 * unit, width, 19 * unit);
    ctx.fillStyle = '#1b1b1b';
    ctx.fillText(label, x1 + 4 * unit, y1 - 5 * unit);
  }
}

const lineY = () => canvas.height * Number($('line').value) / 100;

function setRunning(running) {
  $('line').disabled = running; // moving the line halfway would mix two different counts
  $('stop').hidden = !running;
  $('sample').disabled = $('file').disabled = running;
  $('progress').hidden = !running;
}

async function count(url, name) {
  const me = ++run;
  setRunning(true);
  showCounts();
  $('recorded').pause();
  $('recorded').hidden = true;
  $('slow').hidden = true;
  canvas.hidden = false;
  current = null;
  try {
    status('Opening the video.');
    await open(url);
    // Work on at most 1280 px so large phone videos stay fast.
    const scale = Math.min(1, 1280 / Math.max(video.videoWidth, video.videoHeight));
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    await seek(0);
    const line = lineY();
    const counter = new Counter(line);
    draw([], line);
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
      draw(tracks, line);
      current = tracks;
      showCounts(counter.counts);
      frames += 1;
      const perFrame = (performance.now() - started) / frames;
      $('progress').value = time / end;
      status(`Counting in ${name}: ${time.toFixed(0)} of ${end.toFixed(0)} s, ${perFrame.toFixed(0)} ms per frame on your ${provider === 'webgpu' ? 'graphics chip' : 'processor'}.`);
      if (frames === 10 && perFrame > 700) $('slow').hidden = false;
    }
    const total = (way) => Object.values(counter.counts).reduce((sum, c) => sum + c[way], 0);
    status(`Done: ${total('in')} in and ${total('out')} out in ${name}.${video.duration > MAX_SECONDS ? ` Only the first ${MAX_SECONDS} seconds were analysed.` : ''}`);
  } catch (error) {
    if (me !== run) return;
    loading = false;
    status(/played/.test(error.message) ? error.message
      : 'The model could not be loaded or run. Try again, or watch the recorded result.', true);
  } finally {
    if (me === run) setRunning(false);
  }
}

$('sample').addEventListener('click', () => count(new URL('./media/traffic.mp4', location.href).href, 'the sample clip'));
$('file').addEventListener('change', ({ target }) => {
  const [file] = target.files;
  if (!file) return;
  if (own) URL.revokeObjectURL(own);
  own = URL.createObjectURL(file);
  target.value = '';
  count(own, 'your video');
});
$('stop').addEventListener('click', () => {
  run += 1;
  loading = false;
  setRunning(false);
  status('Stopped.');
  $('sample').focus();
});
$('line').addEventListener('input', ({ target }) => {
  $('line-value').textContent = `${target.value}% from the top`;
  if (current) draw(current, lineY());
});
$('show-recorded').addEventListener('click', () => {
  run += 1;
  loading = false;
  setRunning(false);
  canvas.hidden = true;
  $('recorded').hidden = false;
  $('recorded').play().catch(() => {}); // autoplay may be refused, the controls remain
  status('Recorded output of the original Python version, first 14 seconds. The numbers are drawn in the video.');
});
showCounts();
