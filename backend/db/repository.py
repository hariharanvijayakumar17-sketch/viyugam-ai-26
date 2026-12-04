"""
VIYUGAM AI — Parameterized SQLite Repository & Hash-Chained Audit Writer.

Provides safe, parameterized CRUD operations across all 10 forensic tables and
an append-only SHA-256 hash-chained officer audit log with cryptographic chain
verification.
"""

from __future__ import annotations

import hashlib
import json
import sqlite3
import uuid
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterator

GENESIS_AUDIT_HASH = "0" * 64
SCHEMA_PATH = Path(__file__).resolve().parent / "schema.sql"


def utc_now_iso() -> str:
    """Return current UTC timestamp in canonical ISO-8601 format."""
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%fZ")


def compute_audit_entry_hash(
    prev_entry_hash: str,
    case_id: str,
    fir_number: str,
    actor_user_id: str,
    actor_badge_id: str,
    actor_role: str,
    action_type: str,
    target_entity_type: str,
    target_entity_id: str,
    payload_canonical_json: str,
    created_at: str,
) -> str:
    """Compute deterministic SHA-256 link hash for an audit log record."""
    material = "|".join(
        [
            prev_entry_hash,
            case_id,
            fir_number,
            actor_user_id,
            actor_badge_id,
            actor_role,
            action_type,
            target_entity_type,
            target_entity_id,
            payload_canonical_json,
            created_at,
        ]
    ).encode("utf-8")
    return hashlib.sha256(material).hexdigest()


class ForensicRepository:
    """Thread-safe SQLite data access layer for VIYUGAM AI."""

    def __init__(self, db_path: Path | str) -> None:
        self.db_path = Path(db_path)
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self.initialize_schema()

    @contextmanager
    def _connect(self) -> Iterator[sqlite3.Connection]:
        conn = sqlite3.connect(str(self.db_path), timeout=30.0)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = ON;")
        conn.execute("PRAGMA journal_mode = WAL;")
        try:
            yield conn
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        finally:
            conn.close()

    def initialize_schema(self) -> None:
        """Apply schema.sql idempotently."""
        ddl = SCHEMA_PATH.read_text(encoding="utf-8")
        with self._connect() as conn:
            conn.executescript(ddl)

    # ------------------------------------------------------------------
    # Users (FIR-locked RBAC)
    # ------------------------------------------------------------------
    def create_user(
        self,
        *,
        badge_id: str,
        full_name: str,
        role: str,
        password_hash: str,
        password_salt: str,
        assigned_fir_numbers: list[str],
        user_id: str | None = None,
    ) -> dict[str, Any]:
        uid = user_id or f"USR-{uuid.uuid4().hex[:12].upper()}"
        now = utc_now_iso()
        firs_json = json.dumps(sorted(set(assigned_fir_numbers)))
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO fir_users (
                    user_id, badge_id, full_name, role, password_hash,
                    password_salt, assigned_fir_numbers, is_active, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)
                """,
                (uid, badge_id, full_name, role, password_hash, password_salt, firs_json, now),
            )
            row = conn.execute(
                "SELECT * FROM fir_users WHERE user_id = ?", (uid,)
            ).fetchone()
        return self._decode_user_row(row)

    def get_user_by_badge(self, badge_id: str) -> dict[str, Any] | None:
        with self._connect() as conn:
            row = conn.execute(
                "SELECT * FROM fir_users WHERE badge_id = ?", (badge_id,)
            ).fetchone()
        return self._decode_user_row(row) if row else None

    def get_user_by_id(self, user_id: str) -> dict[str, Any] | None:
        with self._connect() as conn:
            row = conn.execute(
                "SELECT * FROM fir_users WHERE user_id = ?", (user_id,)
            ).fetchone()
        return self._decode_user_row(row) if row else None

    @staticmethod
    def _decode_user_row(row: sqlite3.Row) -> dict[str, Any]:
        data = dict(row)
        data["assigned_fir_numbers"] = json.loads(data["assigned_fir_numbers"])
        data["is_active"] = bool(data["is_active"])
        return data

    # ------------------------------------------------------------------
    # Cases
    # ------------------------------------------------------------------
    def create_case(
        self,
        *,
        fir_number: str,
        police_station: str,
        title: str,
        created_by: str,
        district: str = "",
        state: str = "Tamil Nadu",
        query_tamil: str = "",
        query_english: str = "",
        suspect_photo_path: str = "",
        suspect_photo_sha256: str = "",
        is_synthetic_demo: bool = False,
        case_id: str | None = None,
    ) -> dict[str, Any]:
        cid = case_id or f"CASE-{uuid.uuid4().hex[:12].upper()}"
        now = utc_now_iso()
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO cases (
                    case_id, fir_number, police_station, district, state, title,
                    query_tamil, query_english, suspect_photo_path, suspect_photo_sha256,
                    is_synthetic_demo, status, created_by, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'CREATED', ?, ?, ?)
                """,
                (
                    cid,
                    fir_number,
                    police_station,
                    district,
                    state,
                    title,
                    query_tamil,
                    query_english,
                    suspect_photo_path,
                    suspect_photo_sha256,
                    1 if is_synthetic_demo else 0,
                    created_by,
                    now,
                    now,
                ),
            )
            row = conn.execute("SELECT * FROM cases WHERE case_id = ?", (cid,)).fetchone()
        return dict(row)

    def get_case(self, case_id: str) -> dict[str, Any] | None:
        with self._connect() as conn:
            row = conn.execute("SELECT * FROM cases WHERE case_id = ?", (case_id,)).fetchone()
        return dict(row) if row else None

    def get_case_by_fir(self, fir_number: str) -> dict[str, Any] | None:
        with self._connect() as conn:
            row = conn.execute(
                "SELECT * FROM cases WHERE fir_number = ?", (fir_number,)
            ).fetchone()
        return dict(row) if row else None

    def list_cases(self, fir_numbers: list[str] | None = None) -> list[dict[str, Any]]:
        with self._connect() as conn:
            if fir_numbers is None or "*" in fir_numbers:
                rows = conn.execute(
                    "SELECT * FROM cases ORDER BY created_at DESC"
                ).fetchall()
            elif not fir_numbers:
                return []
            else:
                placeholders = ",".join("?" for _ in fir_numbers)
                rows = conn.execute(
                    f"SELECT * FROM cases WHERE fir_number IN ({placeholders}) ORDER BY created_at DESC",
                    tuple(fir_numbers),
                ).fetchall()
        return [dict(r) for r in rows]

    def update_case_status(
        self, case_id: str, status: str, translated_query_en: str | None = None
    ) -> None:
        now = utc_now_iso()
        with self._connect() as conn:
            if translated_query_en is not None:
                conn.execute(
                    "UPDATE cases SET status = ?, translated_query_en = ?, updated_at = ? WHERE case_id = ?",
                    (status, translated_query_en, now, case_id),
                )
            else:
                conn.execute(
                    "UPDATE cases SET status = ?, updated_at = ? WHERE case_id = ?",
                    (status, now, case_id),
                )

    # ------------------------------------------------------------------
    # Media Clips & Merkle Batches
    # ------------------------------------------------------------------
    def insert_media_clip(self, clip: dict[str, Any]) -> dict[str, Any]:
        clip_id = clip.get("clip_id") or f"CLIP-{uuid.uuid4().hex[:12].upper()}"
        now = clip.get("ingested_at") or utc_now_iso()
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO media_clips (
                    clip_id, case_id, camera_id, camera_name, latitude, longitude,
                    file_path, file_name, file_size_bytes, sha256_hex, duration_sec,
                    fps, width, height, codec, raw_osd_start_utc, calibrated_start_ist,
                    applied_offset_sec, is_read_only_verified, ingested_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    clip_id,
                    clip["case_id"],
                    clip["camera_id"],
                    clip.get("camera_name", ""),
                    clip.get("latitude"),
                    clip.get("longitude"),
                    str(clip["file_path"]),
                    clip["file_name"],
                    int(clip["file_size_bytes"]),
                    clip["sha256_hex"],
                    float(clip.get("duration_sec", 0.0)),
                    float(clip.get("fps", 0.0)),
                    int(clip.get("width", 0)),
                    int(clip.get("height", 0)),
                    clip.get("codec", ""),
                    clip.get("raw_osd_start_utc", ""),
                    clip.get("calibrated_start_ist", ""),
                    float(clip.get("applied_offset_sec", 0.0)),
                    1 if clip.get("is_read_only_verified", True) else 0,
                    now,
                ),
            )
            row = conn.execute(
                "SELECT * FROM media_clips WHERE clip_id = ?", (clip_id,)
            ).fetchone()
        return dict(row)

    def list_media_clips(self, case_id: str) -> list[dict[str, Any]]:
        with self._connect() as conn:
            rows = conn.execute(
                "SELECT * FROM media_clips WHERE case_id = ? ORDER BY camera_id, file_name",
                (case_id,),
            ).fetchall()
        return [dict(r) for r in rows]

    def update_clip_calibration(
        self, clip_id: str, applied_offset_sec: float, calibrated_start_ist: str
    ) -> None:
        with self._connect() as conn:
            conn.execute(
                """
                UPDATE media_clips
                SET applied_offset_sec = ?, calibrated_start_ist = ?
                WHERE clip_id = ?
                """,
                (applied_offset_sec, calibrated_start_ist, clip_id),
            )

    def insert_merkle_batch(
        self,
        *,
        case_id: str,
        merkle_root_hex: str,
        leaf_hashes: list[dict[str, Any]],
        tree_levels: list[list[str]],
        batch_id: str | None = None,
    ) -> dict[str, Any]:
        bid = batch_id or f"MRK-{uuid.uuid4().hex[:12].upper()}"
        now = utc_now_iso()
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO merkle_batches (
                    batch_id, case_id, merkle_root_hex, leaf_count,
                    leaf_hashes_json, tree_levels_json, algorithm, rfc_standard, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, 'SHA-256', 'RFC-6962', ?)
                """,
                (
                    bid,
                    case_id,
                    merkle_root_hex,
                    len(leaf_hashes),
                    json.dumps(leaf_hashes),
                    json.dumps(tree_levels),
                    now,
                ),
            )
            row = conn.execute(
                "SELECT * FROM merkle_batches WHERE batch_id = ?", (bid,)
            ).fetchone()
        return dict(row)

    def get_latest_merkle_batch(self, case_id: str) -> dict[str, Any] | None:
        with self._connect() as conn:
            row = conn.execute(
                "SELECT * FROM merkle_batches WHERE case_id = ? ORDER BY created_at DESC LIMIT 1",
                (case_id,),
            ).fetchone()
        return dict(row) if row else None

    # ------------------------------------------------------------------
    # Tracklets, Embeddings, Handoffs, Clock Offsets & Candidate Leads
    # ------------------------------------------------------------------
    def insert_tracklet(self, tracklet: dict[str, Any]) -> dict[str, Any]:
        tid = tracklet.get("tracklet_id") or f"TRK-{uuid.uuid4().hex[:12].upper()}"
        now = tracklet.get("created_at") or utc_now_iso()
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO tracklets (
                    tracklet_id, case_id, clip_id, local_track_id, entity_class,
                    start_frame, end_frame, start_offset_sec, end_offset_sec,
                    raw_osd_first_ts, calibrated_ist_first_ts,
                    best_crop_paths_json, bbox_trajectory_json,
                    plate_text, plate_confidence, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    tid,
                    tracklet["case_id"],
                    tracklet["clip_id"],
                    int(tracklet["local_track_id"]),
                    tracklet["entity_class"],
                    int(tracklet["start_frame"]),
                    int(tracklet["end_frame"]),
                    float(tracklet["start_offset_sec"]),
                    float(tracklet["end_offset_sec"]),
                    tracklet.get("raw_osd_first_ts", ""),
                    tracklet.get("calibrated_ist_first_ts", ""),
                    json.dumps(tracklet.get("best_crop_paths", [])),
                    json.dumps(tracklet.get("bbox_trajectory", [])),
                    tracklet.get("plate_text", ""),
                    float(tracklet.get("plate_confidence", 0.0)),
                    now,
                ),
            )
            row = conn.execute(
                "SELECT * FROM tracklets WHERE tracklet_id = ?", (tid,)
            ).fetchone()
        return dict(row)

    def list_tracklets(
        self, case_id: str, entity_class: str | None = None
    ) -> list[dict[str, Any]]:
        with self._connect() as conn:
            if entity_class:
                rows = conn.execute(
                    "SELECT * FROM tracklets WHERE case_id = ? AND entity_class = ? ORDER BY clip_id, start_frame",
                    (case_id, entity_class),
                ).fetchall()
            else:
                rows = conn.execute(
                    "SELECT * FROM tracklets WHERE case_id = ? ORDER BY clip_id, start_frame",
                    (case_id,),
                ).fetchall()
        return [dict(r) for r in rows]

    def insert_embedding(self, emb: dict[str, Any]) -> dict[str, Any]:
        eid = emb.get("embedding_id") or f"EMB-{uuid.uuid4().hex[:12].upper()}"
        now = emb.get("created_at") or utc_now_iso()
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO embeddings (
                    embedding_id, tracklet_id, case_id, modality, model_name,
                    vector_dim, vector_blob, quality_score, yaw_deg, blur_laplacian, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    eid,
                    emb["tracklet_id"],
                    emb["case_id"],
                    emb["modality"],
                    emb["model_name"],
                    int(emb["vector_dim"]),
                    emb["vector_blob"],
                    float(emb.get("quality_score", 0.0)),
                    emb.get("yaw_deg"),
                    emb.get("blur_laplacian"),
                    now,
                ),
            )
            row = conn.execute(
                "SELECT * FROM embeddings WHERE embedding_id = ?", (eid,)
            ).fetchone()
        return dict(row)

    def insert_handoff_link(self, link: dict[str, Any]) -> dict[str, Any]:
        hid = link.get("handoff_id") or f"HND-{uuid.uuid4().hex[:12].upper()}"
        now = link.get("created_at") or utc_now_iso()
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO handoff_links (
                    handoff_id, case_id, person_tracklet_id, vehicle_tracklet_id, clip_id,
                    proximity_px, dwell_to_departure_sec, plate_raw_ocr, plate_validated,
                    ocr_engine, fastag_plaza_id, fastag_plaza_name, fastag_utc_ts,
                    corridor_distance_km, implied_speed_kmh, speed_anomaly_flag,
                    handoff_confidence, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    hid,
                    link["case_id"],
                    link["person_tracklet_id"],
                    link["vehicle_tracklet_id"],
                    link["clip_id"],
                    float(link["proximity_px"]),
                    float(link["dwell_to_departure_sec"]),
                    link.get("plate_raw_ocr", ""),
                    link.get("plate_validated", ""),
                    link.get("ocr_engine", ""),
                    link.get("fastag_plaza_id", ""),
                    link.get("fastag_plaza_name", ""),
                    link.get("fastag_utc_ts", ""),
                    float(link.get("corridor_distance_km", 0.0)),
                    float(link.get("implied_speed_kmh", 0.0)),
                    1 if link.get("speed_anomaly_flag", False) else 0,
                    float(link["handoff_confidence"]),
                    now,
                ),
            )
            row = conn.execute(
                "SELECT * FROM handoff_links WHERE handoff_id = ?", (hid,)
            ).fetchone()
        return dict(row)

    def list_handoff_links(self, case_id: str) -> list[dict[str, Any]]:
        with self._connect() as conn:
            rows = conn.execute(
                "SELECT * FROM handoff_links WHERE case_id = ? ORDER BY created_at ASC",
                (case_id,),
            ).fetchall()
        return [dict(r) for r in rows]

    def upsert_clock_offset(self, offset: dict[str, Any]) -> dict[str, Any]:
        oid = offset.get("offset_id") or f"CLK-{uuid.uuid4().hex[:12].upper()}"
        now = offset.get("computed_at") or utc_now_iso()
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO clock_offsets (
                    offset_id, case_id, camera_id, estimated_offset_sec, residual_mae_sec,
                    solver_method, inlier_pair_count, matched_vehicles_json,
                    sidecar_path, sidecar_sha256, computed_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(case_id, camera_id) DO UPDATE SET
                    estimated_offset_sec = excluded.estimated_offset_sec,
                    residual_mae_sec = excluded.residual_mae_sec,
                    solver_method = excluded.solver_method,
                    inlier_pair_count = excluded.inlier_pair_count,
                    matched_vehicles_json = excluded.matched_vehicles_json,
                    sidecar_path = excluded.sidecar_path,
                    sidecar_sha256 = excluded.sidecar_sha256,
                    computed_at = excluded.computed_at
                """,
                (
                    oid,
                    offset["case_id"],
                    offset["camera_id"],
                    float(offset["estimated_offset_sec"]),
                    float(offset.get("residual_mae_sec", 0.0)),
                    offset.get("solver_method", "HUBER_RANSAC_PAIRWISE"),
                    int(offset.get("inlier_pair_count", 0)),
                    json.dumps(offset.get("matched_vehicles", [])),
                    str(offset.get("sidecar_path", "")),
                    offset.get("sidecar_sha256", ""),
                    now,
                ),
            )
            row = conn.execute(
                "SELECT * FROM clock_offsets WHERE case_id = ? AND camera_id = ?",
                (offset["case_id"], offset["camera_id"]),
            ).fetchone()
        return dict(row)

    def list_clock_offsets(self, case_id: str) -> list[dict[str, Any]]:
        with self._connect() as conn:
            rows = conn.execute(
                "SELECT * FROM clock_offsets WHERE case_id = ? ORDER BY camera_id",
                (case_id,),
            ).fetchall()
        return [dict(r) for r in rows]

    def insert_candidate_lead(self, lead: dict[str, Any]) -> dict[str, Any]:
        lid = lead.get("lead_id") or f"LEAD-{uuid.uuid4().hex[:12].upper()}"
        now = lead.get("created_at") or utc_now_iso()
        fused = float(lead["fused_confidence"])
        gate_status = lead.get("gate_status") or (
            "AUTO_HIGH" if fused >= 0.90 else "HOLD_MANUAL_REVIEW"
        )
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO candidate_leads (
                    lead_id, case_id, tracklet_id, clip_id, handoff_id,
                    face_score, body_score, text_score, handoff_score,
                    fused_confidence, gate_status, officer_verdict,
                    raw_frame_path, annotated_frame_path, raw_frame_sha256,
                    raw_osd_ts, calibrated_ist_ts, offset_applied_sec,
                    adjudicated_by, adjudicated_at, reason_note, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    lid,
                    lead["case_id"],
                    lead["tracklet_id"],
                    lead["clip_id"],
                    lead.get("handoff_id"),
                    float(lead.get("face_score", 0.0)),
                    float(lead.get("body_score", 0.0)),
                    float(lead.get("text_score", 0.0)),
                    float(lead.get("handoff_score", 0.0)),
                    fused,
                    gate_status,
                    lead.get("officer_verdict", "PENDING"),
                    str(lead.get("raw_frame_path", "")),
                    str(lead.get("annotated_frame_path", "")),
                    lead.get("raw_frame_sha256", ""),
                    lead.get("raw_osd_ts", ""),
                    lead.get("calibrated_ist_ts", ""),
                    float(lead.get("offset_applied_sec", 0.0)),
                    lead.get("adjudicated_by"),
                    lead.get("adjudicated_at"),
                    lead.get("reason_note", ""),
                    now,
                ),
            )
            row = conn.execute(
                "SELECT * FROM candidate_leads WHERE lead_id = ?", (lid,)
            ).fetchone()
        return dict(row)

    def list_candidate_leads(self, case_id: str) -> list[dict[str, Any]]:
        with self._connect() as conn:
            rows = conn.execute(
                "SELECT * FROM candidate_leads WHERE case_id = ? ORDER BY fused_confidence DESC",
                (case_id,),
            ).fetchall()
        return [dict(r) for r in rows]

    def adjudicate_lead(
        self,
        *,
        lead_id: str,
        verdict: str,
        actor_badge_id: str,
        reason_note: str = "",
    ) -> dict[str, Any]:
        if verdict not in ("ACCEPTED", "FLAGGED", "REJECTED"):
            raise ValueError(f"Unsupported verdict: {verdict}")
        now = utc_now_iso()
        with self._connect() as conn:
            conn.execute(
                """
                UPDATE candidate_leads
                SET officer_verdict = ?, adjudicated_by = ?, adjudicated_at = ?, reason_note = ?
                WHERE lead_id = ?
                """,
                (verdict, actor_badge_id, now, reason_note, lead_id),
            )
            row = conn.execute(
                "SELECT * FROM candidate_leads WHERE lead_id = ?", (lead_id,)
            ).fetchone()
        if not row:
            raise KeyError(f"Lead not found: {lead_id}")
        return dict(row)

    # ------------------------------------------------------------------
    # Append-Only SHA-256 Hash-Chained Officer Audit Log
    # ------------------------------------------------------------------
    def append_audit_event(
        self,
        *,
        case_id: str,
        fir_number: str,
        actor_user_id: str,
        actor_badge_id: str,
        actor_role: str,
        action_type: str,
        target_entity_type: str = "",
        target_entity_id: str = "",
        payload: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        """Append a cryptographically chained audit entry for a case."""
        now = utc_now_iso()
        canonical_payload = json.dumps(
            payload or {}, sort_keys=True, separators=(",", ":")
        )
        with self._connect() as conn:
            prev_row = conn.execute(
                """
                SELECT entry_hash FROM officer_audit_log
                WHERE case_id = ?
                ORDER BY audit_id DESC LIMIT 1
                """,
                (case_id,),
            ).fetchone()
            prev_hash = prev_row["entry_hash"] if prev_row else GENESIS_AUDIT_HASH
            entry_hash = compute_audit_entry_hash(
                prev_entry_hash=prev_hash,
                case_id=case_id,
                fir_number=fir_number,
                actor_user_id=actor_user_id,
                actor_badge_id=actor_badge_id,
                actor_role=actor_role,
                action_type=action_type,
                target_entity_type=target_entity_type,
                target_entity_id=target_entity_id,
                payload_canonical_json=canonical_payload,
                created_at=now,
            )
            cursor = conn.execute(
                """
                INSERT INTO officer_audit_log (
                    case_id, fir_number, actor_user_id, actor_badge_id, actor_role,
                    action_type, target_entity_type, target_entity_id, payload_json,
                    prev_entry_hash, entry_hash, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    case_id,
                    fir_number,
                    actor_user_id,
                    actor_badge_id,
                    actor_role,
                    action_type,
                    target_entity_type,
                    target_entity_id,
                    canonical_payload,
                    prev_hash,
                    entry_hash,
                    now,
                ),
            )
            row = conn.execute(
                "SELECT * FROM officer_audit_log WHERE audit_id = ?",
                (cursor.lastrowid,),
            ).fetchone()
        return dict(row)

    def list_audit_events(self, case_id: str) -> list[dict[str, Any]]:
        with self._connect() as conn:
            rows = conn.execute(
                "SELECT * FROM officer_audit_log WHERE case_id = ? ORDER BY audit_id ASC",
                (case_id,),
            ).fetchall()
        return [dict(r) for r in rows]

    def verify_audit_chain(self, case_id: str) -> dict[str, Any]:
        """Recompute and verify every SHA-256 link in a case's audit chain."""
        entries = self.list_audit_events(case_id)
        expected_prev = GENESIS_AUDIT_HASH
        for idx, entry in enumerate(entries):
            if entry["prev_entry_hash"] != expected_prev:
                return {
                    "valid": False,
                    "checked_count": idx + 1,
                    "broken_audit_id": entry["audit_id"],
                    "reason": "prev_entry_hash link mismatch",
                }
            recomputed = compute_audit_entry_hash(
                prev_entry_hash=entry["prev_entry_hash"],
                case_id=entry["case_id"],
                fir_number=entry["fir_number"],
                actor_user_id=entry["actor_user_id"],
                actor_badge_id=entry["actor_badge_id"],
                actor_role=entry["actor_role"],
                action_type=entry["action_type"],
                target_entity_type=entry["target_entity_type"],
                target_entity_id=entry["target_entity_id"],
                payload_canonical_json=entry["payload_json"],
                created_at=entry["created_at"],
            )
            if recomputed != entry["entry_hash"]:
                return {
                    "valid": False,
                    "checked_count": idx + 1,
                    "broken_audit_id": entry["audit_id"],
                    "reason": "entry_hash content tamper mismatch",
                }
            expected_prev = entry["entry_hash"]
        return {
            "valid": True,
            "checked_count": len(entries),
            "chain_head_hash": expected_prev,
        }
