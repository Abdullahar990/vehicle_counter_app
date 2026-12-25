// Local preview of dist/ with the same headers as production.
import { createReadStream, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';

const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.wasm': 'application/wasm', '.mp4': 'video/mp4', '.webm': 'video/webm', '.png': 'image/png',
  '.webp': 'image/webp', '.woff2': 'font/woff2' };
const headers = Object.fromEntries(
  JSON.parse(readFileSync('vercel.json')).headers[0].headers.map(({ key, value }) => [key, value]));
const port = process.env.PORT || 4180;

createServer((req, res) => {
  const path = normalize(new URL(req.url, 'http://x').pathname).replace(/\/$/, '/index.html');
  const file = join('dist', path);
  let size;
  try { size = statSync(file).size; } catch {
    // Vercel answers unknown addresses with 404.html by itself.
    res.writeHead(404, { ...headers, 'Content-Type': types['.html'] }).end(readFileSync('dist/404.html'));
    return;
  }
  const base = { ...headers, 'Content-Type': types[extname(file)] || 'application/octet-stream', 'Accept-Ranges': 'bytes' };
  const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || '');
  if (range) {
    const start = +range[1], end = Math.min(range[2] ? +range[2] : size - 1, size - 1);
    res.writeHead(206, { ...base, 'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': end - start + 1 });
    createReadStream(file, { start, end }).pipe(res);
  } else {
    res.writeHead(200, { ...base, 'Content-Length': size });
    createReadStream(file).pipe(res);
  }
}).listen(port, () => console.log(`http://localhost:${port}`));
