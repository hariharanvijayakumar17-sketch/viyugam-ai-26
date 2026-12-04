#!/usr/bin/env python3
"""
VIYUGAM AI — 100% Synthetic Forensic Test Pack Generator.

Generates a deterministic, zero-real-data test pack under data/synthetic_case_001/:
- 4 synthetic street/corridor MP4 clips with burned-in "[SYNTHETIC DEMO]" watermark
  and DVR OSD timestamps (injecting +862.0 s clock drift on CAM_02_MARKET & CAM_03_SERVICE_RD)
- 1 synthetic suspect reference image (suspect_reference.png) with "[SYNTHETIC DEMO]" banner
- 1 Tamil + 1 English investigative query (queries.json)
- Matching offline ANPR captures CSV (anpr_captures.csv) and FASTag toll CSV (fastag_toll_logs.csv)
  featuring getaway plate "TN 45 BX 7821" across a 5.9 km corridor leg plus 6 uninvolved
  background vehicles for NTP-less DVR clock calibration
- C2PA v2.3-aligned synthetic provenance manifest (provenance_c2pa.json)
"""

from __future__ import annotations

import csv
import hashlib
import json
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

import cv2
import numpy as np

IST = timezone(timedelta(hours=5, minutes=30))
SYNTHETIC_WATERMARK = "[SYNTHETIC DEMO] VIYUGAM AI - ZERO REAL POLICE DATA"
GETAWAY_PLATE = "TN 45 BX 7821"
INJECTED_DRIFT_SECONDS = 862.0  # +14m 22s ahead of true UTC

BACKGROUND_PLATES = [
    "TN 45 CA 1102",
    "TN 45 CB 2294",
    "TN 45 CD 3841",
    "TN 45 CE 4910",
    "TN 45 CF 5523",
    "TN 45 CG 6187",
]


@dataclass(frozen=True)
class CameraSpec:
    camera_id: str
    camera_name: str
    file_name: str
    latitude: float
    longitude: float
    true_utc_start: datetime
    injected_drift_sec: float
    duration_sec: float
    fps: int
    has_suspect_walk: bool
    has_handoff_vehicle: bool
    has_highway_escape: bool


def _sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def _format_utc(dt: datetime) -> str:
    return dt.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _format_osd(dt: datetime) -> str:
    return dt.astimezone(IST).strftime("%Y-%m-%d %H:%M:%S IST")


def _draw_street_background(frame: np.ndarray, camera_name: str) -> None:
    """Render a clean, deterministic synthetic roadway scene."""
    h, w, _ = frame.shape
    # Sky & horizon (cool neutral daylight)
    frame[: int(h * 0.38), :] = (232, 226, 218)
    # Buildings / corridor backdrop
    cv2.rectangle(frame, (0, int(h * 0.22)), (w, int(h * 0.44)), (195, 200, 206), -1)
    for bx in range(15, w, 95):
        cv2.rectangle(
            frame, (bx, int(h * 0.14)), (bx + 68, int(h * 0.44)), (175, 182, 190), -1
        )
        cv2.rectangle(
            frame, (bx, int(h * 0.14)), (bx + 68, int(h * 0.44)), (135, 142, 150), 1
        )
    # Asphalt roadway
    frame[int(h * 0.44) :, :] = (92, 96, 102)
    # Sidewalk curb
    cv2.rectangle(frame, (0, int(h * 0.44)), (w, int(h * 0.52)), (168, 172, 176), -1)
    # Dashed lane dividers
    lane_y = int(h * 0.72)
    for lx in range(20, w, 70):
        cv2.rectangle(frame, (lx, lane_y - 3), (lx + 38, lane_y + 3), (230, 230, 230), -1)
    # Subtle corridor sign
    cv2.rectangle(frame, (16, 46), (290, 72), (30, 41, 59), -1)
    cv2.putText(
        frame,
        camera_name[:34],
        (24, 64),
        cv2.FONT_HERSHEY_SIMPLEX,
        0.48,
        (245, 247, 250),
        1,
        cv2.LINE_AA,
    )


def _draw_synthetic_person(frame: np.ndarray, cx: int, cy: int, scale: float = 1.0) -> None:
    """Draw a synthetic pedestrian wearing a distinctive blue jacket & ochre scarf."""
    # Legs (charcoal trousers)
    cv2.rectangle(
        frame,
        (int(cx - 10 * scale), int(cy + 14 * scale)),
        (int(cx - 2 * scale), int(cy + 46 * scale)),
        (45, 50, 58),
        -1,
    )
    cv2.rectangle(
        frame,
        (int(cx + 2 * scale), int(cy + 14 * scale)),
        (int(cx + 10 * scale), int(cy + 46 * scale)),
        (45, 50, 58),
        -1,
    )
    # Torso (distinct institutional navy-blue jacket in BGR)
    cv2.rectangle(
        frame,
        (int(cx - 15 * scale), int(cy - 18 * scale)),
        (int(cx + 15 * scale), int(cy + 16 * scale)),
        (135, 76, 22),
        -1,
    )
    # Ochre scarf accent across collar
    cv2.rectangle(
        frame,
        (int(cx - 13 * scale), int(cy - 20 * scale)),
        (int(cx + 13 * scale), int(cy - 12 * scale)),
        (32, 165, 218),
        -1,
    )
    # Head (stylized neutral tone + dark hair cap)
    cv2.circle(frame, (cx, int(cy - 30 * scale)), int(11 * scale), (170, 195, 220), -1)
    cv2.ellipse(
        frame,
        (cx, int(cy - 34 * scale)),
        (int(11 * scale), int(6 * scale)),
        0,
        180,
        360,
        (35, 35, 40),
        -1,
    )
    # Minimal facial landmarks for deterministic synthetic pattern
    cv2.circle(frame, (int(cx - 4 * scale), int(cy - 31 * scale)), max(1, int(2 * scale)), (30, 30, 30), -1)
    cv2.circle(frame, (int(cx + 4 * scale), int(cy - 31 * scale)), max(1, int(2 * scale)), (30, 30, 30), -1)


def _draw_synthetic_vehicle(
    frame: np.ndarray,
    x: int,
    y: int,
    plate_text: str,
    body_bgr: tuple[int, int, int] = (242, 245, 248),
) -> None:
    """Draw a synthetic hatchback with a sharp, readable Indian license plate."""
    # Main body
    cv2.rectangle(frame, (x, y), (x + 158, y + 54), body_bgr, -1)
    cv2.rectangle(frame, (x, y), (x + 158, y + 54), (70, 76, 84), 2)
    # Roof & windshield
    pts = np.array(
        [[x + 24, y], [x + 42, y - 26], [x + 124, y - 26], [x + 142, y]], np.int32
    )
    cv2.fillPoly(frame, [pts], (210, 218, 226))
    cv2.polylines(frame, [pts], True, (70, 76, 84), 2)
    # Wheels
    cv2.circle(frame, (x + 34, y + 54), 14, (32, 34, 38), -1)
    cv2.circle(frame, (x + 124, y + 54), 14, (32, 34, 38), -1)
    # High-contrast Indian white license plate
    cv2.rectangle(frame, (x + 26, y + 26), (x + 134, y + 46), (255, 255, 255), -1)
    cv2.rectangle(frame, (x + 26, y + 26), (x + 134, y + 46), (20, 20, 20), 1)
    cv2.putText(
        frame,
        plate_text,
        (x + 31, y + 40),
        cv2.FONT_HERSHEY_SIMPLEX,
        0.37,
        (15, 20, 28),
        1,
        cv2.LINE_AA,
    )


def _burn_forensic_overlays(
    frame: np.ndarray, camera_id: str, raw_osd_dt: datetime, frame_idx: int
) -> None:
    """Burn visible [SYNTHETIC DEMO] watermark and DVR OSD clock."""
    h, w, _ = frame.shape
    # Top mandatory [SYNTHETIC DEMO] watermark banner
    cv2.rectangle(frame, (0, 0), (w, 28), (146, 64, 14), -1)  # Amber-brown forensic hold hue
    cv2.putText(
        frame,
        SYNTHETIC_WATERMARK,
        (12, 19),
        cv2.FONT_HERSHEY_SIMPLEX,
        0.50,
        (254, 243, 199),
        1,
        cv2.LINE_AA,
    )
    # Bottom DVR OSD strip (reflects drifted DVR clock, NOT corrected IST)
    cv2.rectangle(frame, (0, h - 26), (w, h), (17, 24, 39), -1)
    osd_text = f"DVR OSD | {camera_id} | {_format_osd(raw_osd_dt)} | FR:{frame_idx:04d}"
    cv2.putText(
        frame,
        osd_text,
        (12, h - 8),
        cv2.FONT_HERSHEY_SIMPLEX,
        0.46,
        (241, 245, 249),
        1,
        cv2.LINE_AA,
    )


def _render_clip(spec: CameraSpec, out_path: Path) -> dict[str, Any]:
    """Render one synthetic MP4 clip and return metadata + SHA-256."""
    width, height = 640, 360
    total_frames = int(spec.duration_sec * spec.fps)
    fourcc = cv2.VideoWriter_fourcc(*"mp4v")
    writer = cv2.VideoWriter(str(out_path), fourcc, float(spec.fps), (width, height))
    if not writer.isOpened():
        raise RuntimeError(f"Unable to open VideoWriter for {out_path}")

    for idx in range(total_frames):
        elapsed = idx / float(spec.fps)
        raw_osd_dt = spec.true_utc_start + timedelta(
            seconds=elapsed + spec.injected_drift_sec
        )
        frame = np.zeros((height, width, 3), dtype=np.uint8)
        _draw_street_background(frame, spec.camera_name)

        # Background uninvolved vehicle crossing smoothly
        bg_plate = BACKGROUND_PLATES[idx % len(BACKGROUND_PLATES) // max(1, total_frames // 2)]
        bg_x = int(-160 + (idx / max(1, total_frames - 1)) * (width + 180))
        _draw_synthetic_vehicle(frame, bg_x, 232, bg_plate, body_bgr=(186, 196, 208))

        if spec.has_suspect_walk:
            px = int(80 + (idx / max(1, total_frames - 1)) * 420)
            _draw_synthetic_person(frame, px, 182, scale=1.05)

        if spec.has_handoff_vehicle:
            # Parked getaway white hatchback; pedestrian approaches, vanishes (boards), vehicle departs
            board_frame = int(total_frames * 0.45)
            depart_frame = int(total_frames * 0.65)
            if idx < board_frame:
                px = int(60 + (idx / max(1, board_frame)) * 220)
                _draw_synthetic_person(frame, px, 184, scale=1.05)
                vx = 250
            elif idx < depart_frame:
                # Suspect occluded inside vehicle during dwell window
                vx = 250
            else:
                progress = (idx - depart_frame) / max(1, total_frames - depart_frame)
                vx = int(250 + progress * 420)
            _draw_synthetic_vehicle(frame, vx, 178, GETAWAY_PLATE, body_bgr=(248, 250, 252))

        if spec.has_highway_escape:
            vx = int(40 + (idx / max(1, total_frames - 1)) * 460)
            _draw_synthetic_vehicle(frame, vx, 190, GETAWAY_PLATE, body_bgr=(248, 250, 252))

        _burn_forensic_overlays(frame, spec.camera_id, raw_osd_dt, idx)
        writer.write(frame)

    writer.release()

    return {
        "camera_id": spec.camera_id,
        "camera_name": spec.camera_name,
        "file_name": spec.file_name,
        "file_path": str(out_path),
        "latitude": spec.latitude,
        "longitude": spec.longitude,
        "true_utc_start": _format_utc(spec.true_utc_start),
        "raw_osd_start_utc": _format_utc(
            spec.true_utc_start + timedelta(seconds=spec.injected_drift_sec)
        ),
        "injected_drift_sec": spec.injected_drift_sec,
        "duration_sec": spec.duration_sec,
        "fps": spec.fps,
        "width": width,
        "height": height,
        "sha256_hex": _sha256_file(out_path),
        "file_size_bytes": out_path.stat().st_size,
    }


def _generate_suspect_reference_image(out_path: Path) -> str:
    """Create a deterministic synthetic reference portrait stamped [SYNTHETIC DEMO]."""
    img = np.full((320, 260, 3), (244, 246, 248), dtype=np.uint8)
    # Header banner
    cv2.rectangle(img, (0, 0), (260, 28), (146, 64, 14), -1)
    cv2.putText(
        img,
        "[SYNTHETIC DEMO] REF PHOTO",
        (14, 19),
        cv2.FONT_HERSHEY_SIMPLEX,
        0.46,
        (254, 243, 199),
        1,
        cv2.LINE_AA,
    )
    _draw_synthetic_person(img, 130, 175, scale=2.4)
    cv2.rectangle(img, (0, 294), (260, 320), (30, 41, 59), -1)
    cv2.putText(
        img,
        "SYNTHETIC SUBJECT ID: SUBJ-001",
        (16, 311),
        cv2.FONT_HERSHEY_SIMPLEX,
        0.43,
        (241, 245, 249),
        1,
        cv2.LINE_AA,
    )
    cv2.imwrite(str(out_path), img)
    return _sha256_file(out_path)


def generate_synthetic_case(output_dir: Path | str | None = None) -> dict[str, Any]:
    """Generate the complete synthetic test pack and return its ground-truth manifest."""
    project_root = Path(__file__).resolve().parent.parent
    out_dir = Path(output_dir) if output_dir else project_root / "data" / "synthetic_case_001"
    clips_dir = out_dir / "clips"
    clips_dir.mkdir(parents=True, exist_ok=True)

    base_utc = datetime(2026, 11, 25, 4, 0, 0, tzinfo=timezone.utc)  # 09:30:00 IST

    camera_specs = [
        CameraSpec(
            camera_id="CAM_01_JUNCTION",
            camera_name="Main Junction West (Synthetic)",
            file_name="CAM_01_JUNCTION.mp4",
            latitude=10.8050,
            longitude=78.6856,
            true_utc_start=base_utc,
            injected_drift_sec=0.0,
            duration_sec=6.0,
            fps=10,
            has_suspect_walk=True,
            has_handoff_vehicle=False,
            has_highway_escape=False,
        ),
        CameraSpec(
            camera_id="CAM_02_MARKET",
            camera_name="Market Street East (Synthetic)",
            file_name="CAM_02_MARKET.mp4",
            latitude=10.8124,
            longitude=78.6932,
            true_utc_start=base_utc + timedelta(seconds=90),
            injected_drift_sec=INJECTED_DRIFT_SECONDS,
            duration_sec=6.0,
            fps=10,
            has_suspect_walk=True,
            has_handoff_vehicle=False,
            has_highway_escape=False,
        ),
        CameraSpec(
            camera_id="CAM_03_SERVICE_RD",
            camera_name="Bypass Service Road (Synthetic)",
            file_name="CAM_03_SERVICE_RD.mp4",
            latitude=10.8240,
            longitude=78.7045,
            true_utc_start=base_utc + timedelta(seconds=180),
            injected_drift_sec=INJECTED_DRIFT_SECONDS,
            duration_sec=8.0,
            fps=10,
            has_suspect_walk=False,
            has_handoff_vehicle=True,
            has_highway_escape=False,
        ),
        CameraSpec(
            camera_id="CAM_04_HIGHWAY_ENTRY",
            camera_name="NH-38 Highway Entry (Synthetic)",
            file_name="CAM_04_HIGHWAY_ENTRY.mp4",
            latitude=10.8415,
            longitude=78.7180,
            true_utc_start=base_utc + timedelta(seconds=330),
            injected_drift_sec=120.0,
            duration_sec=6.0,
            fps=10,
            has_suspect_walk=False,
            has_handoff_vehicle=False,
            has_highway_escape=True,
        ),
    ]

    clip_records = [
        _render_clip(spec, clips_dir / spec.file_name) for spec in camera_specs
    ]

    suspect_ref_path = out_dir / "suspect_reference.png"
    suspect_sha = _generate_suspect_reference_image(suspect_ref_path)

    # Bilingual Tamil + English queries
    queries = {
        "fir_number": "FIR-2026-SYNTH-001",
        "police_station": "Tiruchirappalli Cyber & Forensic Demo Unit [SYNTHETIC DEMO]",
        "district": "Tiruchirappalli",
        "state": "Tamil Nadu",
        "title": "[SYNTHETIC DEMO] Multi-Camera Corridor & Vehicle Handoff Test Pack",
        "query_tamil": "நீல நிற சட்டை மற்றும் மஞ்சள் சால்வை அணிந்த நபர் வெள்ளை காரில் ஏறிச் சென்றார்",
        "query_english": "Person wearing blue jacket and ochre scarf boarding a white hatchback car",
        "is_synthetic_demo": True,
    }
    (out_dir / "queries.json").write_text(
        json.dumps(queries, ensure_ascii=False, indent=2), encoding="utf-8"
    )

    # Offline ANPR captures CSV (includes drifted DVR observations + UTC anchor observations)
    # Deterministic small jitter (< 0.8 s) so Huber/RANSAC solver recovers +862.0 s within < 2.0 s
    anpr_rows: list[dict[str, Any]] = []
    # 6 shared background vehicles observed at CAM_02_MARKET, CAM_03_SERVICE_RD, CAM_04_HIGHWAY_ENTRY,
    # and UTC-anchored TOLL_PLAZA_SAMAYAPURAM_NORTH (5.9 km north of CAM_03_SERVICE_RD)
    jitter_seq = [-0.6, 0.4, -0.3, 0.5, -0.2, 0.7]
    for idx, plate in enumerate(BACKGROUND_PLATES):
        true_cam2 = base_utc + timedelta(seconds=100 + idx * 45)
        true_cam3 = true_cam2 + timedelta(seconds=95 + jitter_seq[idx])
        true_cam4 = true_cam3 + timedelta(seconds=145 + jitter_seq[idx])
        true_toll = true_cam3 + timedelta(seconds=360 + jitter_seq[idx])  # ~59 km/h over 5.9 km

        anpr_rows.extend(
            [
                {
                    "capture_id": f"ANPR-BG-C2-{idx+1:02d}",
                    "camera_id": "CAM_02_MARKET",
                    "plate_number": plate,
                    "raw_osd_utc": _format_utc(true_cam2 + timedelta(seconds=INJECTED_DRIFT_SECONDS)),
                    "is_utc_anchored": 0,
                    "ocr_confidence": 0.96,
                    "nominal_travel_to_toll_sec": 455.0,
                },
                {
                    "capture_id": f"ANPR-BG-C3-{idx+1:02d}",
                    "camera_id": "CAM_03_SERVICE_RD",
                    "plate_number": plate,
                    "raw_osd_utc": _format_utc(true_cam3 + timedelta(seconds=INJECTED_DRIFT_SECONDS)),
                    "is_utc_anchored": 0,
                    "ocr_confidence": 0.97,
                    "nominal_travel_to_toll_sec": 360.0,
                },
                {
                    "capture_id": f"ANPR-BG-C4-{idx+1:02d}",
                    "camera_id": "CAM_04_HIGHWAY_ENTRY",
                    "plate_number": plate,
                    "raw_osd_utc": _format_utc(true_cam4 + timedelta(seconds=120.0)),
                    "is_utc_anchored": 0,
                    "ocr_confidence": 0.95,
                    "nominal_travel_to_toll_sec": 215.0,
                },
                {
                    "capture_id": f"ANPR-BG-TL-{idx+1:02d}",
                    "camera_id": "TOLL_PLAZA_SAMAYAPURAM_NORTH",
                    "plate_number": plate,
                    "raw_osd_utc": _format_utc(true_toll),
                    "is_utc_anchored": 1,
                    "ocr_confidence": 0.99,
                    "nominal_travel_to_toll_sec": 0.0,
                },
            ]
        )

    # Inject 1 deliberate outlier vehicle to validate RANSAC/Huber robustness
    outlier_true_c3 = base_utc + timedelta(seconds=420)
    anpr_rows.extend(
        [
            {
                "capture_id": "ANPR-OUTLIER-C3",
                "camera_id": "CAM_03_SERVICE_RD",
                "plate_number": "TN 45 ZZ 9999",
                "raw_osd_utc": _format_utc(outlier_true_c3 + timedelta(seconds=INJECTED_DRIFT_SECONDS)),
                "is_utc_anchored": 0,
                "ocr_confidence": 0.94,
                "nominal_travel_to_toll_sec": 360.0,
            },
            {
                "capture_id": "ANPR-OUTLIER-TL",
                "camera_id": "TOLL_PLAZA_SAMAYAPURAM_NORTH",
                "plate_number": "TN 45 ZZ 9999",
                "raw_osd_utc": _format_utc(outlier_true_c3 + timedelta(seconds=2400)),  # Stopped at roadside cafe
                "is_utc_anchored": 1,
                "ocr_confidence": 0.98,
                "nominal_travel_to_toll_sec": 0.0,
            },
        ]
    )

    # Add getaway vehicle TN 45 BX 7821 ANPR captures
    getaway_depart_utc = base_utc + timedelta(seconds=185)  # Departs CAM_03 after 25s dwell
    getaway_cam4_utc = base_utc + timedelta(seconds=332)
    getaway_toll_utc = getaway_depart_utc + timedelta(seconds=338)  # 5.9 km in 338s (~62.8 km/h)
    anpr_rows.extend(
        [
            {
                "capture_id": "ANPR-SUSP-C3",
                "camera_id": "CAM_03_SERVICE_RD",
                "plate_number": GETAWAY_PLATE,
                "raw_osd_utc": _format_utc(getaway_depart_utc + timedelta(seconds=INJECTED_DRIFT_SECONDS)),
                "is_utc_anchored": 0,
                "ocr_confidence": 0.97,
                "nominal_travel_to_toll_sec": 360.0,
            },
            {
                "capture_id": "ANPR-SUSP-C4",
                "camera_id": "CAM_04_HIGHWAY_ENTRY",
                "plate_number": GETAWAY_PLATE,
                "raw_osd_utc": _format_utc(getaway_cam4_utc + timedelta(seconds=120.0)),
                "is_utc_anchored": 0,
                "ocr_confidence": 0.96,
                "nominal_travel_to_toll_sec": 215.0,
            },
        ]
    )

    anpr_csv_path = out_dir / "anpr_captures.csv"
    with anpr_csv_path.open("w", newline="", encoding="utf-8") as fh:
        writer = csv.DictWriter(fh, fieldnames=list(anpr_rows[0].keys()))
        writer.writeheader()
        writer.writerows(anpr_rows)

    # Offline FASTag Toll Plaza CSV (strictly UTC-anchored)
    fastag_rows: list[dict[str, Any]] = [
        {
            "txn_id": "FTG-20261125-0001",
            "plaza_id": "TOLL_PLAZA_SAMAYAPURAM_NORTH",
            "plaza_name": "Samayapuram North Toll Plaza [SYNTHETIC DEMO]",
            "lane_id": "LANE_03_NORTH",
            "plate_number": GETAWAY_PLATE,
            "vehicle_class": "CAR_JEEP_VAN",
            "utc_timestamp": _format_utc(getaway_toll_utc),
            "latitude": 10.8732,
            "longitude": 78.7265,
            "distance_from_cam3_km": 5.9,
        }
    ]
    for idx, plate in enumerate(BACKGROUND_PLATES):
        true_cam2 = base_utc + timedelta(seconds=100 + idx * 45)
        true_cam3 = true_cam2 + timedelta(seconds=95 + jitter_seq[idx])
        true_toll = true_cam3 + timedelta(seconds=360 + jitter_seq[idx])
        fastag_rows.append(
            {
                "txn_id": f"FTG-20261125-BG{idx+1:02d}",
                "plaza_id": "TOLL_PLAZA_SAMAYAPURAM_NORTH",
                "plaza_name": "Samayapuram North Toll Plaza [SYNTHETIC DEMO]",
                "lane_id": "LANE_02_NORTH",
                "plate_number": plate,
                "vehicle_class": "CAR_JEEP_VAN",
                "utc_timestamp": _format_utc(true_toll),
                "latitude": 10.8732,
                "longitude": 78.7265,
                "distance_from_cam3_km": 5.9,
            }
        )

    fastag_csv_path = out_dir / "fastag_toll_logs.csv"
    with fastag_csv_path.open("w", newline="", encoding="utf-8") as fh:
        writer = csv.DictWriter(fh, fieldnames=list(fastag_rows[0].keys()))
        writer.writeheader()
        writer.writerows(fastag_rows)

    # C2PA v2.3-aligned synthetic media provenance sidecar (IT Amendment Rules 2026)
    provenance = {
        "standard": "C2PA-v2.3-aligned-synthetic-manifest",
        "regulatory_alignment": "IT (Intermediary Guidelines) Amendment Rules 2026 (G.S.R. 120(E))",
        "synthetic_disclosure_label": "[SYNTHETIC DEMO]",
        "contains_real_personal_data": False,
        "generated_by": "VIYUGAM AI scripts/generate_synthetic_case.py",
        "generated_utc": _format_utc(datetime.now(timezone.utc)),
        "assets": [
            {"file": "suspect_reference.png", "sha256": suspect_sha},
            *[
                {"file": f"clips/{c['file_name']}", "sha256": c["sha256_hex"]}
                for c in clip_records
            ],
        ],
    }
    (out_dir / "provenance_c2pa.json").write_text(
        json.dumps(provenance, indent=2), encoding="utf-8"
    )

    ground_truth = {
        "synthetic_demo_banner": "[SYNTHETIC DEMO]",
        "case_dir": str(out_dir),
        "fir_number": queries["fir_number"],
        "suspect_reference_path": str(suspect_ref_path),
        "suspect_reference_sha256": suspect_sha,
        "getaway_plate": GETAWAY_PLATE,
        "toll_corridor_leg_km": 5.9,
        "expected_drifts_sec": {
            "CAM_01_JUNCTION": 0.0,
            "CAM_02_MARKET": INJECTED_DRIFT_SECONDS,
            "CAM_03_SERVICE_RD": INJECTED_DRIFT_SECONDS,
            "CAM_04_HIGHWAY_ENTRY": 120.0,
        },
        "clips": clip_records,
        "anpr_csv": str(anpr_csv_path),
        "fastag_csv": str(fastag_csv_path),
    }
    (out_dir / "synthetic_ground_truth.json").write_text(
        json.dumps(ground_truth, indent=2), encoding="utf-8"
    )
    return ground_truth


if __name__ == "__main__":
    manifest = generate_synthetic_case()
    print(
        f"[SYNTHETIC DEMO] Generated {len(manifest['clips'])} clips, suspect reference, "
        f"bilingual queries, ANPR & FASTag CSVs in: {manifest['case_dir']}"
    )
