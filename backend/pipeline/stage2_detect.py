"""
VIYUGAM AI — Stage 2: Keyframe Sampler & Swappable Object Detection.

Samples keyframes at 1 FPS (CPU OpenVINO/ONNX) or 2 FPS (GPU CUDA/TensorRT)
to maximize station PC throughput while computing raw frame SHA-256 hashes
for forensic traceability.
"""

from __future__ import annotations

import hashlib
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import cv2
import numpy as np

from backend.config import ViyugamSettings, get_settings
from backend.engines.detector_interface import (
    Detection,
    ObjectDetectorInterface,
    build_detector,
)


@dataclass
class SampledFrameResult:
    """Detections and cryptographic metadata for a single sampled video frame."""

    clip_id: str
    camera_id: str
    frame_index: int
    timestamp_sec: float
    raw_frame_sha256: str
    detections: list[Detection]
    frame_bgr: np.ndarray


def _hash_frame_bytes(frame_bgr: np.ndarray) -> str:
    return hashlib.sha256(np.ascontiguousarray(frame_bgr).tobytes()).hexdigest()


def run_stage2_detection(
    *,
    clip_record: dict[str, Any],
    detector: ObjectDetectorInterface | None = None,
    settings: ViyugamSettings | None = None,
    sample_fps: float | None = None,
    conf_threshold: float = 0.25,
) -> list[SampledFrameResult]:
    """
    Sample keyframes from a read-only video clip and run object detection.

    Uses 1.0 FPS on CPU tiers and 2.0 FPS on GPU tiers by default.
    """
    cfg = settings or get_settings()
    det = detector or build_detector(cfg)
    target_fps = sample_fps or cfg.hardware.keyframe_sample_fps

    video_path = Path(clip_record["file_path"])
    if not video_path.is_file():
        raise FileNotFoundError(f"Clip not accessible for Stage 2: {video_path}")

    cap = cv2.VideoCapture(str(video_path))
    if not cap.isOpened():
        raise RuntimeError(f"OpenCV could not open clip: {video_path}")

    native_fps = float(cap.get(cv2.CAP_PROP_FPS) or clip_record.get("fps") or 10.0)
    stride = max(1, int(round(native_fps / max(0.25, target_fps))))

    sampled: list[SampledFrameResult] = []
    frame_idx = 0
    while True:
        ok, frame = cap.read()
        if not ok:
            break
        if frame_idx % stride == 0:
            ts_sec = round(frame_idx / native_fps, 3)
            dets = det.detect(frame, conf_threshold=conf_threshold)
            sampled.append(
                SampledFrameResult(
                    clip_id=clip_record["clip_id"],
                    camera_id=clip_record["camera_id"],
                    frame_index=frame_idx,
                    timestamp_sec=ts_sec,
                    raw_frame_sha256=_hash_frame_bytes(frame),
                    detections=dets,
                    frame_bgr=frame,
                )
            )
        frame_idx += 1

    cap.release()
    return sampled
