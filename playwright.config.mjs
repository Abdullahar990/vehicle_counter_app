import { base } from './tests/playwright.base.mjs';

// Needs `npm run build` first. The clip in WebM is for browsers without H.264 (see tests/e2e/fixtures.mjs).
export default base({ port: 3420, command: 'cd tests/e2e/fixtures && cp traffic.webm ../../../dist/media/test-traffic.webm && cp short.webm ../../../dist/media/test-short.webm && cp short.mp4 ../../../dist/media/test-short.mp4 && cd ../../.. && PORT=3420 node scripts/serve.mjs' });
