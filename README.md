# Vehicle counter

Counts cars, motorcycles, buses and trucks that cross a line in a video. The model runs in your browser, so a video you choose never leaves your device.

**Live:** https://abdullah-vehicle-counter.vercel.app

![A motorway with the counting line, boxes around vehicles and a table of counts](site/og.png)

This is a browser port of my original Flask app, which is in [`legacy-flask/`](legacy-flask/).

## How it works

1. One frame every 0.08 seconds (every second frame at 25 fps) goes to YOLOv8n, exported to ONNX and run with ONNX Runtime Web: on the graphics chip through WebGPU if possible, otherwise on the processor.
2. A small tracker follows each box between frames by overlap and speed.
3. A vehicle is counted "in" when its centre moves down over the line, and "out" when it moves up.

On the bundled 14-second clip the port gives the same counts as Ultralytics' ByteTrack in Python: 3 cars and 1 truck in, 1 car out. `tests/counter.test.js` checks this against saved detections.

## Run it

Needs Node 26.

```sh
npm ci
npm start      # builds and serves http://localhost:4180
npm test
```

## Limits

- No accuracy has been measured. The model can confuse trucks, buses and vans.
- The tracker is simpler than ByteTrack: vehicles that hide each other can swap identities.
- Only the first 60 seconds of a video are analysed, and the first visit downloads about 18 MB (compressed).
- The original Python app labelled a vehicle by the single frame at the line. The port uses the label with the most confidence over all its frames.
- The Flask version needs its own videos: the two large sample files were replaced by short clips in `site/media/`.

## Licence and credits

AGPL-3.0, because it uses [Ultralytics YOLOv8](https://github.com/ultralytics/ultralytics) (AGPL-3.0). Inference by [ONNX Runtime Web](https://onnxruntime.ai) (MIT).
