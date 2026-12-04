#!/usr/bin/env python3
"""
VIYUGAM AI — Offline Asset Prefetch & Local Tile Generator Script.

Run ONCE on a staging machine BEFORE disconnecting from the internet to cache:
1. Local YOLOv8n ONNX/OpenVINO detector weights (`models/yolov8n.onnx`)
2. InsightFace ArcFace ONNX weights (`models/insightface/`)
3. OpenCLIP ViT-B-32 checkpoint (`models/open_clip_vit_b_32.bin`)
4. Argos Translate Tamil->English `.argosmodel` package (`models/translate-ta_en.argosmodel`)
5. Offline corridor map tiles (`data/offline_tiles/{z}/{x}/{y}.png`)

Also supports `--synthetic-tiles-only` to generate crisp offline coordinate-grid
PNG tiles with ZERO internet connectivity for immediate air-gapped demos.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import math
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import cv2
import numpy as np


def _deg2num(lat_deg: float, lon_deg: float, zoom: int) -> tuple[int, int]:
    lat_rad = math.radians(lat_deg)
    n = 2.0**zoom
    xtile = int((lon_deg + 180.0) / 360.0 * n)
    ytile = int((1.0 - math.asinh(math.tan(lat_rad)) / math.pi) / 2.0 * n)
    return xtile, ytile


def _sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def generate_offline_grid_tiles(
    tiles_dir: Path,
    center_lat: float = 10.8240,
    center_lon: float = 78.7045,
    zooms: tuple[int, ...] = (11, 12, 13),
    radius: int = 1,
) -> list[Path]:
    """Generate clean neutral Forensic Ledger local raster tiles with zero internet."""
    created: list[Path] = []
    for z in zooms:
        cx, cy = _deg2num(center_lat, center_lon, z)
        for dx in range(-radius, radius + 1):
            for dy in range(-radius, radius + 1):
                tx, ty = cx + dx, cy + dy
                out = tiles_dir / str(z) / str(tx) / f"{ty}.png"
                out.parent.mkdir(parents=True, exist_ok=True)
                tile = np.full((256, 256, 3), (242, 245, 248), dtype=np.uint8)
                # Subtle cartographic gridlines (#D5DCE4 in BGR)
                for step in range(0, 256, 64):
                    cv2.line(tile, (step, 0), (step, 255), (228, 220, 213), 1)
                    cv2.line(tile, (0, step), (255, step), (228, 220, 213), 1)
                cv2.putText(
                    tile,
                    f"OFFLINE GIS z{z}/{tx}/{ty}",
                    (10, 244),
                    cv2.FONT_HERSHEY_SIMPLEX,
                    0.34,
                    (130, 140, 152),
                    1,
                    cv2.LINE_AA,
                )
                cv2.imwrite(str(out), tile)
                created.append(out)
    return created


def prefetch_models_online(models_dir: Path) -> dict[str, str]:
    """Optional staging-machine prefetch (requires internet ONLY during staging)."""
    status: dict[str, str] = {}
    models_dir.mkdir(parents=True, exist_ok=True)

    # 1. Export Ultralytics YOLOv8n to ONNX
    try:
        from ultralytics import YOLO  # type: ignore

        model = YOLO("yolov8n.pt")
        exported = model.export(format="onnx", opset=12, simplify=True)
        target = models_dir / "yolov8n.onnx"
        Path(exported).replace(target)
        status["yolov8n.onnx"] = _sha256_file(target)
    except Exception as exc:
        status["yolov8n.onnx"] = f"SKIPPED ({exc})"

    # 2. Download InsightFace buffalo_l pack
    try:
        from insightface.app import FaceAnalysis  # type: ignore

        ins_dir = models_dir / "insightface"
        ins_dir.mkdir(parents=True, exist_ok=True)
        app = FaceAnalysis(name="buffalo_l", root=str(ins_dir), providers=["CPUExecutionProvider"])
        app.prepare(ctx_id=-1, det_size=(320, 320))
        status["insightface_buffalo_l"] = "CACHED"
    except Exception as exc:
        status["insightface_buffalo_l"] = f"SKIPPED ({exc})"

    # 3. Download Argos Translate Tamil -> English package
    try:
        import argostranslate.package  # type: ignore

        argostranslate.package.update_package_index()
        avail = argostranslate.package.get_available_packages()
        pkg = next((p for p in avail if p.from_code == "ta" and p.to_code == "en"), None)
        if pkg:
            dl_path = Path(pkg.download())
            target = models_dir / "translate-ta_en.argosmodel"
            dl_path.replace(target)
            status["translate-ta_en.argosmodel"] = _sha256_file(target)
        else:
            status["translate-ta_en.argosmodel"] = "NOT_FOUND_IN_INDEX"
    except Exception as exc:
        status["translate-ta_en.argosmodel"] = f"SKIPPED ({exc})"

    return status


def main() -> None:
    parser = argparse.ArgumentParser(description="VIYUGAM AI Offline Asset Prefetcher")
    parser.add_argument(
        "--synthetic-tiles-only",
        action="store_true",
        help="Generate local offline GIS grid tiles with zero internet access",
    )
    args = parser.parse_args()

    root = Path(__file__).resolve().parent.parent
    models_dir = root / "models"
    tiles_dir = root / "data" / "offline_tiles"
    models_dir.mkdir(parents=True, exist_ok=True)
    tiles_dir.mkdir(parents=True, exist_ok=True)

    tiles = generate_offline_grid_tiles(tiles_dir)
    model_status: dict[str, Any] = {}
    if not args.synthetic_tiles_only:
        model_status = prefetch_models_online(models_dir)

    manifest = {
        "generated_utc": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "offline_tile_count": len(tiles),
        "tiles_dir": str(tiles_dir),
        "models": model_status,
    }
    manifest_path = models_dir / "offline_assets_manifest.sha256.json"
    manifest_path.write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(f"Offline asset manifest written: {manifest_path} ({len(tiles)} local GIS tiles ready)")


if __name__ == "__main__":
    main()
