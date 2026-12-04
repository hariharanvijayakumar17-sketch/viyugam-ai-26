"""
VIYUGAM AI — Stage 6: Bit-Preserving NTP-Less DVR Clock Calibration Solver.

Recovers arbitrary uncalibrated DVR clock offsets (delta_c) post-hoc without
internet NTP sync and WITHOUT modifying a single byte of raw seized video:
1. Matches background uninvolved vehicle plates observed at uncalibrated DVRs
   against UTC-anchored FASTag/ANPR toll plazas (or reference cameras).
2. Rejects outlier vehicles (e.g., vehicles that parked or stopped mid-corridor)
   via 1D RANSAC consensus followed by Huber robust least squares (`scipy.optimize.least_squares`).
3. Writes an HMAC-SHA256 signed JSON sidecar manifest referencing original raw
   clip SHA-256 digests so raw video bitstreams remain untouched.
"""

from __future__ import annotations

import hashlib
import hmac
import json
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd
from scipy.optimize import least_squares

from backend.config import IST_UTC_OFFSET_SECONDS, ViyugamSettings, get_settings
from backend.db.repository import ForensicRepository, utc_now_iso
from backend.pipeline.stage5_handoff import normalize_indian_plate

IST = timezone(timedelta(seconds=IST_UTC_OFFSET_SECONDS))


def _parse_utc(ts_str: str) -> datetime:
    return datetime.fromisoformat(ts_str.replace("Z", "+00:00")).astimezone(timezone.utc)


def solve_robust_offset_huber_ransac(
    raw_observations_sec: list[float],
    inlier_threshold_sec: float = 5.0,
) -> dict[str, Any]:
    """
    Solve scalar DVR clock offset delta_c from noisy pairwise observations using
    1D RANSAC inlier consensus followed by Huber robust least-squares refinement.
    """
    if not raw_observations_sec:
        return {
            "estimated_offset_sec": 0.0,
            "residual_mae_sec": 0.0,
            "inlier_indices": [],
            "outlier_indices": [],
        }

    arr = np.asarray(raw_observations_sec, dtype=np.float64)
    if arr.size == 1:
        return {
            "estimated_offset_sec": round(float(arr[0]), 3),
            "residual_mae_sec": 0.0,
            "inlier_indices": [0],
            "outlier_indices": [],
        }

    # Step 1: Deterministic 1D RANSAC — evaluate every sample as candidate consensus center
    best_inliers: np.ndarray = np.array([], dtype=int)
    best_score = -1.0
    for candidate in arr:
        residuals = np.abs(arr - candidate)
        inliers = np.where(residuals <= inlier_threshold_sec)[0]
        # Prefer larger inlier count; break ties by tighter inlier tightness
        score = float(len(inliers)) - float(np.mean(residuals[inliers])) * 1e-3 if len(inliers) > 0 else 0.0
        if score > best_score:
            best_score = score
            best_inliers = inliers

    if best_inliers.size == 0:
        best_inliers = np.arange(arr.size)

    inlier_vals = arr[best_inliers]
    init_guess = float(np.median(inlier_vals))

    # Step 2: Huber robust least-squares refinement over inliers
    opt = least_squares(
        fun=lambda x: inlier_vals - x[0],
        x0=np.array([init_guess], dtype=np.float64),
        loss="huber",
        f_scale=1.5,
    )
    delta_c = float(opt.x[0])
    mae = float(np.mean(np.abs(inlier_vals - delta_c)))

    inlier_set = set(best_inliers.tolist())
    outlier_indices = [i for i in range(arr.size) if i not in inlier_set]
    return {
        "estimated_offset_sec": round(delta_c, 3),
        "residual_mae_sec": round(mae, 3),
        "inlier_indices": sorted(inlier_set),
        "outlier_indices": outlier_indices,
    }


def _apply_offset_to_ist(raw_osd_utc_str: str, offset_sec: float) -> str:
    if not raw_osd_utc_str:
        return ""
    raw_dt = _parse_utc(raw_osd_utc_str)
    true_utc = raw_dt - timedelta(seconds=offset_sec)
    return true_utc.astimezone(IST).strftime("%Y-%m-%dT%H:%M:%S+05:30")


def run_stage6_drift_calibration(
    *,
    repo: ForensicRepository,
    case_id: str,
    fir_number: str,
    clips: list[dict[str, Any]],
    anpr_csv_path: Path | str,
    fastag_csv_path: Path | str | None = None,
    sidecar_output_dir: Path | str,
    settings: ViyugamSettings | None = None,
    exclude_plates: set[str] | None = None,
    actor_user_id: str = "SYSTEM-PIPELINE",
    actor_badge_id: str = "SYS-DRIFT",
    actor_role: str = "OFFICER",
) -> dict[str, Any]:
    """
    Solve pairwise DVR clock drift per camera using uninvolved background vehicles
    matched against UTC-anchored toll plazas, write a signed JSON sidecar manifest,
    and update calibrated IST metadata without modifying raw video files.
    """
    cfg = settings or get_settings()
    sidecar_dir = Path(sidecar_output_dir)
    sidecar_dir.mkdir(parents=True, exist_ok=True)

    anpr_df = pd.read_csv(anpr_csv_path)
    anpr_df["_norm_plate"] = anpr_df["plate_number"].astype(str).map(normalize_indian_plate)
    excluded = {normalize_indian_plate(p) for p in (exclude_plates or set())}

    # Collect UTC anchor timestamps from FASTag CSV and UTC-anchored ANPR rows
    utc_anchors: dict[str, datetime] = {}
    if fastag_csv_path and Path(fastag_csv_path).is_file():
        ftg_df = pd.read_csv(fastag_csv_path)
        for _, r in ftg_df.iterrows():
            plate = normalize_indian_plate(str(r["plate_number"]))
            if plate and plate not in excluded:
                utc_anchors[plate] = _parse_utc(str(r["utc_timestamp"]))

    anchored_anpr = anpr_df[anpr_df["is_utc_anchored"] == 1]
    for _, r in anchored_anpr.iterrows():
        plate = r["_norm_plate"]
        if plate and plate not in excluded and plate not in utc_anchors:
            utc_anchors[plate] = _parse_utc(str(r["raw_osd_utc"]))

    camera_results: dict[str, dict[str, Any]] = {}
    sidecar_cameras: list[dict[str, Any]] = []

    for clip in clips:
        cam_id = clip["camera_id"]
        cam_rows = anpr_df[
            (anpr_df["camera_id"] == cam_id) & (anpr_df["is_utc_anchored"] == 0)
        ]

        observations: list[float] = []
        pair_details: list[dict[str, Any]] = []

        for _, row in cam_rows.iterrows():
            plate = row["_norm_plate"]
            if not plate or plate in excluded or plate not in utc_anchors:
                continue
            raw_cam_dt = _parse_utc(str(row["raw_osd_utc"]))
            utc_toll_dt = utc_anchors[plate]
            nominal_travel = float(row.get("nominal_travel_to_toll_sec", 0.0) or 0.0)
            expected_true_cam_dt = utc_toll_dt - timedelta(seconds=nominal_travel)
            observed_delta = (raw_cam_dt - expected_true_cam_dt).total_seconds()
            observations.append(observed_delta)
            pair_details.append(
                {
                    "plate_number": plate,
                    "camera_raw_osd_utc": str(row["raw_osd_utc"]),
                    "anchor_utc": utc_toll_dt.strftime("%Y-%m-%dT%H:%M:%SZ"),
                    "nominal_travel_sec": nominal_travel,
                    "observed_offset_sec": round(observed_delta, 3),
                    "is_inlier": True,
                }
            )

        solved = solve_robust_offset_huber_ransac(
            observations, inlier_threshold_sec=cfg.drift_inlier_threshold_sec
        )
        for out_idx in solved["outlier_indices"]:
            pair_details[out_idx]["is_inlier"] = False

        est_offset = solved["estimated_offset_sec"]
        calibrated_ist = _apply_offset_to_ist(clip.get("raw_osd_start_utc", ""), est_offset)
        repo.update_clip_calibration(clip["clip_id"], est_offset, calibrated_ist)

        sidecar_cameras.append(
            {
                "camera_id": cam_id,
                "clip_id": clip["clip_id"],
                "raw_clip_file_name": clip["file_name"],
                "raw_clip_sha256": clip["sha256_hex"],
                "raw_osd_start_utc": clip.get("raw_osd_start_utc", ""),
                "calibrated_start_ist": calibrated_ist,
                "estimated_offset_sec": est_offset,
                "residual_mae_sec": solved["residual_mae_sec"],
                "inlier_pair_count": len(solved["inlier_indices"]),
                "outlier_pair_count": len(solved["outlier_indices"]),
                "matched_background_vehicles": pair_details,
            }
        )

    # Write bit-preserving HMAC-SHA256 signed JSON sidecar manifest
    sidecar_payload = {
        "schema_version": "viyugam-drift-sidecar-v1",
        "case_id": case_id,
        "fir_number": fir_number,
        "bit_preserving_guarantee": "Raw seized video bitstreams are NEVER modified; offsets are applied strictly via this signed sidecar.",
        "solver_method": "HUBER_RANSAC_PAIRWISE",
        "generated_utc": utc_now_iso(),
        "cameras": sidecar_cameras,
    }
    canonical = json.dumps(sidecar_payload, sort_keys=True, separators=(",", ":")).encode("utf-8")
    signature_hex = hmac.new(
        cfg.jwt_secret_key.encode("utf-8"), canonical, hashlib.sha256
    ).hexdigest()
    signed_manifest = {
        **sidecar_payload,
        "hmac_sha256_signature": signature_hex,
    }

    sidecar_path = sidecar_dir / f"{case_id}_clock_calibration_sidecar.json"
    sidecar_bytes = json.dumps(signed_manifest, indent=2).encode("utf-8")
    sidecar_path.write_bytes(sidecar_bytes)
    sidecar_sha256 = hashlib.sha256(sidecar_bytes).hexdigest()

    for cam_entry in sidecar_cameras:
        stored = repo.upsert_clock_offset(
            {
                "case_id": case_id,
                "camera_id": cam_entry["camera_id"],
                "estimated_offset_sec": cam_entry["estimated_offset_sec"],
                "residual_mae_sec": cam_entry["residual_mae_sec"],
                "solver_method": "HUBER_RANSAC_PAIRWISE",
                "inlier_pair_count": cam_entry["inlier_pair_count"],
                "matched_vehicles": cam_entry["matched_background_vehicles"],
                "sidecar_path": str(sidecar_path),
                "sidecar_sha256": sidecar_sha256,
            }
        )
        camera_results[cam_entry["camera_id"]] = stored

    repo.append_audit_event(
        case_id=case_id,
        fir_number=fir_number,
        actor_user_id=actor_user_id,
        actor_badge_id=actor_badge_id,
        actor_role=actor_role,
        action_type="STAGE6_DRIFT_CALIBRATION_SIGNED",
        target_entity_type="clock_sidecar",
        target_entity_id=sidecar_path.name,
        payload={
            "cameras_calibrated": len(sidecar_cameras),
            "sidecar_sha256": sidecar_sha256,
            "offsets": {c["camera_id"]: c["estimated_offset_sec"] for c in sidecar_cameras},
        },
    )

    return {
        "sidecar_path": str(sidecar_path),
        "sidecar_sha256": sidecar_sha256,
        "hmac_sha256_signature": signature_hex,
        "offsets_by_camera": {
            c["camera_id"]: c["estimated_offset_sec"] for c in sidecar_cameras
        },
        "camera_records": camera_results,
    }
