# VIYUGAM AI (வியூகம் AI)

**100% Air-Gapped Forensic CCTV/DVR, ANPR, and FASTag Investigation Workstation**

Built cleanly from scratch for Indian law enforcement, cyber-forensics units, and smart-policing operations. Designed for zero cloud egress (`network_mode: none` inference worker + internal-only Docker bridge) with CPU-first OpenVINO/ONNX fallback and optional CUDA/TensorRT edge-GPU acceleration.

## 8-Stage Forensic Pipeline
1. **Stage 1 — Read-Only Ingest & RFC 6962 Merkle Tree** (`backend/pipeline/stage1_ingest.py`): Chunked SHA-256 per clip, domain-separated RFC 6962 binary Merkle root + `O(log N)` inclusion proofs, and `ffprobe` metadata.
2. **Stage 2 — Keyframe Triage & Swappable Detector** (`backend/engines/detector_interface.py`, `stage2_detect.py`): `1.0 FPS` CPU / `2.0 FPS` GPU keyframe sampling wrapping `ultralytics` YOLOv8n/s behind a swappable interface (Apache-2.0 RT-DETR/YOLOX drop-in ready).
3. **Stage 3 — ByteTrack & Sharpest Crop Selector** (`backend/pipeline/stage3_track.py`): Clean-room two-stage IoU association preserving occluded tracklets + Laplacian-variance top 3–5 sharpest crop selection.
4. **Stage 4 — Multimodal Re-ID & Offline Tamil Translation** (`backend/pipeline/stage4_reid.py`, `services/translator.py`): Quality-gated ArcFace (blur/size/yaw), OpenCLIP ViT-B-32 (with `IRRA`/`TransReID`/`CLIP-ReID` plugin slots), offline Tamil→English (`argostranslate` + `IndicTrans2` slot), weighted score fusion, and mandatory `< 0.90` officer hold gate.
5. **Stage 5 — Person-to-Vehicle Occlusion Handoff & FASTag Fusion** (`backend/pipeline/stage5_handoff.py`): Bipartite convergence + `<= 30.0 s` dwell-to-departure kinematics, `fast-alpr`/`paddleocr` Indian plate regex validation (`^[A-Z]{2}\s?\d{2}\s?[A-Z]{1,2}\s?\d{4}$`), and offline FASTag CSV corridor join with speed-bound checks.
6. **Stage 6 — Bit-Preserving NTP-Less DVR Clock Calibration** (`backend/pipeline/stage6_drift_fix.py`): 1D RANSAC + Huber robust least squares across background uninvolved vehicles vs. UTC-anchored toll plazas, stored in an HMAC-SHA256 signed JSON sidecar (raw video bytes are never modified).
7. **Stage 7 — Offline GIS Route & Calibrated IST Timeline** (`backend/pipeline/stage7_gis.py`): Global `IST (UTC+05:30)` timeline, GeoJSON route polyline for strictly local Leaflet tiles, dwell metrics, and impossible-speed anomaly flags.
8. **Stage 8 — Forensic Case Dossier Exporter** (`backend/pipeline/stage8_dossier.py`): Self-contained JSON + printable PDF with per-clip SHA-256 & Merkle root, Clock Calibration Annexure, append-only hash-chained Officer Adjudication Audit Log, and officer-reviewed draft BSA 2023 s.63(4) Part A/B & BNSS 2023 s.193(3)(i) metadata fields.

## Pre-Air-Gap Staging & Deployment
```bash
# 1. On a staging machine (once, before physically disconnecting internet):
python3 scripts/prefetch_offline_assets.py
# Or generate offline grid tiles with zero internet:
python3 scripts/prefetch_offline_assets.py --synthetic-tiles-only

# 2. Generate the 100% synthetic zero-real-data test pack:
python3 scripts/generate_synthetic_case.py

# 3. Run all verification tests:
PYTHONPATH=. python3 -m unittest discover -s backend/tests -v

# 4. Launch the air-gapped Docker workstation (bound strictly to 127.0.0.1:8080):
docker compose up --build
```

## Offline Demo Credentials (Local SQLite)
- **Officer**: `TN-IO-1042` / `viyugam-officer-2026` (locked to `FIR-2026-SYNTH-001`)
- **Supervisor**: `TN-SP-0001` / `viyugam-supervisor-2026` (all FIRs)
- **Auditor (Read-Only)**: `TN-AUD-009` / `viyugam-auditor-2026` (locked to `FIR-2026-SYNTH-001`)
