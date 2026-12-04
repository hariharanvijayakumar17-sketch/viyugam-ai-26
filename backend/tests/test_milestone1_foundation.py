"""
Milestone 1 Verification Suite — Schema, Hash-Chained Audit Log, FIR-Locked RBAC,
Hardware Config, and Synthetic Case Generator.
"""

from __future__ import annotations

import csv
import json
import sqlite3
import tempfile
import unittest
from pathlib import Path

import cv2

from backend.config import (
    HUMAN_GATE_THRESHOLD,
    INDIAN_PLATE_REGEX,
    ViyugamSettings,
)
from backend.db.repository import ForensicRepository
from backend.services.auth_rbac import AuthRBACService, decode_hs256_jwt, encode_hs256_jwt
from scripts.generate_synthetic_case import (
    GETAWAY_PLATE,
    INJECTED_DRIFT_SECONDS,
    generate_synthetic_case,
)


class TestMilestone1Foundation(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        self.tmp_path = Path(self.tmp.name)
        self.db_path = self.tmp_path / "test_forensic.sqlite3"
        self.repo = ForensicRepository(self.db_path)
        self.settings = ViyugamSettings()
        self.auth = AuthRBACService(self.repo, self.settings)

    def tearDown(self) -> None:
        self.tmp.cleanup()

    def test_schema_contains_all_ten_required_tables(self) -> None:
        expected = {
            "cases",
            "fir_users",
            "media_clips",
            "merkle_batches",
            "tracklets",
            "embeddings",
            "handoff_links",
            "clock_offsets",
            "candidate_leads",
            "officer_audit_log",
        }
        conn = sqlite3.connect(str(self.db_path))
        rows = conn.execute(
            "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'"
        ).fetchall()
        conn.close()
        actual = {r[0] for r in rows}
        self.assertTrue(expected.issubset(actual), f"Missing tables: {expected - actual}")

    def test_config_forensic_constants(self) -> None:
        self.assertEqual(HUMAN_GATE_THRESHOLD, 0.90)
        self.assertTrue(self.settings.air_gapped_mode)
        self.assertFalse(self.settings.allow_cloud_egress)
        self.assertIsNotNone(INDIAN_PLATE_REGEX.match(GETAWAY_PLATE))
        self.assertIsNone(INDIAN_PLATE_REGEX.match("INVALID-999"))

    def test_append_only_hash_chained_audit_log_and_triggers(self) -> None:
        case = self.repo.create_case(
            fir_number="FIR-2026-TEST-01",
            police_station="Trichy Cyber PS",
            title="Synthetic Audit Chain Test",
            created_by="TN-OFF-101",
            is_synthetic_demo=True,
        )
        e1 = self.repo.append_audit_event(
            case_id=case["case_id"],
            fir_number=case["fir_number"],
            actor_user_id="USR-1",
            actor_badge_id="TN-OFF-101",
            actor_role="OFFICER",
            action_type="CASE_CREATED",
            target_entity_type="case",
            target_entity_id=case["case_id"],
            payload={"note": "initial ingest"},
        )
        e2 = self.repo.append_audit_event(
            case_id=case["case_id"],
            fir_number=case["fir_number"],
            actor_user_id="USR-1",
            actor_badge_id="TN-OFF-101",
            actor_role="OFFICER",
            action_type="LEAD_ACCEPTED",
            target_entity_type="lead",
            target_entity_id="LEAD-001",
            payload={"verdict": "ACCEPTED"},
        )
        self.assertEqual(e2["prev_entry_hash"], e1["entry_hash"])
        verification = self.repo.verify_audit_chain(case["case_id"])
        self.assertTrue(verification["valid"])
        self.assertEqual(verification["checked_count"], 2)

        # Verify SQLite triggers block UPDATE and DELETE on officer_audit_log
        conn = sqlite3.connect(str(self.db_path))
        with self.assertRaises(sqlite3.IntegrityError):
            conn.execute(
                "UPDATE officer_audit_log SET action_type = 'TAMPERED' WHERE audit_id = ?",
                (e1["audit_id"],),
            )
        with self.assertRaises(sqlite3.IntegrityError):
            conn.execute(
                "DELETE FROM officer_audit_log WHERE audit_id = ?", (e1["audit_id"],)
            )
        conn.close()

    def test_fir_locked_rbac_and_offline_jwt(self) -> None:
        self.auth.register_officer(
            badge_id="TN-IO-1042",
            full_name="Inspector K. Karthik",
            role="OFFICER",
            password="SecureOfflinePass!2026",
            assigned_fir_numbers=["FIR-2026-SYNTH-001"],
        )
        self.auth.register_officer(
            badge_id="TN-AUD-009",
            full_name="Forensic Auditor M. Priya",
            role="AUDITOR",
            password="AuditReadOnly!2026",
            assigned_fir_numbers=["FIR-2026-SYNTH-001"],
        )

        # Authorized FIR login succeeds
        session = self.auth.authenticate(
            "TN-IO-1042", "SecureOfflinePass!2026", fir_number="FIR-2026-SYNTH-001"
        )
        officer = self.auth.verify_token(session["access_token"])
        self.assertEqual(officer.badge_id, "TN-IO-1042")
        self.auth.assert_case_access(officer, "FIR-2026-SYNTH-001", "lead:adjudicate")

        # Cross-FIR access must be blocked
        with self.assertRaises(PermissionError):
            self.auth.assert_case_access(officer, "FIR-2026-OTHER-999", "case:read")

        # Auditor cannot adjudicate leads
        aud_session = self.auth.authenticate("TN-AUD-009", "AuditReadOnly!2026")
        auditor = self.auth.verify_token(aud_session["access_token"])
        self.auth.assert_case_access(auditor, "FIR-2026-SYNTH-001", "audit:read")
        with self.assertRaises(PermissionError):
            self.auth.assert_case_access(auditor, "FIR-2026-SYNTH-001", "lead:adjudicate")

        # Expired token rejected
        expired = encode_hs256_jwt({"sub": "USR-1", "exp": 1}, self.settings.jwt_secret_key)
        with self.assertRaises(ValueError):
            decode_hs256_jwt(expired, self.settings.jwt_secret_key)

    def test_synthetic_case_generator_outputs(self) -> None:
        out_dir = self.tmp_path / "synthetic_case_001"
        manifest = generate_synthetic_case(out_dir)

        self.assertEqual(len(manifest["clips"]), 4)
        self.assertEqual(manifest["getaway_plate"], GETAWAY_PLATE)
        self.assertEqual(
            manifest["expected_drifts_sec"]["CAM_03_SERVICE_RD"], INJECTED_DRIFT_SECONDS
        )

        # Verify every MP4 clip opens cleanly in OpenCV with expected frames
        for clip in manifest["clips"]:
            clip_path = Path(clip["file_path"])
            self.assertTrue(clip_path.exists())
            self.assertEqual(len(clip["sha256_hex"]), 64)
            cap = cv2.VideoCapture(str(clip_path))
            self.assertTrue(cap.isOpened())
            ok, frame = cap.read()
            cap.release()
            self.assertTrue(ok)
            self.assertEqual(frame.shape, (360, 640, 3))

        # Verify suspect photo, bilingual queries, and FASTag CSV
        self.assertTrue((out_dir / "suspect_reference.png").exists())
        queries = json.loads((out_dir / "queries.json").read_text(encoding="utf-8"))
        self.assertIn("நீல நிற", queries["query_tamil"])
        self.assertTrue(queries["is_synthetic_demo"])

        with (out_dir / "fastag_toll_logs.csv").open(encoding="utf-8") as fh:
            rows = list(csv.DictReader(fh))
        plates = {r["plate_number"] for r in rows}
        self.assertIn(GETAWAY_PLATE, plates)
        self.assertGreaterEqual(len(rows), 7)


if __name__ == "__main__":
    unittest.main()
