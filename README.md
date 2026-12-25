# Vehicle counter

Counts cars, motorcycles, buses and trucks that cross a line in a video. The model runs in your browser, so a video you choose never leaves your device.

**Live:** https://abdullah-vehicle-counter.vercel.app

![The counter after counting the sample clip: a city freeway with the counting line, boxes around the vehicles, the counts and the controls](site/og.png)

This is a browser port of my original Flask app, which is in [`legacy-flask/`](legacy-flask/).

## How it works

1. One frame every 0.08 seconds (every second frame at 25 fps) goes to YOLOv8n, exported to ONNX and run with ONNX Runtime Web: on the graphics chip through WebGPU if possible, otherwise on the processor.
2. A small tracker follows each box between frames by overlap and speed.
3. A vehicle is counted "in" when its centre moves down over the line, and "out" when it moves up. Drag the handle on the line, or use the arrow keys, to move it.

On the bundled 14-second clip the two versions come close but do not give the same counts:

| | In | Out |
|---|---|---|
| Original Python version (Ultralytics' ByteTrack) | 14 cars | 21 cars |
| This browser version | 14: 13 cars, 1 truck | 22: 21 cars, 1 bus |

No accuracy has been measured, so neither is known to be right. `tests/counter.test.js` checks the browser numbers against detections saved by `scripts/count_clip.py`.

## Run it

Needs Node 26.

```sh
npm ci
npm start      # builds and serves http://localhost:4180
npm test
npm run build && npm run test:e2e   # browser tests; on a Mac they use the installed Chrome
```

## Tests

- `tests/counter.test.js`: the counting logic.
- `tests/e2e/`: journeys, the line by mouse, touch and keyboard, layout from 320 to 1920 px, accessibility and contrast on glass, at 390 and 1440 px. A stub in place of the model worker returns the saved detections, so they are quick and exact. Most play only the first 2.4 seconds of the clip; one test in each browser counts all of it. `TOUR=<folder> npx playwright test tour --project='*1440*'` saves a picture of every state at six widths, to be looked at. One test (`@model`) runs the real model in Google Chrome.
- GitHub Actions runs them in Chromium, Firefox and WebKit, compares screenshots in Chromium and runs Lighthouse before the model is loaded.
- Open-source Chromium, and Firefox and WebKit on some Linux systems, cannot play H.264. There the journeys use the same clip as WebM, and the "cannot be played" message is tested instead. The sample clip itself is only tried where H.264 plays.

## Limits

- No accuracy has been measured. The model can confuse trucks, buses and vans.
- The tracker is simpler than ByteTrack: vehicles that hide each other can swap identities.
- Only the first 60 seconds of a video are analysed, and the first visit downloads about 18 MB (compressed).
- The original Python app labelled a vehicle by the single frame at the line. The port uses the label with the most confidence over all its frames.
- The Flask version needs its own videos: the two large sample files were replaced by short clips in `site/media/`.

## The sample clip

`site/media/traffic.mp4` is 14 seconds of a city freeway in daylight. Where it comes from and under which licence is in [CREDITS.md](CREDITS.md); it is not covered by this project's AGPL licence.

## Licence and credits

AGPL-3.0, because it uses [Ultralytics YOLOv8](https://github.com/ultralytics/ultralytics) (AGPL-3.0). Inference by [ONNX Runtime Web](https://onnxruntime.ai) (MIT). Icons from [Lucide](https://lucide.dev) (ISC). Fallback font [Inter](https://github.com/rsms/inter) (OFL-1.1).
