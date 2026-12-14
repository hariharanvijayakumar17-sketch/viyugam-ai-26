# VIYUGAM AI (வியூகம் AI) — Agentic Forensic Investigation Workstation

**Agentic AI for CCTV/DVR, ANPR & FASTag investigation — 100% air-gapped, offline-first, human-in-the-loop.**

VIYUGAM AI is an autonomous forensic agent purpose-built for Indian law enforcement, cyber-forensics units, and smart-policing operations. Brief it with a bilingual query (Tamil + English) and one reference photo, and the agent runs an 8-stage investigation — ingest, detect, track, re-identify, hand off to vehicles, calibrate DVR clocks, map the corridor, and draft a court-ready dossier — while every step is traced, every lead is gated behind officer approval, and every byte of evidence stays on the workstation.

> **Air-gap guarantee:** the inference worker runs with zero network interfaces, the stack communicates over an internal-only bridge, and the UI ships zero external fonts, CDNs, or tile endpoints.

---

## Why agentic?

| Agentic capability | What the officer gets |
|---|---|
| **Thinking traces** | Each pipeline stage exposes expandable reasoning: what ran, how long, which tools fired |
| **Tool chips** | Compact, auditable record of every engine call (detector, ArcFace, ANPR, RANSAC, …) |
| **Recommendation cards** | Fused-confidence meter per lead with an explicit accept / manual-review proposal |
| **Approval cards** | Nothing under the 0.90 gate is final until a human rules — Accept / Flag / Reject |
| **Command palette** | `⌘K` or `/` for every action; single-key workflow `A` accept · `F` flag · `R` reject · `J`/`K` move · `B` overlay · `1`–`5` views |
| **Custody ledger** | RFC 6962 Merkle roots + append-only hash-chained audit log, verified on every read |

---

## 8-stage agent pipeline

```
Bilingual brief + reference photo
        │  Stage 1 · Read-only ingest — SHA-256 per clip, RFC 6962 Merkle root, ffprobe
        ▼  Stage 2 · Keyframe triage — 1 FPS CPU / 2 FPS GPU, swappable YOLOv8 detector
        │  Stage 3 · ByteTrack + sharpest-crop selector (Laplacian variance, top 3–5)
        ▼  Stage 4 · Multimodal Re-ID — ArcFace + OpenCLIP + offline Tamil→English, fused <0.90 hold
        │  Stage 5 · Person→vehicle handoff — ≤30 s dwell kinematics, ANPR + FASTag join
        ▼  Stage 6 · Bit-preserving DVR calibration — 1D RANSAC + Huber, HMAC-signed sidecar
        │  Stage 7 · Offline GIS + calibrated IST timeline — local tiles, speed anomalies
        ▼  Stage 8 · Dossier exporter — self-contained JSON + PDF (BSA 2023 s.63(4), BNSS 2023 s.193(3)(i))
Officer verdict → hash-chained custody ledger → court-ready dossier
```

Key modules: `backend/pipeline/stage1_ingest.py` → `stage8_dossier.py`, engines in `backend/engines/`, orchestration + SSE in `backend/services/orchestrator.py`.

---

## Quickstart

### 1. Configure secrets (never commit `.env`)

```bash
cp .env.example .env
# Generate a signing key and paste it into .env:
python3 -c "import secrets; print(secrets.token_urlsafe(48))"
```

`.env` holds `VIYUGAM_JWT_SECRET` (session signing, min 32 chars) and optional local seed passphrases. Without it, the backend boots with an ephemeral key and warns — sessions then invalidate on restart. Production must set `VIYUGAM_ENABLE_DEMO_SEED=0`.

### 2. Stage offline assets (once, before disconnecting)

```bash
python3 scripts/prefetch_offline_assets.py
# …or generate offline grid tiles with zero internet:
python3 scripts/prefetch_offline_assets.py --synthetic-tiles-only

# Generate the 100% synthetic, zero-real-data test pack:
python3 scripts/generate_synthetic_case.py
```

### 3. Verify

```bash
PYTHONPATH=. python3 -m unittest discover -s backend/tests -v
```

### 4. Launch the air-gapped workstation (127.0.0.1:8080)

```bash
docker compose up --build
```

Open the workbench, sign in with administrator-provisioned credentials, and either **Launch agent run** on the synthetic corridor pack or brief a new FIR case.

---

## Officer workflow

1. **Brief** — FIR number, station, Tamil + English description, one reference photo (read-only path).
2. **Run** — the agent executes all 8 stages; watch the thinking trace and per-stage tool chips.
3. **Inspect** — raw uncropped frames, fusion-score breakdown, clock calibration, SHA-256 digests.
4. **Rule** — keyboard-first gate: `A` accept · `F` flag · `R` reject · `J`/`K` navigate · `B` boxes.
5. **Export** — one-click dossier PDF + self-contained JSON bundle with Merkle proofs and annexures.

**Roles (FIR-locked RBAC):** `OFFICER` investigates assigned FIRs · `SUPERVISOR` manages all FIRs and users · `AUDITOR` is strictly read-only. Sessions are 8-hour HS256 JWTs; the browser token lives in memory only, never `localStorage`.

---

## Architecture

```
┌─────────────────────────────┐   127.0.0.1:8080   ┌──────────────────────────────┐
│  React + Tailwind console   │◄──────────────────►│  FastAPI backend             │
│  thinking traces · approval │   Nginx (strict    │  RBAC · orchestrator · SSE   │
│  cards · cmd palette · GIS  │   CSP, no egress)  │  SQLite custody ledger       │
└─────────────────────────────┘                    └──────────────┬───────────────┘
                                                                  │ internal bridge
┌─────────────────────────────┐                    ┌──────────────▼───────────────┐
│  Inference worker           │   shared volumes   │  Evidence (read-only mount)  │
│  network_mode: none         │◄──────────────────►│  Models (ONNX/OpenVINO/Argos)│
└─────────────────────────────┘                    └──────────────────────────────┘
```

- **CPU-first:** OpenVINO / ONNX execution with OpenCV fallback; auto-detects CUDA/TensorRT edge GPUs when present.
- **Offline models:** YOLOv8n, ArcFace (InsightFace), OpenCLIP ViT-B-32, PaddleOCR/fast-alpr, Argos Tamil→English — all vendored under `./models`.
- **Offline maps:** pre-generated corridor raster tiles served from `/tiles`; Leaflet never touches the internet.

---

## Project structure

```
backend/
  config.py            Air-gap flags, hardware-tier detection, env-only secrets
  main.py              FastAPI app: auth, cases, pipeline, leads, GIS, audit, dossier
  db/repository.py     SQLite ledger: cases, clips, leads, offsets, hash-chained audit
  pipeline/stage1-8    The eight agent stages
  engines/             Swappable detector / Re-ID / ANPR / translation adapters
  services/            auth_rbac (HS256 + PBKDF2), orchestrator (run + SSE)
frontend/src/
  components/agent/    Agentic UI kit: primitives, app shell (sidebar + mobile drawer)
  components/ui/       Command palette, toasts
  components/          Run trace, evidence inspector, approval card, GIS, drift, custody
  hooks/               Safe hotkeys, protected evidence image loader
  styles/tokens.css    Design tokens, components and motion (reduced-motion aware)
  pages/               FIR login · mission launch · agent workbench
scripts/               Offline asset prefetch, synthetic case generator
docs/SECURITY.md       Secret handling, air-gap posture, reporting
```

---

## Security

- No secrets in source control — JWT keys and passphrases resolve from environment / git-ignored `.env` only. See [`docs/SECURITY.md`](docs/SECURITY.md) and [`.env.example`](.env.example).
- Passwords: PBKDF2-HMAC-SHA256 (120,000 iterations), per-user salt, constant-time verify.
- Raw evidence is never modified — calibration lives in HMAC-signed JSON sidecars.
- Dossier metadata fields for BSA 2023 s.63(4) and BNSS 2023 s.193(3)(i) are officer-reviewed drafts, not legal advice.

## License & use

Built for lawful forensic investigation by authorized agencies. Synthetic demo data only — the repository ships zero real police or citizen surveillance data.
