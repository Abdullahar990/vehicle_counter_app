// Runs YOLOv8n off the main thread, on the GPU when WebGPU works and on the CPU otherwise.
import * as ort from './ort/ort.webgpu.min.mjs';
import { decode, letterbox } from './counter.js';

const W = 640, H = 384;
const canvas = new OffscreenCanvas(W, H);
const ctx = canvas.getContext('2d', { willReadFrequently: true });
const input = new Float32Array(3 * W * H);
let session;

ort.env.wasm.wasmPaths = new URL('./ort/', import.meta.url).href;
ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1;

async function infer(data) {
  const output = await session.run({ [session.inputNames[0]]: new ort.Tensor('float32', data, [1, 3, H, W]) });
  return output[session.outputNames[0]];
}

async function load() {
  const response = await fetch('./model/yolov8n.onnx');
  if (!response.ok) throw new Error(`model: HTTP ${response.status}`);
  const model = new Uint8Array(await response.arrayBuffer());
  for (const provider of navigator.gpu ? ['webgpu', 'wasm'] : ['wasm']) {
    try {
      session = await ort.InferenceSession.create(model, { executionProviders: [provider] });
      await infer(input); // the first run compiles the model, and shows whether this provider really works
      return provider;
    } catch (error) {
      if (provider === 'wasm') throw error;
    }
  }
}

async function detect(bitmap) {
  const fit = letterbox(bitmap.width, bitmap.height, W, H);
  ctx.fillStyle = 'rgb(114, 114, 114)';
  ctx.fillRect(0, 0, W, H);
  ctx.drawImage(bitmap, fit.x, fit.y, fit.w, fit.h);
  bitmap.close();
  const { data } = ctx.getImageData(0, 0, W, H);
  const size = W * H;
  for (let i = 0; i < size; i++) {
    input[i] = data[i * 4] / 255;
    input[i + size] = data[i * 4 + 1] / 255;
    input[i + 2 * size] = data[i * 4 + 2] / 255;
  }
  const tensor = await infer(input);
  return decode(tensor.data, tensor.dims[2], fit);
}

// One request at a time: overlapping runs on one WebGPU session never finish.
let queue = Promise.resolve();
self.onmessage = ({ data: { id, bitmap } }) => {
  queue = queue.then(async () => {
    try {
      self.postMessage({ id, result: bitmap ? await detect(bitmap) : await load() });
    } catch (error) {
      self.postMessage({ id, error: String(error) });
    }
  });
};
