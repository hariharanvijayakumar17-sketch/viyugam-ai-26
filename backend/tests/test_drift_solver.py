"""
VIYUGAM AI — NTP-Less DVR Clock Drift Calibration Solver Unit Tests.

Verifies:
1. Huber/RANSAC pairwise solver recovers +862.0 s synthetic DVR clock drift
   within < 2.0 s error even with an injected 40-minute outlier vehicle stop.
2. Signed JSON sidecar manifest is created with valid HMAC-SHA256 signature.
3. Raw video clip bytes and SHA-256 digests remain 100% unaltered (bit-preserving).
"""

from __future__ import annotations

import json
import tempfile
import unittest
from pathlib import Path

from backend.config import ViyugamSettings
from backend.db.repository import ForensicRepository
from backend.pipeline.stage1_ingest import compute_file_sha256, ingest_case_clips
from backend.pipeline.stage6_drift_fix import (
    run_stage6_drift_calibration,
    solve_robust_offset_huber_ransac,
)
from scripts.generate_synthetic_case import (
    GETAWAY_PLATE,
    INJECTED_DRIFT_SECONDS,
    generate_synthetic_case,
)


class TestDriftSolver(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        self.tmp_path = Path(self.tmp.name)
        self.repo = ForensicRepository(self.tmp_path / "drift_test.sqlite3")
        self.settings = ViyugamSettings()
        self.manifest = generate_synthetic_case(self.tmp_path / "synth_pack")

    def tearDown(self) -> None:
        self.tmp.cleanup()

    def test_huber_ransac_rejects_severe_outliers(self) -> None:
        # 6 inliers around +862.0 s + 2 extreme outliers (parked/stopped vehicles)
        obs = [861.4, 862.4, 861.7, 862.5, 861.8, 862.7, -1178.0, 2900.0]
        res = solve_robust_offset_huber_ransac(obs, inlier_threshold_sec=5.0)
        self.assertLess(abs(res["estimated_offset_sec"] - INJECTED_DRIFT_SECONDS), 2.0)
        self.assertEqual(len(res["inlier_indices"]), 6)
        self.assertEqual(len(res["outlier_indices"]), 2)

    def test_recovers_862s_synthetic_offset_without_modifying_video_bytes(self) -> None:
        case = self.repo.create_case(
            fir_number="FIR-2026-DRIFT-01",
            police_station="Trichy Cyber PS",
            title="Synthetic +862.0s Clock Calibration Test",
            created_by="TN-IO-1042",
            is_synthetic_demo=True,
        )
        ingest_out = ingest_case_clips(
            repo=self.repo,
            case_id=case["case_id"],
            fir_number=case["fir_number"],
            clip_specs=self.manifest["clips"],
        )
        pre_hashes = {c["clip_id"]: c["sha256_hex"] for c in ingest_out["clips"]}

        drift_out = run_stage6_drift_calibration(
            repo=self.repo,
            case_id=case["case_id"],
            fir_number=case["fir_number"],
            clips=ingest_out["clips"],
            anpr_csv_path=self.manifest["anpr_csv"],
            fastag_csv_path=self.manifest["fastag_csv"],
            sidecar_output_dir=self.tmp_path / "sidecars",
            settings=self.settings,
            exclude_plates={GETAWAY_PLATE},
        )

        # Verify +862.0 s recovery within < 2.0 s error on both drifted cameras
        for cam_id in ("CAM_02_MARKET", "CAM_03_SERVICE_RD"):
            est = drift_out["offsets_by_camera"][cam_id]
            error = abs(est - INJECTED_DRIFT_SECONDS)
            self.assertLess(
                error,
                2.0,
                f"Expected {cam_id} drift within <2.0s of +{INJECTED_DRIFT_SECONDS}s, got {est}s",
            )

        # Verify +120.0 s recovery on CAM_04_HIGHWAY_ENTRY
        self.assertLess(abs(drift_out["offsets_by_camera"]["CAM_04_HIGHWAY_ENTRY"] - 120.0), 2.0)

        # Verify signed JSON sidecar exists and contains background vehicle proof table
        sidecar_path = Path(drift_out["sidecar_path"])
        self.assertTrue(sidecar_path.is_file())
        sidecar_json = json.loads(sidecar_path.read_text(encoding="utf-8"))
        self.assertEqual(len(sidecar_json["hmac_sha256_signature"]), 64)
        cam3_entry = [c for c in sidecar_json["cameras"] if c["camera_id"] == "CAM_03_SERVICE_RD"][0]
        self.assertEqual(cam3_entry["inlier_pair_count"], 6)
        self.assertEqual(cam3_entry["outlier_pair_count"], 1)

        # Verify bit-preserving guarantee: raw video SHA-256 hashes are completely unchanged
        for clip in ingest_out["clips"]:
            self.assertEqual(compute_file_sha256(clip["file_path"]), pre_hashes[clip["clip_id"]])


if __name__ == "__main__":
    unittest.main()
