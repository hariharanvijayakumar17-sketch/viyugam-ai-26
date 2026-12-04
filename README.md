# VIYUGAM AI (வியூகம் AI)

**100% Air-Gapped Digital-Evidence Analysis Workstation** for multi-camera CCTV/DVR forensic triage, occlusion-resilient person-to-vehicle-to-FASTag handoffs, bit-preserving NTP-less DVR clock calibration, and officer-verified chain-of-custody dossiers.

## Architecture Overview
- **Zero Cloud Egress**: Designed for `network_mode: none` Docker deployment with local ONNX/OpenVINO CPU fallback and optional CUDA/TensorRT acceleration.
- **8-Stage Forensic Pipeline**:
  1. Read-only Ingest + SHA-256 + RFC 6962 Merkle Tree
  2. Keyframe Triage & YOLOv8n/s Detection (via swappable ONNX/OpenVINO adapter)
  3. ByteTrack Multi-Object Tracking & Sharpest Keyframe Selection
  4. Multimodal Re-ID (ArcFace + OpenCLIP + Offline Tamil→English Query Translation)
  5. Person-to-Vehicle Occlusion Handoff + Indian ANPR + Offline FASTag CSV Join
  6. Bit-Preserving NTP-Less DVR Clock Drift Solver (Huber/RANSAC + Signed JSON Sidecar)
  7. Offline Leaflet GIS Trajectory Plotter & Calibrated IST Timeline
  8. Forensic Case Dossier Exporter (JSON + Printable PDF with BSA s.63(4) & BNSS s.193(3)(i) draft fields)
- **Mandatory Human Verification Gate**: Every candidate lead below `0.90` confidence is automatically held for Officer `Accept (A) / Flag (F) / Reject (R)` verification against the raw uncropped frame and SHA-256 hash inside an append-only hash-chained audit log.

## Milestone 1 Quick Start
```bash
python3 scripts/generate_synthetic_case.py
python3 -m unittest discover -s backend/tests -v
```
