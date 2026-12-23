import { base } from './tests/playwright.base.mjs';

// Needs `npm run build` first. The clip in WebM is for browsers without H.264 (see tests/e2e/fixtures.mjs).
export default base({ port: 3420, command: 'cp tests/e2e/fixtures/traffic.webm dist/media/test-traffic.webm && PORT=3420 node scripts/serve.mjs' });
