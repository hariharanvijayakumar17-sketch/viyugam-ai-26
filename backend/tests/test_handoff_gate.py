"""
VIYUGAM AI — Person-to-Vehicle Handoff, <0.90 Human Gate, GIS & Dossier Unit Tests.

Verifies:
1. Sub-0.90 candidate leads are automatically placed into HOLD_MANUAL_REVIEW.
2. Person -> Vehicle occlusion handoff links getaway plate TN 45 BX 7821 to the
   5.9 km Samayapuram FASTag toll plaza leg with realistic corridor speed.
3. Impossible-speed anomaly flagging catches unrealistic travel speeds.
4. End-to-end 8-stage orchestrator produces valid GeoJSON, calibrated IST timeline,
   JSON & PDF Forensic Case Dossiers, and verified hash-chained audit logs.
"""

from __future__ import annotations

import json
import os
import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path

from backend.config import ViyugamSettings
from backend.db.repository import ForensicRepository
from backend.pipeline.stage5_handoff import (
    join_fastag_corridor,
    normalize_indian_plate,
    validate_indian_plate,
)
from backend.services.orchestrator import ForensicPipelineOrchestrator
from scripts.generate_synthetic_case import GETAWAY_PLATE, generate_synthetic_case


class TestHandoffAndHumanGate(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        self.tmp_path = Path(self.tmp.name)
        os.environ["VIYUGAM_DATA_DIR"] = str(self.tmp_path / "data")
        os.environ["VIYUGAM_DB_PATH"] = str(self.tmp_path / "data" / "handoff_test.sqlite3")
        self.settings = ViyugamSettings()
        self.settings.ensure_local_dirs()
        self.repo = ForensicRepository(self.settings.db_path)
        self.manifest = generate_synthetic_case(self.tmp_path / "synth_pack")

    def tearDown(self) -> None:
        os.environ.pop("VIYUGAM_DATA_DIR", None)
        os.environ.pop("VIYUGAM_DB_PATH", None)
        self.tmp.cleanup()

    def test_indian_plate_regex_and_impossible_speed_flag(self) -> None:
        self.assertEqual(normalize_indian_plate("tn45bx7821"), "TN 45 BX 7821")
        self.assertTrue(validate_indian_plate("TN 45 BX 7821"))
        self.assertFalse(validate_indian_plate("99 ZZ 0000"))

        # Departure 10 seconds before toll crossing 5.9 km away -> ~2124 km/h -> anomaly!
        ftg = join_fastag_corridor(
            validated_plate=GETAWAY_PLATE,
            departure_utc=datetime(2026, 11, 25, 4, 8, 33, tzinfo=timezone.utc),
            fastag_csv_path=self.manifest["fastag_csv"],
            max_speed_kmh=160.0,
        )
        self.assertTrue(ftg["matched"])
        self.assertTrue(ftg["speed_anomaly_flag"])
        self.assertGreater(ftg["implied_speed_kmh"], 160.0)

    def test_full_8_stage_orchestrator_handoff_gate_gis_and_dossier(self) -> None:
        queries = json.loads(
            (Path(self.manifest["case_dir"]) / "queries.json").read_text(encoding="utf-8")
        )
        case = self.repo.create_case(
            fir_number=queries["fir_number"],
            police_station=queries["police_station"],
            district=queries["district"],
            state=queries["state"],
            title=queries["title"],
            query_tamil=queries["query_tamil"],
            query_english=queries["query_english"],
            suspect_photo_path=self.manifest["suspect_reference_path"],
            suspect_photo_sha256=self.manifest["suspect_reference_sha256"],
            is_synthetic_demo=True,
            created_by="TN-IO-1042",
        )

        orchestrator = ForensicPipelineOrchestrator(self.repo, self.settings)
        job = orchestrator.run_full_pipeline(
            case_id=case["case_id"],
            clip_specs=self.manifest["clips"],
            anpr_csv_path=self.manifest["anpr_csv"],
            fastag_csv_path=self.manifest["fastag_csv"],
            actor_user_id="USR-IO",
            actor_badge_id="TN-IO-1042",
            actor_role="OFFICER",
            prefer_synthetic_detector=True,
        )

        self.assertEqual(job["overall_status"], "COMPLETED")
        self.assertEqual(len(job["stages"]), 8)
        for st in job["stages"]:
            self.assertEqual(st["status"], "COMPLETED")

        # Verify person -> vehicle -> TN 45 BX 7821 -> Samayapuram FASTag toll linking
        handoffs = self.repo.list_handoff_links(case["case_id"])
        self.assertGreaterEqual(len(handoffs), 1)
        plates = [h["plate_validated"] for h in handoffs]
        self.assertIn(GETAWAY_PLATE, plates)
        linked = [h for h in handoffs if h["plate_validated"] == GETAWAY_PLATE][0]
        self.assertEqual(linked["fastag_plaza_id"], "TOLL_PLAZA_SAMAYAPURAM_NORTH")
        self.assertAlmostEqual(linked["corridor_distance_km"], 5.9, places=1)
        self.assertFalse(bool(linked["speed_anomaly_flag"]))

        # Verify mandatory < 0.90 hold gate on synthetic sub-threshold lead
        low_lead = self.repo.insert_candidate_lead(
            {
                "case_id": case["case_id"],
                "tracklet_id": linked["person_tracklet_id"],
                "clip_id": linked["clip_id"],
                "face_score": 0.78,
                "body_score": 0.81,
                "text_score": 0.76,
                "fused_confidence": 0.79,
            }
        )
        self.assertEqual(low_lead["gate_status"], "HOLD_MANUAL_REVIEW")
        self.assertEqual(low_lead["officer_verdict"], "PENDING")

        # Officer adjudicates held lead
        adjudicated = self.repo.adjudicate_lead(
            lead_id=low_lead["lead_id"],
            verdict="ACCEPTED",
            actor_badge_id="TN-IO-1042",
            reason_note="Verified jacket & ochre scarf against raw uncropped frame",
        )
        self.assertEqual(adjudicated["officer_verdict"], "ACCEPTED")

        # Verify Stage 8 JSON + PDF dossiers were generated and non-empty
        pdf_path = Path(job["result_summary"]["dossier_pdf_path"])
        json_path = Path(job["result_summary"]["dossier_json_path"])
        self.assertTrue(pdf_path.is_file())
        self.assertGreater(pdf_path.stat().st_size, 1500)
        self.assertTrue(json_path.is_file())

        dossier_data = json.loads(json_path.read_text(encoding="utf-8"))
        self.assertEqual(
            dossier_data["statutory_metadata_draft"]["status"],
            "OFFICER_REVIEWED_DRAFT_REQUIRES_SIGNATURE",
        )
        self.assertTrue(dossier_data["audit_chain_verification"]["valid"])
        self.assertEqual(dossier_data["gis_reconstruction"]["geojson"]["type"], "FeatureCollection")
        self.assertGreaterEqual(len(dossier_data["gis_reconstruction"]["timeline_ist"]), 4)


if __name__ == "__main__":
    unittest.main()
