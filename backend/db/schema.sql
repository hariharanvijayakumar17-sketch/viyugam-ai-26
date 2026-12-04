-- ============================================================================
-- VIYUGAM AI (வியூகம் AI) — Forensic Evidence & Chain-of-Custody Schema
-- SQLite 3 (WAL mode, strict foreign keys, append-only hash-chained audit log)
-- ============================================================================

PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;

-- 1. FIR-Locked Cases
CREATE TABLE IF NOT EXISTS cases (
    case_id               TEXT PRIMARY KEY,
    fir_number            TEXT NOT NULL UNIQUE,
    police_station        TEXT NOT NULL,
    district              TEXT NOT NULL DEFAULT '',
    state                 TEXT NOT NULL DEFAULT 'Tamil Nadu',
    title                 TEXT NOT NULL,
    query_tamil           TEXT DEFAULT '',
    query_english         TEXT DEFAULT '',
    translated_query_en   TEXT DEFAULT '',
    suspect_photo_path    TEXT DEFAULT '',
    suspect_photo_sha256  TEXT DEFAULT '',
    is_synthetic_demo     INTEGER NOT NULL DEFAULT 0 CHECK (is_synthetic_demo IN (0, 1)),
    status                TEXT NOT NULL DEFAULT 'CREATED'
                          CHECK (status IN ('CREATED', 'INGESTED', 'RUNNING', 'AWAITING_REVIEW', 'CERTIFIED', 'ARCHIVED')),
    created_by            TEXT NOT NULL,
    created_at            TEXT NOT NULL,
    updated_at            TEXT NOT NULL
);

-- 2. FIR-Locked RBAC Users (Officer / Supervisor / Auditor)
CREATE TABLE IF NOT EXISTS fir_users (
    user_id               TEXT PRIMARY KEY,
    badge_id              TEXT NOT NULL UNIQUE,
    full_name             TEXT NOT NULL,
    role                  TEXT NOT NULL CHECK (role IN ('OFFICER', 'SUPERVISOR', 'AUDITOR')),
    password_hash         TEXT NOT NULL,
    password_salt         TEXT NOT NULL,
    assigned_fir_numbers  TEXT NOT NULL DEFAULT '[]', -- JSON array of FIR strings (or ["*"] for SUPERVISOR)
    is_active             INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
    created_at            TEXT NOT NULL
);

-- 3. Read-Only Ingested Media Clips (Bit-Preserving Metadata)
CREATE TABLE IF NOT EXISTS media_clips (
    clip_id               TEXT PRIMARY KEY,
    case_id               TEXT NOT NULL REFERENCES cases(case_id) ON DELETE CASCADE,
    camera_id             TEXT NOT NULL,
    camera_name           TEXT NOT NULL DEFAULT '',
    latitude              REAL,
    longitude             REAL,
    file_path             TEXT NOT NULL,
    file_name             TEXT NOT NULL,
    file_size_bytes       INTEGER NOT NULL CHECK (file_size_bytes >= 0),
    sha256_hex            TEXT NOT NULL CHECK (length(sha256_hex) = 64),
    duration_sec          REAL NOT NULL DEFAULT 0.0,
    fps                   REAL NOT NULL DEFAULT 0.0,
    width                 INTEGER NOT NULL DEFAULT 0,
    height                INTEGER NOT NULL DEFAULT 0,
    codec                 TEXT NOT NULL DEFAULT '',
    raw_osd_start_utc     TEXT NOT NULL DEFAULT '',
    calibrated_start_ist  TEXT NOT NULL DEFAULT '',
    applied_offset_sec    REAL NOT NULL DEFAULT 0.0,
    is_read_only_verified INTEGER NOT NULL DEFAULT 1 CHECK (is_read_only_verified IN (0, 1)),
    ingested_at           TEXT NOT NULL
);

-- 4. RFC 6962 Binary Merkle Tree Batches
CREATE TABLE IF NOT EXISTS merkle_batches (
    batch_id              TEXT PRIMARY KEY,
    case_id               TEXT NOT NULL REFERENCES cases(case_id) ON DELETE CASCADE,
    merkle_root_hex       TEXT NOT NULL CHECK (length(merkle_root_hex) = 64),
    leaf_count            INTEGER NOT NULL CHECK (leaf_count >= 1),
    leaf_hashes_json      TEXT NOT NULL, -- Ordered JSON list of {clip_id, file_name, sha256_hex}
    tree_levels_json      TEXT NOT NULL, -- Serialized levels for O(log N) inclusion proofs
    algorithm             TEXT NOT NULL DEFAULT 'SHA-256',
    rfc_standard          TEXT NOT NULL DEFAULT 'RFC-6962',
    created_at            TEXT NOT NULL
);

-- 5. Local ByteTrack Entity Tracklets
CREATE TABLE IF NOT EXISTS tracklets (
    tracklet_id           TEXT PRIMARY KEY,
    case_id               TEXT NOT NULL REFERENCES cases(case_id) ON DELETE CASCADE,
    clip_id               TEXT NOT NULL REFERENCES media_clips(clip_id) ON DELETE CASCADE,
    local_track_id        INTEGER NOT NULL,
    entity_class          TEXT NOT NULL CHECK (entity_class IN ('person', 'vehicle', 'license_plate')),
    start_frame           INTEGER NOT NULL,
    end_frame             INTEGER NOT NULL,
    start_offset_sec      REAL NOT NULL,
    end_offset_sec        REAL NOT NULL,
    raw_osd_first_ts      TEXT NOT NULL DEFAULT '',
    calibrated_ist_first_ts TEXT NOT NULL DEFAULT '',
    best_crop_paths_json  TEXT NOT NULL DEFAULT '[]', -- Top 3-5 sharpest crops
    bbox_trajectory_json  TEXT NOT NULL DEFAULT '[]', -- [{frame, x1, y1, x2, y2, conf}]
    plate_text            TEXT NOT NULL DEFAULT '',
    plate_confidence      REAL NOT NULL DEFAULT 0.0,
    created_at            TEXT NOT NULL
);

-- 6. Multimodal Feature Embeddings (ArcFace / OpenCLIP / TransReID / IRRA)
CREATE TABLE IF NOT EXISTS embeddings (
    embedding_id          TEXT PRIMARY KEY,
    tracklet_id           TEXT NOT NULL REFERENCES tracklets(tracklet_id) ON DELETE CASCADE,
    case_id               TEXT NOT NULL REFERENCES cases(case_id) ON DELETE CASCADE,
    modality              TEXT NOT NULL CHECK (modality IN ('face_arcface', 'body_openclip', 'body_transreid', 'text_openclip')),
    model_name            TEXT NOT NULL,
    vector_dim            INTEGER NOT NULL CHECK (vector_dim > 0),
    vector_blob           BLOB NOT NULL,
    quality_score         REAL NOT NULL DEFAULT 0.0,
    yaw_deg               REAL,
    blur_laplacian        REAL,
    created_at            TEXT NOT NULL
);

-- 7. Person-to-Vehicle Occlusion Handoff & FASTag Corridor Links
CREATE TABLE IF NOT EXISTS handoff_links (
    handoff_id            TEXT PRIMARY KEY,
    case_id               TEXT NOT NULL REFERENCES cases(case_id) ON DELETE CASCADE,
    person_tracklet_id    TEXT NOT NULL REFERENCES tracklets(tracklet_id) ON DELETE CASCADE,
    vehicle_tracklet_id   TEXT NOT NULL REFERENCES tracklets(tracklet_id) ON DELETE CASCADE,
    clip_id               TEXT NOT NULL REFERENCES media_clips(clip_id) ON DELETE CASCADE,
    proximity_px          REAL NOT NULL,
    dwell_to_departure_sec REAL NOT NULL,
    plate_raw_ocr         TEXT NOT NULL DEFAULT '',
    plate_validated       TEXT NOT NULL DEFAULT '',
    ocr_engine            TEXT NOT NULL DEFAULT '',
    fastag_plaza_id       TEXT NOT NULL DEFAULT '',
    fastag_plaza_name     TEXT NOT NULL DEFAULT '',
    fastag_utc_ts         TEXT NOT NULL DEFAULT '',
    corridor_distance_km  REAL NOT NULL DEFAULT 0.0,
    implied_speed_kmh     REAL NOT NULL DEFAULT 0.0,
    speed_anomaly_flag    INTEGER NOT NULL DEFAULT 0 CHECK (speed_anomaly_flag IN (0, 1)),
    handoff_confidence    REAL NOT NULL CHECK (handoff_confidence >= 0.0 AND handoff_confidence <= 1.0),
    created_at            TEXT NOT NULL
);

-- 8. Bit-Preserving NTP-Less DVR Clock Calibration Offsets
CREATE TABLE IF NOT EXISTS clock_offsets (
    offset_id             TEXT PRIMARY KEY,
    case_id               TEXT NOT NULL REFERENCES cases(case_id) ON DELETE CASCADE,
    camera_id             TEXT NOT NULL,
    estimated_offset_sec  REAL NOT NULL,
    residual_mae_sec      REAL NOT NULL DEFAULT 0.0,
    solver_method         TEXT NOT NULL DEFAULT 'HUBER_RANSAC_PAIRWISE',
    inlier_pair_count     INTEGER NOT NULL DEFAULT 0,
    matched_vehicles_json TEXT NOT NULL DEFAULT '[]', -- Transparent proof table of background vehicles
    sidecar_path          TEXT NOT NULL DEFAULT '',
    sidecar_sha256        TEXT NOT NULL DEFAULT '',
    computed_at           TEXT NOT NULL,
    UNIQUE(case_id, camera_id)
);

-- 9. Candidate Forensic Leads & Mandatory Human Gate Adjudication
CREATE TABLE IF NOT EXISTS candidate_leads (
    lead_id               TEXT PRIMARY KEY,
    case_id               TEXT NOT NULL REFERENCES cases(case_id) ON DELETE CASCADE,
    tracklet_id           TEXT NOT NULL REFERENCES tracklets(tracklet_id) ON DELETE CASCADE,
    clip_id               TEXT NOT NULL REFERENCES media_clips(clip_id) ON DELETE CASCADE,
    handoff_id            TEXT REFERENCES handoff_links(handoff_id) ON DELETE SET NULL,
    face_score            REAL NOT NULL DEFAULT 0.0,
    body_score            REAL NOT NULL DEFAULT 0.0,
    text_score            REAL NOT NULL DEFAULT 0.0,
    handoff_score         REAL NOT NULL DEFAULT 0.0,
    fused_confidence      REAL NOT NULL CHECK (fused_confidence >= 0.0 AND fused_confidence <= 1.0),
    gate_status           TEXT NOT NULL CHECK (gate_status IN ('AUTO_HIGH', 'HOLD_MANUAL_REVIEW')),
    officer_verdict       TEXT NOT NULL DEFAULT 'PENDING'
                          CHECK (officer_verdict IN ('PENDING', 'ACCEPTED', 'FLAGGED', 'REJECTED')),
    raw_frame_path        TEXT NOT NULL DEFAULT '',
    annotated_frame_path  TEXT NOT NULL DEFAULT '',
    raw_frame_sha256      TEXT NOT NULL DEFAULT '',
    raw_osd_ts            TEXT NOT NULL DEFAULT '',
    calibrated_ist_ts     TEXT NOT NULL DEFAULT '',
    offset_applied_sec    REAL NOT NULL DEFAULT 0.0,
    adjudicated_by        TEXT DEFAULT NULL,
    adjudicated_at        TEXT DEFAULT NULL,
    reason_note           TEXT NOT NULL DEFAULT '',
    created_at            TEXT NOT NULL
);

-- 10. Append-Only SHA-256 Hash-Chained Officer Audit Log
CREATE TABLE IF NOT EXISTS officer_audit_log (
    audit_id              INTEGER PRIMARY KEY AUTOINCREMENT,
    case_id               TEXT NOT NULL REFERENCES cases(case_id) ON DELETE CASCADE,
    fir_number            TEXT NOT NULL,
    actor_user_id         TEXT NOT NULL,
    actor_badge_id        TEXT NOT NULL,
    actor_role            TEXT NOT NULL CHECK (actor_role IN ('OFFICER', 'SUPERVISOR', 'AUDITOR')),
    action_type           TEXT NOT NULL,
    target_entity_type    TEXT NOT NULL DEFAULT '',
    target_entity_id      TEXT NOT NULL DEFAULT '',
    payload_json          TEXT NOT NULL DEFAULT '{}',
    prev_entry_hash       TEXT NOT NULL CHECK (length(prev_entry_hash) = 64),
    entry_hash            TEXT NOT NULL CHECK (length(entry_hash) = 64),
    created_at            TEXT NOT NULL
);

-- Enforce strict append-only immutability at the database engine level
CREATE TRIGGER IF NOT EXISTS trg_audit_log_no_update
BEFORE UPDATE ON officer_audit_log
BEGIN
    SELECT RAISE(ABORT, 'FORENSIC VIOLATION: officer_audit_log is strictly append-only (UPDATE blocked)');
END;

CREATE TRIGGER IF NOT EXISTS trg_audit_log_no_delete
BEFORE DELETE ON officer_audit_log
BEGIN
    SELECT RAISE(ABORT, 'FORENSIC VIOLATION: officer_audit_log is strictly append-only (DELETE blocked)');
END;

-- Operational Indexes
CREATE INDEX IF NOT EXISTS idx_media_clips_case ON media_clips(case_id, camera_id);
CREATE INDEX IF NOT EXISTS idx_tracklets_case_clip ON tracklets(case_id, clip_id, entity_class);
CREATE INDEX IF NOT EXISTS idx_embeddings_tracklet ON embeddings(tracklet_id, modality);
CREATE INDEX IF NOT EXISTS idx_handoffs_case ON handoff_links(case_id, plate_validated);
CREATE INDEX IF NOT EXISTS idx_leads_case_verdict ON candidate_leads(case_id, gate_status, officer_verdict);
CREATE INDEX IF NOT EXISTS idx_audit_case_order ON officer_audit_log(case_id, audit_id);
