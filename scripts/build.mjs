// Copies the site and the ONNX Runtime files it needs into dist/.
import { cp, mkdir, rm } from 'node:fs/promises';

await rm('dist', { recursive: true, force: true });
await cp('site', 'dist', { recursive: true });
await mkdir('dist/ort');
const ort = 'node_modules/onnxruntime-web/dist/';
for (const file of ['ort.webgpu.min.mjs', 'ort-wasm-simd-threaded.asyncify.mjs', 'ort-wasm-simd-threaded.asyncify.wasm']) {
  await cp(ort + file, `dist/ort/${file}`);
}
