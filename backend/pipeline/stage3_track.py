"""
VIYUGAM AI — Stage 3: Clean-Room ByteTrack Two-Stage IoU Tracker & Keyframe Selector.

Implements two-stage detection association (high-confidence pass followed by
low-confidence recovery pass for occluded targets) using linear sum assignment,
and selects the top 3–5 sharpest crops per tracklet via Laplacian variance to
conserve station CPU/RAM during downstream Re-ID.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import cv2
import numpy as np
from scipy.optimize import linear_sum_assignment

from backend.config import ViyugamSettings, get_settings
from backend.db.repository import ForensicRepository
from backend.engines.detector_interface import Detection
from backend.pipeline.stage2_detect import SampledFrameResult


def compute_iou(
    box_a: tuple[float, float, float, float],
    box_b: tuple[float, float, float, float],
) -> float:
    """Compute Intersection-over-Union between two (x1, y1, x2, y2) boxes."""
    ax1, ay1, ax2, ay2 = box_a
    bx1, by1, bx2, by2 = box_b
    inter_x1 = max(ax1, bx1)
    inter_y1 = max(ay1, by1)
    inter_x2 = min(ax2, bx2)
    inter_y2 = min(ay2, by2)
    inter_w = max(0.0, inter_x2 - inter_x1)
    inter_h = max(0.0, inter_y2 - inter_y1)
    inter_area = inter_w * inter_h
    if inter_area <= 0.0:
        return 0.0
    area_a = max(0.0, ax2 - ax1) * max(0.0, ay2 - ay1)
    area_b = max(0.0, bx2 - bx1) * max(0.0, by2 - by1)
    union = area_a + area_b - inter_area
    return float(inter_area / union) if union > 0.0 else 0.0


def compute_crop_sharpness(crop_bgr: np.ndarray) -> float:
    """Variance of Laplacian sharpness metric for selecting crisp tracklet crops."""
    if crop_bgr.size == 0 or crop_bgr.shape[0] < 4 or crop_bgr.shape[1] < 4:
        return 0.0
    gray = cv2.cvtColor(crop_bgr, cv2.COLOR_BGR2GRAY)
    return float(cv2.Laplacian(gray, cv2.CV_64F).var())


@dataclass
class _TrackObservation:
    frame_index: int
    timestamp_sec: float
    bbox_xyxy: tuple[float, float, float, float]
    confidence: float
    sharpness: float
    crop_bgr: np.ndarray
    raw_frame_bgr: np.ndarray
    raw_frame_sha256: str


@dataclass
class ActiveTrack:
    track_id: int
    entity_class: str
    last_bbox: tuple[float, float, float, float]
    velocity_xy: tuple[float, float] = (0.0, 0.0)
    last_frame_idx: int = 0
    lost_steps: int = 0
    observations: list[_TrackObservation] = field(default_factory=list)

    def predicted_bbox(self) -> tuple[float, float, float, float]:
        """Constant-velocity one-step prediction to maintain association across motion."""
        x1, y1, x2, y2 = self.last_bbox
        vx, vy = self.velocity_xy
        return (x1 + vx, y1 + vy, x2 + vx, y2 + vy)

    def update(self, obs: _TrackObservation) -> None:
        if self.observations:
            prev = self.last_bbox
            prev_cx = (prev[0] + prev[2]) / 2.0
            prev_cy = (prev[1] + prev[3]) / 2.0
            cur_cx = (obs.bbox_xyxy[0] + obs.bbox_xyxy[2]) / 2.0
            cur_cy = (obs.bbox_xyxy[1] + obs.bbox_xyxy[3]) / 2.0
            # Exponential smoothing of velocity
            self.velocity_xy = (
                0.6 * (cur_cx - prev_cx) + 0.4 * self.velocity_xy[0],
                0.6 * (cur_cy - prev_cy) + 0.4 * self.velocity_xy[1],
            )
        self.last_bbox = obs.bbox_xyxy
        self.last_frame_idx = obs.frame_index
        self.lost_steps = 0
        self.observations.append(obs)


class ByteTrackEngine:
    """
    Clean-room ByteTrack two-stage association tracker per entity class.
    - Pass 1: Match high-confidence boxes (>= high_thresh) to active tracks.
    - Pass 2: Match low-confidence boxes (low_thresh..high_thresh) to unmatched tracks
      to survive partial occlusions without breaking tracklet identity.
    """

    def __init__(
        self,
        *,
        high_thresh: float = 0.55,
        low_thresh: float = 0.15,
        iou_match_thresh: float = 0.12,
        max_lost_steps: int = 4,
    ) -> None:
        self.high_thresh = high_thresh
        self.low_thresh = low_thresh
        self.iou_match_thresh = iou_match_thresh
        self.max_lost_steps = max_lost_steps
        self._next_id = 1
        self._active: list[ActiveTrack] = []
        self._finished: list[ActiveTrack] = []

    def _match_iou(
        self,
        tracks: list[ActiveTrack],
        detections: list[Detection],
        min_iou: float,
    ) -> tuple[list[tuple[int, int]], list[int], list[int]]:
        if not tracks or not detections:
            return [], list(range(len(tracks))), list(range(len(detections)))

        cost = np.ones((len(tracks), len(detections)), dtype=np.float64)
        for ti, tr in enumerate(tracks):
            pred = tr.predicted_bbox()
            for di, det in enumerate(detections):
                if tr.entity_class != det.class_name:
                    cost[ti, di] = 1.0
                    continue
                iou = max(
                    compute_iou(pred, det.bbox_xyxy),
                    compute_iou(tr.last_bbox, det.bbox_xyxy),
                )
                # Mild spatial proximity fallback for fast keyframe strides (1 FPS)
                if iou == 0.0:
                    pcx = (pred[0] + pred[2]) / 2.0
                    pcy = (pred[1] + pred[3]) / 2.0
                    dcx, dcy = det.center
                    dist = float(np.hypot(pcx - dcx, pcy - dcy))
                    if dist < 135.0:
                        iou = max(min_iou, 0.25 * (1.0 - dist / 135.0))
                cost[ti, di] = 1.0 - iou

        row_ind, col_ind = linear_sum_assignment(cost)
        matched: list[tuple[int, int]] = []
        matched_t: set[int] = set()
        matched_d: set[int] = set()
        for r, c in zip(row_ind.tolist(), col_ind.tolist()):
            if (1.0 - cost[r, c]) >= min_iou:
                matched.append((r, c))
                matched_t.add(r)
                matched_d.add(c)

        unmatched_t = [i for i in range(len(tracks)) if i not in matched_t]
        unmatched_d = [i for i in range(len(detections)) if i not in matched_d]
        return matched, unmatched_t, unmatched_d

    @staticmethod
    def _safe_crop(frame: np.ndarray, bbox: tuple[float, float, float, float]) -> np.ndarray:
        h, w, _ = frame.shape
        x1 = max(0, min(w - 1, int(round(bbox[0]))))
        y1 = max(0, min(h - 1, int(round(bbox[1]))))
        x2 = max(x1 + 1, min(w, int(round(bbox[2]))))
        y2 = max(y1 + 1, min(h, int(round(bbox[3]))))
        return frame[y1:y2, x1:x2].copy()

    def step(self, frame_result: SampledFrameResult) -> None:
        high_dets = [
            d for d in frame_result.detections if d.confidence >= self.high_thresh
        ]
        low_dets = [
            d
            for d in frame_result.detections
            if self.low_thresh <= d.confidence < self.high_thresh
        ]

        # Pass 1: High-confidence association
        matched_1, unmatched_t1, unmatched_d1 = self._match_iou(
            self._active, high_dets, self.iou_match_thresh
        )
        for ti, di in matched_1:
            det = high_dets[di]
            crop = self._safe_crop(frame_result.frame_bgr, det.bbox_xyxy)
            self._active[ti].update(
                _TrackObservation(
                    frame_index=frame_result.frame_index,
                    timestamp_sec=frame_result.timestamp_sec,
                    bbox_xyxy=det.bbox_xyxy,
                    confidence=det.confidence,
                    sharpness=compute_crop_sharpness(crop),
                    crop_bgr=crop,
                    raw_frame_bgr=frame_result.frame_bgr,
                    raw_frame_sha256=frame_result.raw_frame_sha256,
                )
            )

        # Pass 2: Low-confidence recovery for unmatched active tracks (occlusion handling)
        remaining_tracks = [self._active[i] for i in unmatched_t1]
        matched_2, unmatched_t2_rel, _ = self._match_iou(
            remaining_tracks, low_dets, self.iou_match_thresh * 0.8
        )
        for rel_ti, di in matched_2:
            det = low_dets[di]
            crop = self._safe_crop(frame_result.frame_bgr, det.bbox_xyxy)
            remaining_tracks[rel_ti].update(
                _TrackObservation(
                    frame_index=frame_result.frame_index,
                    timestamp_sec=frame_result.timestamp_sec,
                    bbox_xyxy=det.bbox_xyxy,
                    confidence=det.confidence,
                    sharpness=compute_crop_sharpness(crop),
                    crop_bgr=crop,
                    raw_frame_bgr=frame_result.frame_bgr,
                    raw_frame_sha256=frame_result.raw_frame_sha256,
                )
            )

        # Increment lost counter on tracks still unmatched
        still_lost = {remaining_tracks[i].track_id for i in unmatched_t2_rel}
        survivors: list[ActiveTrack] = []
        for tr in self._active:
            if tr.track_id in still_lost:
                tr.lost_steps += 1
            if tr.lost_steps > self.max_lost_steps:
                self._finished.append(tr)
            else:
                survivors.append(tr)
        self._active = survivors

        # Spawn new tracks only from unmatched high-confidence detections
        for di in unmatched_d1:
            det = high_dets[di]
            crop = self._safe_crop(frame_result.frame_bgr, det.bbox_xyxy)
            new_track = ActiveTrack(
                track_id=self._next_id,
                entity_class=det.class_name,
                last_bbox=det.bbox_xyxy,
                last_frame_idx=frame_result.frame_index,
            )
            self._next_id += 1
            new_track.update(
                _TrackObservation(
                    frame_index=frame_result.frame_index,
                    timestamp_sec=frame_result.timestamp_sec,
                    bbox_xyxy=det.bbox_xyxy,
                    confidence=det.confidence,
                    sharpness=compute_crop_sharpness(crop),
                    crop_bgr=crop,
                    raw_frame_bgr=frame_result.frame_bgr,
                    raw_frame_sha256=frame_result.raw_frame_sha256,
                )
            )
            self._active.append(new_track)

    def finalize(self) -> list[ActiveTrack]:
        all_tracks = self._finished + self._active
        self._active = []
        self._finished = []
        return sorted(all_tracks, key=lambda t: t.track_id)


def run_stage3_tracking(
    *,
    repo: ForensicRepository,
    case_id: str,
    clip_record: dict[str, Any],
    sampled_frames: list[SampledFrameResult],
    crops_output_dir: Path | str,
    settings: ViyugamSettings | None = None,
) -> list[dict[str, Any]]:
    """
    Run ByteTrack across sampled frames of one clip, select top 3–5 sharpest crops
    per tracklet, save crops & raw keyframe evidence, and persist to SQLite.
    """
    cfg = settings or get_settings()
    out_dir = Path(crops_output_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    tracker = ByteTrackEngine()
    for fr in sampled_frames:
        tracker.step(fr)
    tracks = tracker.finalize()

    top_k = max(3, min(5, cfg.keyframe_crops_per_tracklet))
    persisted: list[dict[str, Any]] = []

    for tr in tracks:
        if not tr.observations:
            continue
        # Rank observations by Laplacian sharpness and retain top 3–5 sharpest crops
        ranked = sorted(tr.observations, key=lambda o: o.sharpness, reverse=True)[:top_k]
        crop_paths: list[str] = []
        for rank_idx, obs in enumerate(ranked):
            crop_file = (
                out_dir
                / f"{clip_record['camera_id']}_trk{tr.track_id:03d}_{tr.entity_class}_k{rank_idx}.png"
            )
            cv2.imwrite(str(crop_file), obs.crop_bgr)
            crop_paths.append(str(crop_file))

        # Save the sharpest raw uncropped frame for forensic officer inspection
        best_obs = ranked[0]
        raw_frame_file = (
            out_dir / f"{clip_record['camera_id']}_trk{tr.track_id:03d}_raw_frame.png"
        )
        cv2.imwrite(str(raw_frame_file), best_obs.raw_frame_bgr)

        trajectory = [
            {
                "frame": o.frame_index,
                "ts_sec": o.timestamp_sec,
                "x1": round(o.bbox_xyxy[0], 1),
                "y1": round(o.bbox_xyxy[1], 1),
                "x2": round(o.bbox_xyxy[2], 1),
                "y2": round(o.bbox_xyxy[3], 1),
                "conf": round(o.confidence, 4),
            }
            for o in tr.observations
        ]

        stored = repo.insert_tracklet(
            {
                "case_id": case_id,
                "clip_id": clip_record["clip_id"],
                "local_track_id": tr.track_id,
                "entity_class": tr.entity_class,
                "start_frame": tr.observations[0].frame_index,
                "end_frame": tr.observations[-1].frame_index,
                "start_offset_sec": tr.observations[0].timestamp_sec,
                "end_offset_sec": tr.observations[-1].timestamp_sec,
                "raw_osd_first_ts": clip_record.get("raw_osd_start_utc", ""),
                "best_crop_paths": crop_paths,
                "bbox_trajectory": trajectory,
            }
        )
        stored["_best_raw_frame_path"] = str(raw_frame_file)
        stored["_best_raw_frame_sha256"] = best_obs.raw_frame_sha256
        stored["_best_bbox"] = list(best_obs.bbox_xyxy)
        persisted.append(stored)

    return persisted
