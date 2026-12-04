"""
Milestone 2 Verification Suite — Stages 2, 3, 4 & Offline Tamil Translator.

Verifies:
1. Stage 2 keyframe sampler detects synthetic persons and vehicles cleanly.
2. Stage 3 ByteTrack two-stage IoU association recovers occluded low-confidence boxes
   and selects top 3–5 sharpest crops per tracklet.
3. Offline Tamil -> English translator converts the synthetic Tamil query accurately.
4. Stage 4 multimodal fusion enforces the < 0.90 mandatory officer review hold gate
   and persists embeddings and candidate leads.
"""

from __future__ import annotations

import json
import tempfile
import unittest
from pathlib import Path

import numpy as np

from backend.config import ViyugamSettings
from backend.db.repository import ForensicRepository
from backend.engines.detector_interface import Detection, build_detector
from backend.pipeline.stage1_ingest import ingest_case_clips
from backend.pipeline.stage2_detect import SampledFrameResult, run_stage2_detection
from backend.pipeline.stage3_track import ByteTrackEngine, run_stage3_tracking
from backend.pipeline.stage4_reid import fuse_multimodal_scores, run_stage4_reid
from backend.services.translator import OfflineQueryTranslator
from scripts.generate_synthetic_case import generate_synthetic_case


class TestMilestone2VisionAndReID(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        self.tmp_path = Path(self.tmp.name)
        self.repo = ForensicRepository(self.tmp_path / "m2_test.sqlite3")
        self.settings = ViyugamSettings()
        self.manifest = generate_synthetic_case(self.tmp_path / "synth_pack")

    def tearDown(self) -> None:
        self.tmp.cleanup()

    def test_bytetrack_two_stage_occlusion_recovery(self) -> None:
        tracker = ByteTrackEngine(high_thresh=0.55, low_thresh=0.15)
        blank = np.full((360, 640, 3), 128, dtype=np.uint8)

        # Frame 0: high-confidence person box
        tracker.step(
            SampledFrameResult(
                clip_id="C1",
                camera_id="CAM_01",
                frame_index=0,
                timestamp_sec=0.0,
                raw_frame_sha256="a" * 64,
                detections=[Detection((100, 100, 140, 200), 0.90, "person", 0)],
                frame_bgr=blank,
            )
        )
        # Frame 1: occluded low-confidence box (0.28 < 0.55) must stay linked to Track 1
        tracker.step(
            SampledFrameResult(
                clip_id="C1",
                camera_id="CAM_01",
                frame_index=1,
                timestamp_sec=1.0,
                raw_frame_sha256="b" * 64,
                detections=[Detection((112, 102, 152, 202), 0.28, "person", 0)],
                frame_bgr=blank,
            )
        )
        # Frame 2: returns to high confidence
        tracker.step(
            SampledFrameResult(
                clip_id="C1",
                camera_id="CAM_01",
                frame_index=2,
                timestamp_sec=2.0,
                raw_frame_sha256="c" * 64,
                detections=[Detection((125, 104, 165, 204), 0.89, "person", 0)],
                frame_bgr=blank,
            )
        )
        tracks = tracker.finalize()
        self.assertEqual(len(tracks), 1)
        self.assertEqual(len(tracks[0].observations), 3)

    def test_offline_tamil_to_english_translation(self) -> None:
        translator = OfflineQueryTranslator()
        queries = json.loads(
            (Path(self.manifest["case_dir"]) / "queries.json").read_text(encoding="utf-8")
        )
        res = translator.translate_to_english(query_tamil=queries["query_tamil"])
        self.assertIn("blue", res.translated_text.lower())
        self.assertIn("scarf", res.translated_text.lower())
        self.assertIn("white", res.translated_text.lower())

    def test_human_gate_threshold_enforcement(self) -> None:
        score_low, status_low = fuse_multimodal_scores(
            face_score=0.82, face_passed_gate=True, body_score=0.80, text_score=0.75
        )
        self.assertLess(score_low, 0.90)
        self.assertEqual(status_low, "HOLD_MANUAL_REVIEW")

        score_high, status_high = fuse_multimodal_scores(
            face_score=0.96, face_passed_gate=True, body_score=0.94, text_score=0.91
        )
        self.assertGreaterEqual(score_high, 0.90)
        self.assertEqual(status_high, "AUTO_HIGH")

    def test_end_to_end_stages_1_to_4_on_synthetic_pack(self) -> None:
        queries = json.loads(
            (Path(self.manifest["case_dir"]) / "queries.json").read_text(encoding="utf-8")
        )
        case = self.repo.create_case(
            fir_number=queries["fir_number"],
            police_station=queries["police_station"],
            title=queries["title"],
            created_by="TN-IO-1042",
            query_tamil=queries["query_tamil"],
            query_english=queries["query_english"],
            suspect_photo_path=self.manifest["suspect_reference_path"],
            suspect_photo_sha256=self.manifest["suspect_reference_sha256"],
            is_synthetic_demo=True,
        )

        ingest_res = ingest_case_clips(
            repo=self.repo,
            case_id=case["case_id"],
            fir_number=case["fir_number"],
            clip_specs=self.manifest["clips"],
        )

        detector = build_detector(self.settings, prefer_synthetic=True)
        all_tracklets = []
        for clip in ingest_res["clips"]:
            sampled = run_stage2_detection(
                clip_record=clip,
                detector=detector,
                settings=self.settings,
                sample_fps=2.0,
            )
            self.assertGreater(len(sampled), 0)
            trks = run_stage3_tracking(
                repo=self.repo,
                case_id=case["case_id"],
                clip_record=clip,
                sampled_frames=sampled,
                crops_output_dir=self.tmp_path / "crops",
                settings=self.settings,
            )
            all_tracklets.extend(trks)

        person_trks = [t for t in all_tracklets if t["entity_class"] == "person"]
        vehicle_trks = [t for t in all_tracklets if t["entity_class"] == "vehicle"]
        self.assertGreaterEqual(len(person_trks), 2)
        self.assertGreaterEqual(len(vehicle_trks), 3)

        # Verify sharpest crop selector respected 1..5 cap
        for trk in person_trks:
            crops = json.loads(trk["best_crop_paths_json"])
            self.assertGreaterEqual(len(crops), 1)
            self.assertLessEqual(len(crops), 5)

        reid_res = run_stage4_reid(
            repo=self.repo,
            case_id=case["case_id"],
            suspect_photo_path=self.manifest["suspect_reference_path"],
            query_tamil=queries["query_tamil"],
            query_english=queries["query_english"],
            tracklets=all_tracklets,
            output_dir=self.tmp_path / "reid_frames",
            settings=self.settings,
        )
        self.assertGreaterEqual(len(reid_res["candidate_leads"]), 2)
        for lead in reid_res["candidate_leads"]:
            self.assertGreater(lead["body_score"], 0.4)
            self.assertIn(lead["gate_status"], ("AUTO_HIGH", "HOLD_MANUAL_REVIEW"))
            self.assertTrue(Path(lead["raw_frame_path"]).is_file())


if __name__ == "__main__":
    unittest.main()
