// Copies the site and the ONNX Runtime files it needs into dist/.
import { cp, mkdir, rm, stat, writeFile } from 'node:fs/promises';

await rm('dist', { recursive: true, force: true });
await cp('site', 'dist', { recursive: true });
await mkdir('dist/ort');
const ort = 'node_modules/onnxruntime-web/dist/';
for (const file of ['ort.webgpu.min.mjs', 'ort-wasm-simd-threaded.asyncify.mjs', 'ort-wasm-simd-threaded.asyncify.wasm']) {
  await cp(ort + file, `dist/ort/${file}`);
}
await cp('node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2', 'dist/inter.woff2');
// Compressed responses carry no usable length, so the page gets the real total from here.
const sizes = await Promise.all(['dist/ort/ort-wasm-simd-threaded.asyncify.wasm', 'dist/model/yolov8n.onnx'].map((f) => stat(f)));
await writeFile('dist/model/total.json', String(sizes.reduce((sum, s) => sum + s.size, 0)));
