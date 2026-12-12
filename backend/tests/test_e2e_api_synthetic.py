"""
VIYUGAM AI — End-to-End Air-Gap API & Full 8-Stage Synthetic Integration Test.

Exercises the complete FastAPI application (`backend.main.create_app`) against
the 100% synthetic pack via ASGI without external network calls:
- Health & air-gap status check
- FIR-locked RBAC login (Officer vs Auditor role enforcement)
- 1-click [SYNTHETIC DEMO] 8-stage pipeline execution
- Candidate lead retrieval + Officer Adjudication Gate + append-only audit chain check
- Drift Calibration Annexure (+862.0 s within <2.0 s) & Offline GIS GeoJSON
- Self-contained Forensic Dossier JSON & PDF export & download
"""

from __future__ import annotations

import asyncio
import json
import os
import tempfile
import unittest
from pathlib import Path

from fastapi.routing import APIRoute

from backend.config import ViyugamSettings
from backend.main import create_app


async def _asgi_request(
    app,
    method: str,
    path: str,
    *,
    headers: dict[str, str] | None = None,
    json_body: dict | None = None,
    query_string: str = "",
) -> tuple[int, bytes, dict[str, str]]:
    """Minimal zero-dependency ASGI caller so tests run offline even without httpx."""
    raw_body = json.dumps(json_body).encode("utf-8") if json_body is not None else b""
    req_headers = [(b"host", b"127.0.0.1:8000")]
    if json_body is not None:
        req_headers.append((b"content-type", b"application/json"))
    for k, v in (headers or {}).items():
        req_headers.append((k.lower().encode("ascii"), v.encode("ascii")))

    scope = {
        "type": "http",
        # spec_version 2.4+ takes Starlette's direct file-send path, matching
        # real servers (uvicorn) instead of the legacy disconnect-race path.
        "asgi": {"version": "3.0", "spec_version": "2.4"},
        "http_version": "1.1",
        "method": method.upper(),
        "scheme": "http",
        "path": path,
        "raw_path": path.encode("ascii"),
        "query_string": query_string.encode("ascii"),
        "headers": req_headers,
        "client": ("127.0.0.1", 50000),
        "server": ("127.0.0.1", 8000),
    }

    sent = False

    async def receive():
        nonlocal sent
        if not sent:
            sent = True
            return {"type": "http.request", "body": raw_body, "more_body": False}
        return {"type": "http.disconnect"}

    status_code = 500
    resp_headers: dict[str, str] = {}
    chunks: list[bytes] = []

    async def send(message):
        nonlocal status_code
        if message["type"] == "http.response.start":
            status_code = int(message["status"])
            for hk, hv in message.get("headers", []):
                resp_headers[hk.decode("latin1").lower()] = hv.decode("latin1")
        elif message["type"] == "http.response.body":
            chunks.append(message.get("body", b""))

    await app(scope, receive, send)
    return status_code, b"".join(chunks), resp_headers


class TestEndToEndAirGapAPI(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        self.tmp_path = Path(self.tmp.name)
        os.environ["VIYUGAM_DATA_DIR"] = str(self.tmp_path / "data")
        os.environ["VIYUGAM_DB_PATH"] = str(self.tmp_path / "data" / "e2e_forensic.sqlite3")
        # Test-only credentials via env (never hardcoded): seeding reads these.
        self.officer_password = "test-officer-passphrase-001"
        self.auditor_password = "test-auditor-passphrase-002"
        os.environ["VIYUGAM_JWT_SECRET"] = "test-jwt-signing-secret-32-chars-min"
        os.environ["VIYUGAM_SEED_OFFICER_PASSWORD"] = self.officer_password
        os.environ["VIYUGAM_SEED_SUPERVISOR_PASSWORD"] = "test-supervisor-passphrase-003"
        os.environ["VIYUGAM_SEED_AUDITOR_PASSWORD"] = self.auditor_password
        self.settings = ViyugamSettings()
        self.app = create_app(self.settings)

    def tearDown(self) -> None:
        os.environ.pop("VIYUGAM_DATA_DIR", None)
        os.environ.pop("VIYUGAM_DB_PATH", None)
        os.environ.pop("VIYUGAM_JWT_SECRET", None)
        os.environ.pop("VIYUGAM_SEED_OFFICER_PASSWORD", None)
        os.environ.pop("VIYUGAM_SEED_SUPERVISOR_PASSWORD", None)
        os.environ.pop("VIYUGAM_SEED_AUDITOR_PASSWORD", None)
        self.tmp.cleanup()

    def _call(self, method: str, path: str, **kwargs):
        return asyncio.run(_asgi_request(self.app, method, path, **kwargs))

    def test_full_air_gapped_investigation_lifecycle(self) -> None:
        # 1. Health check confirms air-gap flags
        code, body, _ = self._call("GET", "/api/health")
        self.assertEqual(code, 200)
        health = json.loads(body)
        self.assertTrue(health["air_gapped_mode"])
        self.assertTrue(health["cloud_egress_blocked"])
        self.assertEqual(health["human_gate_threshold"], 0.90)

        # 2. Officer logs in locked to FIR-2026-SYNTH-001
        code, body, _ = self._call(
            "POST",
            "/api/auth/login",
            json_body={
                "badge_id": "TN-IO-1042",
                "password": self.officer_password,
                "fir_number": "FIR-2026-SYNTH-001",
            },
        )
        self.assertEqual(code, 200)
        officer_token = json.loads(body)["access_token"]
        auth_hdr = {"Authorization": f"Bearer {officer_token}"}

        # 3. Officer triggers 1-click [SYNTHETIC DEMO] 8-stage pipeline
        code, body, _ = self._call("POST", "/api/cases/synthetic-demo", headers=auth_hdr)
        self.assertEqual(code, 200)
        demo_out = json.loads(body)
        case_id = demo_out["case"]["case_id"]
        self.assertEqual(demo_out["pipeline"]["overall_status"], "COMPLETED")
        self.assertTrue(bool(demo_out["case"]["is_synthetic_demo"]))

        # 4. Retrieve candidate leads & adjudicate first lead
        code, body, _ = self._call("GET", f"/api/cases/{case_id}/leads", headers=auth_hdr)
        self.assertEqual(code, 200)
        leads = json.loads(body)["leads"]
        self.assertGreaterEqual(len(leads), 2)
        first_lead_id = leads[0]["lead_id"]

        code, body, _ = self._call(
            "POST",
            f"/api/cases/{case_id}/leads/{first_lead_id}/adjudicate",
            headers=auth_hdr,
            json_body={
                "verdict": "ACCEPTED",
                "reason_note": "Verified against raw uncropped frame and SHA-256 digest",
            },
        )
        self.assertEqual(code, 200)
        adj = json.loads(body)
        self.assertEqual(adj["lead"]["officer_verdict"], "ACCEPTED")
        self.assertEqual(adj["audit_entry"]["action_type"], "LEAD_ACCEPTED")

        # 5. Auditor can read audit log, but is forbidden (403) from adjudicating
        code, body, _ = self._call(
            "POST",
            "/api/auth/login",
            json_body={
                "badge_id": "TN-AUD-009",
                "password": self.auditor_password,
                "fir_number": "FIR-2026-SYNTH-001",
            },
        )
        self.assertEqual(code, 200)
        auditor_hdr = {"Authorization": f"Bearer {json.loads(body)['access_token']}"}

        code, _, _ = self._call(
            "POST",
            f"/api/cases/{case_id}/leads/{first_lead_id}/adjudicate",
            headers=auditor_hdr,
            json_body={"verdict": "REJECTED", "reason_note": "Unauthorized attempt"},
        )
        self.assertEqual(code, 403)

        # 6. Verify Drift Annexure recovered +862.0 s within < 2.0 s
        code, body, _ = self._call("GET", f"/api/cases/{case_id}/drift", headers=auditor_hdr)
        self.assertEqual(code, 200)
        offsets = {o["camera_id"]: o["estimated_offset_sec"] for o in json.loads(body)["clock_offsets"]}
        self.assertLess(abs(offsets["CAM_03_SERVICE_RD"] - 862.0), 2.0)

        # 7. Verify Offline GIS & Append-Only Audit Chain
        code, body, _ = self._call("GET", f"/api/cases/{case_id}/gis", headers=auditor_hdr)
        self.assertEqual(code, 200)
        self.assertEqual(json.loads(body)["geojson"]["type"], "FeatureCollection")

        code, body, _ = self._call("GET", f"/api/cases/{case_id}/audit", headers=auditor_hdr)
        self.assertEqual(code, 200)
        audit_payload = json.loads(body)
        self.assertTrue(audit_payload["verification"]["valid"])
        self.assertGreaterEqual(audit_payload["verification"]["checked_count"], 3)

        # 8. Export & download Forensic Case Dossier PDF
        code, body, _ = self._call("POST", f"/api/cases/{case_id}/dossier/export", headers=auth_hdr)
        self.assertEqual(code, 200)
        code, pdf_bytes, hdrs = self._call(
            "GET",
            f"/api/cases/{case_id}/dossier/download",
            query_string="fmt=pdf",
            headers=auth_hdr,
        )
        self.assertEqual(code, 200)
        self.assertTrue(pdf_bytes.startswith(b"%PDF-"))
        self.assertIn("application/pdf", hdrs.get("content-type", ""))


class TestSessionHeaderFallback(unittest.TestCase):
    """The HS256 session token must work via `Authorization` AND the
    `x-viyugam-session` fallback header (for proxies that strip Authorization)."""

    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        self.tmp_path = Path(self.tmp.name)
        os.environ["VIYUGAM_DATA_DIR"] = str(self.tmp_path / "data")
        os.environ["VIYUGAM_DB_PATH"] = str(self.tmp_path / "data" / "hdr_forensic.sqlite3")
        os.environ["VIYUGAM_JWT_SECRET"] = "test-jwt-signing-secret-32-chars-min"
        os.environ["VIYUGAM_SEED_OFFICER_PASSWORD"] = "test-officer-passphrase-001"
        os.environ["VIYUGAM_SEED_SUPERVISOR_PASSWORD"] = "test-supervisor-passphrase-003"
        os.environ["VIYUGAM_SEED_AUDITOR_PASSWORD"] = "test-auditor-passphrase-002"
        self.app = create_app(ViyugamSettings())

    def tearDown(self) -> None:
        os.environ.pop("VIYUGAM_DATA_DIR", None)
        os.environ.pop("VIYUGAM_DB_PATH", None)
        os.environ.pop("VIYUGAM_JWT_SECRET", None)
        os.environ.pop("VIYUGAM_SEED_OFFICER_PASSWORD", None)
        os.environ.pop("VIYUGAM_SEED_SUPERVISOR_PASSWORD", None)
        os.environ.pop("VIYUGAM_SEED_AUDITOR_PASSWORD", None)
        self.tmp.cleanup()

    def _call(self, method: str, path: str, **kwargs):
        return asyncio.run(_asgi_request(self.app, method, path, **kwargs))

    def test_fallback_session_header_accepted(self) -> None:
        code, body, _ = self._call(
            "POST",
            "/api/auth/login",
            json_body={
                "badge_id": "TN-IO-1042",
                "password": "test-officer-passphrase-001",
                "fir_number": "FIR-2026-SYNTH-001",
            },
        )
        self.assertEqual(code, 200)
        token = json.loads(body)["access_token"]

        # Standard Authorization bearer header.
        code, body, _ = self._call(
            "GET", "/api/auth/me", headers={"Authorization": f"Bearer {token}"}
        )
        self.assertEqual(code, 200)
        self.assertEqual(json.loads(body)["badge_id"], "TN-IO-1042")

        # Fallback header with raw token (proxy-stripped Authorization case).
        code, body, _ = self._call(
            "GET", "/api/auth/me", headers={"X-Viyugam-Session": token}
        )
        self.assertEqual(code, 200)
        self.assertEqual(json.loads(body)["badge_id"], "TN-IO-1042")

        # No session header at all -> 401 with actionable detail.
        code, body, _ = self._call("GET", "/api/auth/me")
        self.assertEqual(code, 401)
        self.assertIn("x-viyugam-session", json.loads(body)["detail"])


if __name__ == "__main__":
    unittest.main()
