"""
VIYUGAM AI (வியூகம் AI) — Air-Gapped FastAPI Backend Entry Point.

Provides:
- Offline FIR-locked RBAC authentication & authorization middleware
- Case creation, local folder ingest, and 1-click [SYNTHETIC DEMO] loader
- 8-stage pipeline execution & SSE live progress feed
- Candidate lead inspection (raw/annotated frame serving) + Officer Gate adjudication
- Drift Calibration Annexure, Offline GIS GeoJSON, Audit Chain verification,
  and JSON/PDF Forensic Dossier export
- Static offline map tile mount (`/tiles`) with zero external CDN/tile calls
"""

from __future__ import annotations

import json
import logging
import os
import secrets
from pathlib import Path
from typing import Any

logger = logging.getLogger(__name__)

from fastapi import Depends, FastAPI, HTTPException, Query, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from backend.config import HUMAN_GATE_THRESHOLD, ViyugamSettings, get_settings
from backend.db.repository import ForensicRepository
from backend.pipeline.stage7_gis import build_gis_timeline_and_geojson
from backend.pipeline.stage8_dossier import export_forensic_dossier
from backend.services.auth_rbac import (
    AuthRBACService,
    AuthenticatedOfficer,
    build_auth_dependency,
)
from backend.services.orchestrator import ForensicPipelineOrchestrator
from scripts.generate_synthetic_case import generate_synthetic_case


class LoginRequest(BaseModel):
    badge_id: str = Field(..., min_length=2)
    password: str = Field(..., min_length=4)
    fir_number: str | None = None


class CreateCaseRequest(BaseModel):
    fir_number: str = Field(..., min_length=3)
    police_station: str = Field(..., min_length=2)
    district: str = ""
    state: str = "Tamil Nadu"
    title: str = Field(..., min_length=3)
    query_tamil: str = ""
    query_english: str = ""
    suspect_photo_path: str = ""
    is_synthetic_demo: bool = False


class RunPipelineRequest(BaseModel):
    clip_specs: list[dict[str, Any]] = Field(default_factory=list)
    anpr_csv_path: str | None = None
    fastag_csv_path: str | None = None


class AdjudicateLeadRequest(BaseModel):
    verdict: str = Field(..., pattern="^(ACCEPTED|FLAGGED|REJECTED)$")
    reason_note: str = ""


def _seed_default_demo_officers(auth: AuthRBACService, repo: ForensicRepository) -> None:
    """Seed offline demo accounts if the workstation database is brand new.

    Passwords are NEVER hardcoded. They resolve in this order:
    1. ``VIYUGAM_SEED_<ROLE>_PASSWORD`` environment variables (or `.env` file).
    2. A one-time random passphrase generated for this database only.

    Set ``VIYUGAM_ENABLE_DEMO_SEED=0`` in production to disable demo
    seeding entirely and provision officers via the supervisor API.
    """
    if os.environ.get("VIYUGAM_ENABLE_DEMO_SEED", "1") == "0":
        logger.info("Demo officer seeding disabled (VIYUGAM_ENABLE_DEMO_SEED=0).")
        return

    def _resolve_seed_password(env_var: str, badge: str) -> str:
        configured = os.environ.get(env_var, "").strip()
        if configured:
            if len(configured) < 12:
                logger.warning(
                    "Seed password for %s is shorter than 12 characters.", badge
                )
            return configured
        generated = secrets.token_urlsafe(16)
        logger.warning(
            "%s is not set — generated a one-time random passphrase for %s. "
            "Set %s in the environment or `.env` before first boot to use a "
            "known local passphrase.",
            env_var,
            badge,
            env_var,
        )
        return generated

    defaults = [
        (
            "TN-IO-1042",
            "Inspector K. Karthik (Demo)",
            "OFFICER",
            _resolve_seed_password("VIYUGAM_SEED_OFFICER_PASSWORD", "TN-IO-1042"),
            ["FIR-2026-SYNTH-001"],
        ),
        (
            "TN-SP-0001",
            "DSP R. Meenakshi (Supervisor)",
            "SUPERVISOR",
            _resolve_seed_password(
                "VIYUGAM_SEED_SUPERVISOR_PASSWORD", "TN-SP-0001"
            ),
            ["*"],
        ),
        (
            "TN-AUD-009",
            "Forensic Auditor M. Priya",
            "AUDITOR",
            _resolve_seed_password("VIYUGAM_SEED_AUDITOR_PASSWORD", "TN-AUD-009"),
            ["FIR-2026-SYNTH-001"],
        ),
    ]
    for badge, name, role, pwd, firs in defaults:
        if repo.get_user_by_badge(badge) is None:
            auth.register_officer(
                badge_id=badge,
                full_name=name,
                role=role,
                password=pwd,
                assigned_fir_numbers=firs,
            )


def create_app(settings: ViyugamSettings | None = None) -> FastAPI:
    cfg = settings or get_settings()
    cfg.ensure_local_dirs()
    repo = ForensicRepository(cfg.db_path)
    auth_service = AuthRBACService(repo, cfg)
    orchestrator = ForensicPipelineOrchestrator(repo, cfg)
    _seed_default_demo_officers(auth_service, repo)

    get_current_officer = build_auth_dependency(auth_service)

    app = FastAPI(
        title="VIYUGAM AI (வியூகம் AI) — Air-Gapped Forensic Workstation API",
        version="1.0.0",
        docs_url="/api/docs",
        redoc_url=None,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=["http://localhost:5173", "http://127.0.0.1:5173", "http://localhost:8080"],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    # Mount strictly local offline map tiles (zero external tile fetches)
    cfg.tiles_dir.mkdir(parents=True, exist_ok=True)
    app.mount("/tiles", StaticFiles(directory=str(cfg.tiles_dir)), name="offline_tiles")

    def _get_authorized_case(
        case_id: str, officer: AuthenticatedOfficer, permission: str
    ) -> dict[str, Any]:
        case = repo.get_case(case_id)
        if not case:
            raise HTTPException(status_code=404, detail="Case not found")
        try:
            auth_service.assert_case_access(officer, case["fir_number"], permission)
        except PermissionError as exc:
            raise HTTPException(status_code=403, detail=str(exc)) from exc
        return case

    # ------------------------------------------------------------------
    # System Health & Air-Gap Status
    # ------------------------------------------------------------------
    @app.get("/api/health")
    def health() -> dict[str, Any]:
        return {
            "status": "OK",
            "product": "VIYUGAM AI",
            "air_gapped_mode": cfg.air_gapped_mode,
            "cloud_egress_blocked": not cfg.allow_cloud_egress,
            "human_gate_threshold": HUMAN_GATE_THRESHOLD,
            "hardware_tier": cfg.hardware.tier,
            "keyframe_sample_fps": cfg.hardware.keyframe_sample_fps,
        }

    # ------------------------------------------------------------------
    # Offline FIR-Locked Authentication
    # ------------------------------------------------------------------
    @app.post("/api/auth/login")
    def login(body: LoginRequest) -> dict[str, Any]:
        try:
            return auth_service.authenticate(
                badge_id=body.badge_id,
                password=body.password,
                fir_number=body.fir_number,
            )
        except PermissionError as exc:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED, detail=str(exc)
            ) from exc

    @app.get("/api/auth/me")
    def me(officer: AuthenticatedOfficer = Depends(get_current_officer)) -> dict[str, Any]:
        return {
            "user_id": officer.user_id,
            "badge_id": officer.badge_id,
            "full_name": officer.full_name,
            "role": officer.role,
            "assigned_fir_numbers": list(officer.assigned_fir_numbers),
        }

    # ------------------------------------------------------------------
    # Case Management & Synthetic Demo Loader
    # ------------------------------------------------------------------
    @app.get("/api/cases")
    def list_cases(officer: AuthenticatedOfficer = Depends(get_current_officer)) -> dict[str, Any]:
        firs = (
            None
            if (officer.role == "SUPERVISOR" and "*" in officer.assigned_fir_numbers)
            else list(officer.assigned_fir_numbers)
        )
        return {"cases": repo.list_cases(firs)}

    @app.post("/api/cases", status_code=201)
    def create_case(
        body: CreateCaseRequest,
        officer: AuthenticatedOfficer = Depends(get_current_officer),
    ) -> dict[str, Any]:
        try:
            auth_service.assert_case_access(officer, body.fir_number, "case:ingest")
        except PermissionError as exc:
            raise HTTPException(status_code=403, detail=str(exc)) from exc

        existing = repo.get_case_by_fir(body.fir_number)
        if existing:
            raise HTTPException(status_code=409, detail="FIR number already exists")

        created = repo.create_case(
            fir_number=body.fir_number,
            police_station=body.police_station,
            district=body.district,
            state=body.state,
            title=body.title,
            query_tamil=body.query_tamil,
            query_english=body.query_english,
            suspect_photo_path=body.suspect_photo_path,
            is_synthetic_demo=body.is_synthetic_demo,
            created_by=officer.badge_id,
        )
        repo.append_audit_event(
            case_id=created["case_id"],
            fir_number=created["fir_number"],
            actor_user_id=officer.user_id,
            actor_badge_id=officer.badge_id,
            actor_role=officer.role,
            action_type="CASE_CREATED",
            target_entity_type="case",
            target_entity_id=created["case_id"],
            payload={"title": created["title"], "is_synthetic_demo": bool(created["is_synthetic_demo"])},
        )
        return created

    @app.post("/api/cases/synthetic-demo")
    def load_and_run_synthetic_demo(
        officer: AuthenticatedOfficer = Depends(get_current_officer),
    ) -> dict[str, Any]:
        """Generate (if needed), load, and run the 8-stage pipeline on the [SYNTHETIC DEMO] pack."""
        try:
            auth_service.assert_case_access(officer, "FIR-2026-SYNTH-001", "pipeline:run")
        except PermissionError as exc:
            raise HTTPException(status_code=403, detail=str(exc)) from exc

        demo_dir = cfg.synthetic_demo_dir
        gt_file = demo_dir / "synthetic_ground_truth.json"
        if not gt_file.is_file():
            manifest = generate_synthetic_case(demo_dir)
        else:
            manifest = json.loads(gt_file.read_text(encoding="utf-8"))

        queries = json.loads((demo_dir / "queries.json").read_text(encoding="utf-8"))
        case = repo.get_case_by_fir(queries["fir_number"])
        if not case:
            case = repo.create_case(
                fir_number=queries["fir_number"],
                police_station=queries["police_station"],
                district=queries["district"],
                state=queries["state"],
                title=queries["title"],
                query_tamil=queries["query_tamil"],
                query_english=queries["query_english"],
                suspect_photo_path=manifest["suspect_reference_path"],
                suspect_photo_sha256=manifest["suspect_reference_sha256"],
                is_synthetic_demo=True,
                created_by=officer.badge_id,
            )

        if not repo.list_candidate_leads(case["case_id"]):
            pipeline_state = orchestrator.run_full_pipeline(
                case_id=case["case_id"],
                clip_specs=manifest["clips"],
                anpr_csv_path=manifest["anpr_csv"],
                fastag_csv_path=manifest["fastag_csv"],
                actor_user_id=officer.user_id,
                actor_badge_id=officer.badge_id,
                actor_role=officer.role,
                prefer_synthetic_detector=True,
            )
        else:
            pipeline_state = orchestrator.get_job_state(case["case_id"])

        return {"case": repo.get_case(case["case_id"]), "pipeline": pipeline_state}

    @app.get("/api/cases/{case_id}")
    def get_case_detail(
        case_id: str, officer: AuthenticatedOfficer = Depends(get_current_officer)
    ) -> dict[str, Any]:
        case = _get_authorized_case(case_id, officer, "case:read")
        return {
            "case": case,
            "merkle_batch": repo.get_latest_merkle_batch(case_id),
            "media_clips": repo.list_media_clips(case_id),
            "pipeline": orchestrator.get_job_state(case_id),
            "audit_chain_verification": repo.verify_audit_chain(case_id),
        }

    # ------------------------------------------------------------------
    # Pipeline Execution & SSE Status
    # ------------------------------------------------------------------
    @app.post("/api/cases/{case_id}/run")
    def run_case_pipeline(
        case_id: str,
        body: RunPipelineRequest,
        officer: AuthenticatedOfficer = Depends(get_current_officer),
    ) -> dict[str, Any]:
        _get_authorized_case(case_id, officer, "pipeline:run")
        return orchestrator.run_full_pipeline(
            case_id=case_id,
            clip_specs=body.clip_specs,
            anpr_csv_path=body.anpr_csv_path,
            fastag_csv_path=body.fastag_csv_path,
            actor_user_id=officer.user_id,
            actor_badge_id=officer.badge_id,
            actor_role=officer.role,
        )

    @app.get("/api/cases/{case_id}/events")
    def stream_pipeline_events(
        case_id: str, officer: AuthenticatedOfficer = Depends(get_current_officer)
    ) -> StreamingResponse:
        _get_authorized_case(case_id, officer, "case:read")
        return StreamingResponse(
            orchestrator.stream_sse_events(case_id),
            media_type="text/event-stream",
        )

    # ------------------------------------------------------------------
    # Evidence Leads, Raw Frame Inspector & Officer Gate Adjudication
    # ------------------------------------------------------------------
    @app.get("/api/cases/{case_id}/leads")
    def list_leads(
        case_id: str, officer: AuthenticatedOfficer = Depends(get_current_officer)
    ) -> dict[str, Any]:
        _get_authorized_case(case_id, officer, "case:read")
        clips_map = {c["clip_id"]: c for c in repo.list_media_clips(case_id)}
        handoffs = repo.list_handoff_links(case_id)
        handoffs_by_person = {h["person_tracklet_id"]: h for h in handoffs}
        leads = repo.list_candidate_leads(case_id)
        enriched = []
        for ld in leads:
            clip = clips_map.get(ld["clip_id"], {})
            hlink = handoffs_by_person.get(ld["tracklet_id"])
            enriched.append(
                {
                    **ld,
                    "camera_id": clip.get("camera_id", ""),
                    "camera_name": clip.get("camera_name", ""),
                    "clip_sha256": clip.get("sha256_hex", ""),
                    "calibrated_ist_ts": clip.get("calibrated_start_ist", ld.get("calibrated_ist_ts", "")),
                    "offset_applied_sec": clip.get("applied_offset_sec", ld.get("offset_applied_sec", 0.0)),
                    "handoff": hlink,
                }
            )
        return {"leads": enriched, "handoffs": handoffs}

    @app.post("/api/cases/{case_id}/leads/{lead_id}/adjudicate")
    def adjudicate_lead(
        case_id: str,
        lead_id: str,
        body: AdjudicateLeadRequest,
        officer: AuthenticatedOfficer = Depends(get_current_officer),
    ) -> dict[str, Any]:
        case = _get_authorized_case(case_id, officer, "lead:adjudicate")
        try:
            updated = repo.adjudicate_lead(
                lead_id=lead_id,
                verdict=body.verdict,
                actor_badge_id=officer.badge_id,
                reason_note=body.reason_note,
            )
        except KeyError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc

        audit_entry = repo.append_audit_event(
            case_id=case_id,
            fir_number=case["fir_number"],
            actor_user_id=officer.user_id,
            actor_badge_id=officer.badge_id,
            actor_role=officer.role,
            action_type=f"LEAD_{body.verdict}",
            target_entity_type="candidate_lead",
            target_entity_id=lead_id,
            payload={
                "verdict": body.verdict,
                "reason_note": body.reason_note,
                "fused_confidence": updated["fused_confidence"],
                "gate_status": updated["gate_status"],
            },
        )
        return {"lead": updated, "audit_entry": audit_entry}

    @app.get("/api/cases/{case_id}/media/frame")
    def serve_evidence_image(
        case_id: str,
        path: str = Query(...),
        officer: AuthenticatedOfficer = Depends(get_current_officer),
    ) -> FileResponse:
        _get_authorized_case(case_id, officer, "case:read")
        target = Path(path).resolve()
        # Strict containment within local data directory
        if not str(target).startswith(str(cfg.data_dir.resolve())) or not target.is_file():
            raise HTTPException(status_code=404, detail="Evidence image not found")
        return FileResponse(str(target), media_type="image/png")

    # ------------------------------------------------------------------
    # Drift Annexure, Offline GIS, Audit Log & Dossier Export
    # ------------------------------------------------------------------
    @app.get("/api/cases/{case_id}/drift")
    def get_drift_annexure(
        case_id: str, officer: AuthenticatedOfficer = Depends(get_current_officer)
    ) -> dict[str, Any]:
        _get_authorized_case(case_id, officer, "case:read")
        offsets = repo.list_clock_offsets(case_id)
        return {
            "clock_offsets": [
                {**o, "matched_vehicles": json.loads(o["matched_vehicles_json"])}
                for o in offsets
            ]
        }

    @app.get("/api/cases/{case_id}/gis")
    def get_gis_trail(
        case_id: str, officer: AuthenticatedOfficer = Depends(get_current_officer)
    ) -> dict[str, Any]:
        _get_authorized_case(case_id, officer, "case:read")
        return build_gis_timeline_and_geojson(
            clips=repo.list_media_clips(case_id),
            handoffs=repo.list_handoff_links(case_id),
            clock_offsets=repo.list_clock_offsets(case_id),
            settings=cfg,
        )

    @app.get("/api/cases/{case_id}/audit")
    def get_audit_log(
        case_id: str, officer: AuthenticatedOfficer = Depends(get_current_officer)
    ) -> dict[str, Any]:
        _get_authorized_case(case_id, officer, "audit:read")
        return {
            "verification": repo.verify_audit_chain(case_id),
            "events": repo.list_audit_events(case_id),
        }

    @app.post("/api/cases/{case_id}/dossier/export")
    def trigger_dossier_export(
        case_id: str, officer: AuthenticatedOfficer = Depends(get_current_officer)
    ) -> dict[str, Any]:
        _get_authorized_case(case_id, officer, "dossier:export")
        out = export_forensic_dossier(
            repo=repo,
            case_id=case_id,
            export_dir=cfg.exports_dir / case_id,
            actor_user_id=officer.user_id,
            actor_badge_id=officer.badge_id,
            actor_role=officer.role,
        )
        return {
            "pdf_url": f"/api/cases/{case_id}/dossier/download?fmt=pdf",
            "json_url": f"/api/cases/{case_id}/dossier/download?fmt=json",
            "audit_chain_valid": out["dossier"]["audit_chain_verification"]["valid"],
        }

    @app.get("/api/cases/{case_id}/dossier/download")
    def download_dossier(
        case_id: str,
        fmt: str = Query("pdf", pattern="^(pdf|json)$"),
        officer: AuthenticatedOfficer = Depends(get_current_officer),
    ) -> FileResponse:
        case = _get_authorized_case(case_id, officer, "case:read")
        ext = "pdf" if fmt == "pdf" else "json"
        target = cfg.exports_dir / case_id / f"{case['fir_number']}_forensic_dossier.{ext}"
        if not target.is_file():
            export_forensic_dossier(
                repo=repo,
                case_id=case_id,
                export_dir=cfg.exports_dir / case_id,
                actor_user_id=officer.user_id,
                actor_badge_id=officer.badge_id,
                actor_role=officer.role,
            )
        media_type = "application/pdf" if fmt == "pdf" else "application/json"
        return FileResponse(str(target), media_type=media_type, filename=target.name)

    return app


app = create_app()
