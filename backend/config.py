"""
VIYUGAM AI — Runtime Configuration & Hardware Tier Detection.

Enforces strict air-gap offline environment flags, auto-detects CPU (OpenVINO/ONNX)
versus edge-GPU (CUDA/TensorRT) execution tiers, and centralizes forensic thresholds
and local storage paths.
"""

from __future__ import annotations

import os
import platform
import re
from dataclasses import dataclass, field
from pathlib import Path
from typing import Literal

# Enforce air-gapped offline behavior for downstream ML runtimes before imports
os.environ.setdefault("HF_HUB_OFFLINE", "1")
os.environ.setdefault("TRANSFORMERS_OFFLINE", "1")
os.environ.setdefault("ULTRALYTICS_OFFLINE", "1")
os.environ.setdefault("OPENCLIP_OFFLINE", "1")
os.environ.setdefault("NO_ALBUMENTATIONS_UPDATE", "1")

HardwareTier = Literal["CPU_OPENVINO", "CPU_ONNX", "GPU_CUDA_TENSORRT"]

# Mandatory forensic constants aligned with VIYUGAM AI specification
HUMAN_GATE_THRESHOLD: float = 0.90
MAX_HANDOFF_DWELL_SECONDS: float = 30.0
INDIAN_PLATE_REGEX: re.Pattern[str] = re.compile(
    r"^[A-Z]{2}\s?\d{2}\s?[A-Z]{1,2}\s?\d{4}$"
)
IST_UTC_OFFSET_SECONDS: int = 5 * 3600 + 30 * 60  # UTC+05:30


@dataclass(frozen=True)
class HardwareProfile:
    """Detected local compute profile for deterministic CPU/GPU triage."""

    tier: HardwareTier
    device_name: str
    cpu_count: int
    keyframe_sample_fps: float
    execution_providers: tuple[str, ...]
    platform_arch: str


def detect_hardware_profile() -> HardwareProfile:
    """Auto-detect available local acceleration without making any network calls."""
    cpu_count = os.cpu_count() or 2
    arch = platform.machine() or "unknown"

    # Check ONNX Runtime execution providers if installed
    providers: list[str] = []
    try:
        import onnxruntime as ort  # type: ignore

        providers = list(ort.get_available_providers())
    except Exception:
        providers = []

    if "TensorrtExecutionProvider" in providers or "CUDAExecutionProvider" in providers:
        selected = tuple(
            p
            for p in (
                "TensorrtExecutionProvider",
                "CUDAExecutionProvider",
                "CPUExecutionProvider",
            )
            if p in providers
        )
        return HardwareProfile(
            tier="GPU_CUDA_TENSORRT",
            device_name="NVIDIA CUDA / TensorRT Edge GPU",
            cpu_count=cpu_count,
            keyframe_sample_fps=2.0,
            execution_providers=selected,
            platform_arch=arch,
        )

    if "OpenVINOExecutionProvider" in providers:
        return HardwareProfile(
            tier="CPU_OPENVINO",
            device_name="x86/Edge CPU (Intel OpenVINO)",
            cpu_count=cpu_count,
            keyframe_sample_fps=1.0,
            execution_providers=("OpenVINOExecutionProvider", "CPUExecutionProvider"),
            platform_arch=arch,
        )

    # Check if openvino package is directly present even without ORT EP
    try:
        import openvino  # type: ignore  # noqa: F401

        return HardwareProfile(
            tier="CPU_OPENVINO",
            device_name="Station CPU (Intel OpenVINO Native)",
            cpu_count=cpu_count,
            keyframe_sample_fps=1.0,
            execution_providers=("OpenVINO", "CPUExecutionProvider"),
            platform_arch=arch,
        )
    except Exception:
        pass

    return HardwareProfile(
        tier="CPU_ONNX",
        device_name="Station CPU (ONNX / OpenCV Fallback)",
        cpu_count=cpu_count,
        keyframe_sample_fps=1.0,
        execution_providers=("CPUExecutionProvider",),
        platform_arch=arch,
    )


@dataclass
class ViyugamSettings:
    """Centralized air-gapped workstation settings."""

    project_root: Path = field(
        default_factory=lambda: Path(__file__).resolve().parent.parent
    )
    air_gapped_mode: bool = True
    allow_cloud_egress: bool = False

    # Forensic gate and pipeline defaults
    human_gate_threshold: float = HUMAN_GATE_THRESHOLD
    max_handoff_dwell_sec: float = MAX_HANDOFF_DWELL_SECONDS
    max_corridor_speed_kmh: float = 160.0
    min_corridor_speed_kmh: float = 5.0
    drift_inlier_threshold_sec: float = 5.0
    keyframe_crops_per_tracklet: int = 4

    # Auth & session settings (override via env in production deployment)
    jwt_secret_key: str = field(
        default_factory=lambda: os.environ.get(
            "VIYUGAM_JWT_SECRET",
            "viyugam-offline-local-signing-key-change-in-prod-2026",
        )
    )
    jwt_ttl_seconds: int = 8 * 3600  # 8-hour shift session

    # Hardware profile
    hardware: HardwareProfile = field(default_factory=detect_hardware_profile)

    @property
    def data_dir(self) -> Path:
        return Path(os.environ.get("VIYUGAM_DATA_DIR", self.project_root / "data"))

    @property
    def db_path(self) -> Path:
        return Path(
            os.environ.get("VIYUGAM_DB_PATH", self.data_dir / "viyugam_forensic.sqlite3")
        )

    @property
    def models_dir(self) -> Path:
        return Path(os.environ.get("VIYUGAM_MODELS_DIR", self.project_root / "models"))

    @property
    def tiles_dir(self) -> Path:
        return Path(
            os.environ.get("VIYUGAM_TILES_DIR", self.data_dir / "offline_tiles")
        )

    @property
    def exports_dir(self) -> Path:
        return self.data_dir / "exports"

    @property
    def cases_dir(self) -> Path:
        return self.data_dir / "cases"

    @property
    def synthetic_demo_dir(self) -> Path:
        return self.data_dir / "synthetic_case_001"

    def ensure_local_dirs(self) -> None:
        """Create required local working directories (never touches read-only evidence)."""
        for directory in (
            self.data_dir,
            self.models_dir,
            self.tiles_dir,
            self.exports_dir,
            self.cases_dir,
        ):
            directory.mkdir(parents=True, exist_ok=True)


def get_settings() -> ViyugamSettings:
    """Return initialized workstation settings."""
    settings = ViyugamSettings()
    settings.ensure_local_dirs()
    return settings
