"""Counts the sample clip with the original Python version and saves the detections that the tests replay.

    pip install ultralytics lap flask
    python scripts/count_clip.py

Writes tests/fixtures/traffic-detections.json. The annotated video goes to static/processed/ in a temporary folder."""
import json
import os
import sys
import tempfile
from pathlib import Path

import cv2
from ultralytics import YOLO

root = Path(__file__).resolve().parent.parent
clip = root / "site/media/traffic.mp4"
os.chdir(tempfile.mkdtemp())
os.symlink(root / "legacy-flask/yolov8n.pt", "yolov8n.pt")
sys.path.insert(0, str(root / "legacy-flask"))
import app as legacy  # noqa: E402  it opens yolov8n.pt and static/ in the current folder

legacy.process_video(str(clip))
print("Python, ByteTrack:", legacy.vehicle_counts)
print("Annotated video:", Path(legacy.OUTPUT_VIDEO).resolve())

model, video, frames, index = YOLO("yolov8n.pt"), cv2.VideoCapture(str(clip)), [], 0
while (read := video.read())[0]:
    if index % 2 == 0:  # the app looks at one frame every 0.08 s
        boxes = model(read[1], classes=[2, 3, 5, 7], verbose=False)[0].boxes
        frames.append([[*(round(v, 2) for v in box), round(score, 4), int(kind)]
                       for box, score, kind in zip(boxes.xyxy.tolist(), boxes.conf.tolist(), boxes.cls.tolist())])
    index += 1
(root / "tests/fixtures/traffic-detections.json").write_text(json.dumps(frames, separators=(",", ":")))
print(len(frames), "frames saved")
