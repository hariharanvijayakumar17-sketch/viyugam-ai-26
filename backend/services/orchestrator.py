"""
VIYUGAM AI — 8-Stage Forensic Pipeline Orchestrator & Live Progress Tracker.

Executes Stages 1–8 deterministically inside the air-gapped boundary, records
exact wall-clock timings per stage for the frontend PipelineStepper, and exposes
a non-blocking Server-Sent Events (SSE) progress feed.
"""

from __future__ import annotations

import json
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Iterator

from backend.config import ViyugamSettings, get_settings
from backend.db.repository import ForensicRepository
from backend.engines.detector_interface import build_detector
from backend.pipeline.stage1_ingest import ingest_case_clips
from backend.pipeline.stage2_detect import run_stage2_detection
from backend.pipeline.stage3_track import run_stage3_tracking
from backend.pipeline.stage4_reid import run_stage4_reid
from backend.pipeline.stage5_handoff import run_stage5_handoff
from backend.pipeline.stage6_drift_fix import run_stage6_drift_calibration
from backend.pipeline.stage7_gis import build_gis_timeline_and_geojson
from backend.pipeline.stage8_dossier import export_forensic_dossier

STAGE_NAMES: tuple[tuple[int, str], ...] = (
    (1, "Ingest & Merkle"),
    (2, "Detect"),
    (3, "ByteTrack"),
    (4, "Multimodal Re-ID"),
    (5, "Handoff & FASTag"),
    (6, "Drift-Fix Sidecar"),
    (7, "Offline GIS Plot"),
    (8, "Forensic Dossier"),
)


@dataclass
class StageStatus:
    stage_num: int
    label: str
    status: str = "PENDING"  # PENDING | RUNNING | COMPLETED | FAILED
    elapsed_ms: float = 0.0
    detail: str = ""


@dataclass
class PipelineJobState:
    case_id: str
    overall_status: str = "QUEUED"
    stages: list[StageStatus] = field(
        default_factory=lambda: [StageStatus(num, lbl) for num, lbl in STAGE_NAMES]
    )
    error: str = ""
    result_summary: dict[str, Any] = field(default_factory=dict)

    def to_dict(self) -> dict[str, Any]:
        return {
            "case_id": self.case_id,
            "overall_status": self.overall_status,
            "error": self.error,
            "stages": [
                {
                    "stage_num": s.stage_num,
                    "label": s.label,
                    "status": s.status,
                    "elapsed_ms": round(s.elapsed_ms, 2),
                    "detail": s.detail,
                }
                for s in self.stages
            ],
            "result_summary": self.result_summary,
        }


class ForensicPipelineOrchestrator:
    """Coordinates full 8-stage execution for a single FIR-locked case."""

    def __init__(
        self, repo: ForensicRepository, settings: ViyugamSettings | None = None
    ) -> None:
        self.repo = repo
        self.settings = settings or get_settings()
        self._jobs: dict[str, PipelineJobState] = {}

    def get_job_state(self, case_id: str) -> dict[str, Any]:
        state = self._jobs.get(case_id)
        if not state:
            return PipelineJobState(case_id=case_id, overall_status="IDLE").to_dict()
        return state.to_dict()

    def stream_sse_events(self, case_id: str) -> Iterator[str]:
        """Yield current job snapshot formatted as Server-Sent Events."""
        payload = json.dumps(self.get_job_state(case_id))
        yield f"event: pipeline_status\ndata: {payload}\n\n"

    def run_full_pipeline(
        self,
        *,
        case_id: str,
        clip_specs: list[dict[str, Any]],
        anpr_csv_path: Path | str | None = None,
        fastag_csv_path: Path | str | None = None,
        actor_user_id: str = "SYSTEM-PIPELINE",
        actor_badge_id: str = "SYS-ORCH",
        actor_role: str = "OFFICER",
        prefer_synthetic_detector: bool = True,
    ) -> dict[str, Any]:
        """Execute all 8 stages sequentially with live timing instrumentation."""
        case = self.repo.get_case(case_id)
        if not case:
            raise KeyError(f"Case not found: {case_id}")

        job = PipelineJobState(case_id=case_id, overall_status="RUNNING")
        self._jobs[case_id] = job
        case_work_dir = self.settings.cases_dir / case_id
        case_work_dir.mkdir(parents=True, exist_ok=True)

        def _mark(stage_idx: int, status: str, t0: float = 0.0, detail: str = "") -> None:
            st = job.stages[stage_idx]
            st.status = status
            if t0 > 0.0:
                st.elapsed_ms = (time.perf_counter() - t0) * 1000.0
            if detail:
                st.detail = detail

        try:
            # Stage 1 — Read-only Ingest + RFC 6962 Merkle
            t0 = time.perf_counter()
            _mark(0, "RUNNING")
            existing_clips = self.repo.list_media_clips(case_id)
            if existing_clips:
                merkle_batch = self.repo.get_latest_merkle_batch(case_id)
                clips = existing_clips
                merkle_root = merkle_batch["merkle_root_hex"] if merkle_batch else ""
            else:
                ingest_out = ingest_case_clips(
                    repo=self.repo,
                    case_id=case_id,
                    fir_number=case["fir_number"],
                    clip_specs=clip_specs,
                    actor_user_id=actor_user_id,
                    actor_badge_id=actor_badge_id,
                    actor_role=actor_role,
                )
                clips = ingest_out["clips"]
                merkle_root = ingest_out["merkle_root_hex"]
            _mark(0, "COMPLETED", t0, f"{len(clips)} clips hashed; root {merkle_root[:12]}...")

            # Stage 2 — Keyframe Triage & Detection
            t0 = time.perf_counter()
            _mark(1, "RUNNING")
            detector = build_detector(
                self.settings, prefer_synthetic=prefer_synthetic_detector
            )
            sampled_by_clip: dict[str, Any] = {}
            total_frames = 0
            for clip in clips:
                sampled = run_stage2_detection(
                    clip_record=clip,
                    detector=detector,
                    settings=self.settings,
                    sample_fps=2.0 if case.get("is_synthetic_demo") else None,
                )
                sampled_by_clip[clip["clip_id"]] = sampled
                total_frames += len(sampled)
            _mark(1, "COMPLETED", t0, f"{total_frames} keyframes triaged ({detector.backend_name})")

            # Stage 3 — ByteTrack & Sharpest Crop Selection
            t0 = time.perf_counter()
            _mark(2, "RUNNING")
            all_tracklets: list[dict[str, Any]] = []
            for clip in clips:
                trks = run_stage3_tracking(
                    repo=self.repo,
                    case_id=case_id,
                    clip_record=clip,
                    sampled_frames=sampled_by_clip[clip["clip_id"]],
                    crops_output_dir=case_work_dir / "crops",
                    settings=self.settings,
                )
                all_tracklets.extend(trks)
            _mark(2, "COMPLETED", t0, f"{len(all_tracklets)} tracklets linked")

            # Stage 6 runs before Stage 5's speed check when ANPR CSV is present so
            # departure UTC is accurately drift-corrected, while keeping stage numbering transparent.
            t6 = time.perf_counter()
            _mark(5, "RUNNING")
            offsets_by_cam: dict[str, float] = {}
            drift_out: dict[str, Any] = {"offsets_by_camera": {}}
            if anpr_csv_path and Path(anpr_csv_path).is_file():
                drift_out = run_stage6_drift_calibration(
                    repo=self.repo,
                    case_id=case_id,
                    fir_number=case["fir_number"],
                    clips=clips,
                    anpr_csv_path=anpr_csv_path,
                    fastag_csv_path=fastag_csv_path,
                    sidecar_output_dir=case_work_dir / "sidecars",
                    settings=self.settings,
                    actor_user_id=actor_user_id,
                    actor_badge_id=actor_badge_id,
                    actor_role=actor_role,
                )
                offsets_by_cam = drift_out["offsets_by_camera"]
                clips = self.repo.list_media_clips(case_id)
            _mark(5, "COMPLETED", t6, f"{len(offsets_by_cam)} DVR clocks calibrated via sidecar")

            # Stage 4 — Multimodal Re-ID & Offline Tamil Translation
            t0 = time.perf_counter()
            _mark(3, "RUNNING")
            reid_out = run_stage4_reid(
                repo=self.repo,
                case_id=case_id,
                suspect_photo_path=case["suspect_photo_path"],
                query_tamil=case.get("query_tamil", ""),
                query_english=case.get("query_english", ""),
                tracklets=all_tracklets,
                output_dir=case_work_dir / "reid_frames",
                settings=self.settings,
            )
            _mark(
                3,
                "COMPLETED",
                t0,
                f"{len(reid_out['candidate_leads'])} leads ({reid_out['held_for_manual_review']} held <0.90)",
            )

            # Stage 5 — Person-to-Vehicle Handoff & FASTag Corridor Join
            t0 = time.perf_counter()
            _mark(4, "RUNNING")
            handoffs = run_stage5_handoff(
                repo=self.repo,
                case_id=case_id,
                clips=clips,
                tracklets=all_tracklets,
                anpr_csv_path=anpr_csv_path,
                fastag_csv_path=fastag_csv_path,
                clock_offsets_by_cam=offsets_by_cam,
                settings=self.settings,
            )
            _mark(4, "COMPLETED", t0, f"{len(handoffs)} vehicle/FASTag handoffs linked")

            # Stage 7 — Offline GIS Route & Calibrated IST Timeline
            t0 = time.perf_counter()
            _mark(6, "RUNNING")
            gis_out = build_gis_timeline_and_geojson(
                clips=clips,
                handoffs=handoffs,
                clock_offsets=self.repo.list_clock_offsets(case_id),
                settings=self.settings,
            )
            _mark(
                6,
                "COMPLETED",
                t0,
                f"{gis_out['summary']['node_count']} nodes, {gis_out['summary']['total_distance_km']} km",
            )

            # Stage 8 — Self-Contained Forensic Case Dossier (JSON + PDF)
            t0 = time.perf_counter()
            _mark(7, "RUNNING")
            dossier_out = export_forensic_dossier(
                repo=self.repo,
                case_id=case_id,
                export_dir=self.settings.exports_dir / case_id,
                actor_user_id=actor_user_id,
                actor_badge_id=actor_badge_id,
                actor_role=actor_role,
            )
            _mark(7, "COMPLETED", t0, "JSON + printable PDF dossier exported")

            self.repo.update_case_status(case_id, "AWAITING_REVIEW")
            job.overall_status = "COMPLETED"
            job.result_summary = {
                "merkle_root_hex": merkle_root,
                "clip_count": len(clips),
                "tracklet_count": len(all_tracklets),
                "lead_count": len(reid_out["candidate_leads"]),
                "handoff_count": len(handoffs),
                "offsets_by_camera": offsets_by_cam,
                "gis_summary": gis_out["summary"],
                "dossier_pdf_path": dossier_out["pdf_path"],
                "dossier_json_path": dossier_out["json_path"],
            }
            return job.to_dict()
        except Exception as exc:
            job.overall_status = "FAILED"
            job.error = str(exc)
            raise
