"""
VIYUGAM AI — Stage 1: Read-Only Cryptographic Ingest & RFC 6962 Binary Merkle Tree.

Responsibilities:
- Strictly read-only file access (never modifies raw seized video bytes)
- Chunked SHA-256 (FIPS 180-4) hashing per clip
- RFC 6962 Section 2.1 domain-separated binary Merkle tree construction:
    Leaf hash:     SHA-256(0x00 || raw_leaf_bytes)
    Internal node: SHA-256(0x01 || left_child_bytes || right_child_bytes)
- O(log N) Merkle inclusion proof generation and independent verification
- ffprobe media metadata inspection with OpenCV fallback
"""

from __future__ import annotations

import hashlib
import json
import subprocess
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import cv2

from backend.db.repository import ForensicRepository

RFC6962_LEAF_PREFIX = b"\x00"
RFC6962_NODE_PREFIX = b"\x01"
HASH_CHUNK_BYTES = 65_536  # 64 KiB streaming read


def compute_file_sha256(file_path: Path | str) -> str:
    """Compute SHA-256 hex digest using strictly read-only streaming I/O."""
    path = Path(file_path)
    if not path.is_file():
        raise FileNotFoundError(f"Evidence clip not found: {path}")
    digest = hashlib.sha256()
    with path.open("rb") as fh:
        while True:
            chunk = fh.read(HASH_CHUNK_BYTES)
            if not chunk:
                break
            digest.update(chunk)
    return digest.hexdigest()


def rfc6962_leaf_hash(leaf_payload: bytes) -> bytes:
    """RFC 6962 Section 2.1 leaf hash: SHA-256(0x00 || payload)."""
    return hashlib.sha256(RFC6962_LEAF_PREFIX + leaf_payload).digest()


def rfc6962_node_hash(left: bytes, right: bytes) -> bytes:
    """RFC 6962 Section 2.1 interior node hash: SHA-256(0x01 || left || right)."""
    return hashlib.sha256(RFC6962_NODE_PREFIX + left + right).digest()


@dataclass(frozen=True)
class MerkleProofStep:
    """Single sibling hash step in an RFC 6962 inclusion proof."""

    sibling_hex: str
    position: str  # "left" or "right"


class RFC6962MerkleTree:
    """
    Clean-room RFC 6962 binary Merkle tree supporting arbitrary leaf counts,
    O(log N) inclusion proofs, and tamper-evident root verification.
    """

    def __init__(self, leaf_digests_hex: list[str]) -> None:
        if not leaf_digests_hex:
            raise ValueError("Cannot build Merkle tree over an empty evidence batch")
        self.raw_leaf_hexes = list(leaf_digests_hex)
        # Level 0 stores RFC 6962 domain-separated leaf hashes over each clip's 32-byte SHA-256
        level0 = [rfc6962_leaf_hash(bytes.fromhex(h)) for h in self.raw_leaf_hexes]
        self.levels: list[list[bytes]] = [level0]
        self._build_tree()

    def _build_tree(self) -> None:
        current = self.levels[0]
        while len(current) > 1:
            next_level: list[bytes] = []
            for idx in range(0, len(current), 2):
                left = current[idx]
                if idx + 1 < len(current):
                    right = current[idx + 1]
                    next_level.append(rfc6962_node_hash(left, right))
                else:
                    # Odd trailing node promoted directly without duplicating (RFC 6962 compliant)
                    next_level.append(left)
            self.levels.append(next_level)
            current = next_level

    @property
    def root_hex(self) -> str:
        return self.levels[-1][0].hex()

    @property
    def levels_hex(self) -> list[list[str]]:
        return [[node.hex() for node in lvl] for lvl in self.levels]

    def generate_inclusion_proof(self, leaf_index: int) -> list[dict[str, str]]:
        """Generate ordered sibling path proving leaf_index belongs to root_hex."""
        if leaf_index < 0 or leaf_index >= len(self.raw_leaf_hexes):
            raise IndexError(f"Leaf index {leaf_index} out of range")
        proof: list[dict[str, str]] = []
        idx = leaf_index
        for level in self.levels[:-1]:
            if idx % 2 == 0:
                if idx + 1 < len(level):
                    proof.append(
                        {"sibling_hex": level[idx + 1].hex(), "position": "right"}
                    )
            else:
                proof.append(
                    {"sibling_hex": level[idx - 1].hex(), "position": "left"}
                )
            idx //= 2
        return proof

    @staticmethod
    def verify_inclusion_proof(
        clip_sha256_hex: str,
        proof_steps: list[dict[str, str]],
        expected_root_hex: str,
    ) -> bool:
        """Independently verify that clip_sha256_hex hashes up to expected_root_hex."""
        try:
            current = rfc6962_leaf_hash(bytes.fromhex(clip_sha256_hex))
            for step in proof_steps:
                sibling = bytes.fromhex(step["sibling_hex"])
                pos = step["position"]
                if pos == "right":
                    current = rfc6962_node_hash(current, sibling)
                elif pos == "left":
                    current = rfc6962_node_hash(sibling, current)
                else:
                    return False
            return current.hex() == expected_root_hex
        except Exception:
            return False


def probe_video_metadata(file_path: Path | str) -> dict[str, Any]:
    """Inspect video container via ffprobe (read-only), with OpenCV fallback."""
    path = Path(file_path)
    meta: dict[str, Any] = {
        "duration_sec": 0.0,
        "fps": 0.0,
        "width": 0,
        "height": 0,
        "codec": "",
    }
    try:
        proc = subprocess.run(
            [
                "ffprobe",
                "-v",
                "quiet",
                "-print_format",
                "json",
                "-show_format",
                "-show_streams",
                str(path),
            ],
            capture_output=True,
            text=True,
            timeout=10,
            check=False,
        )
        if proc.returncode == 0 and proc.stdout.strip():
            payload = json.loads(proc.stdout)
            v_streams = [
                s for s in payload.get("streams", []) if s.get("codec_type") == "video"
            ]
            if v_streams:
                vs = v_streams[0]
                meta["width"] = int(vs.get("width", 0))
                meta["height"] = int(vs.get("height", 0))
                meta["codec"] = str(vs.get("codec_name", ""))
                rate_str = vs.get("avg_frame_rate") or vs.get("r_frame_rate") or "0/1"
                if "/" in rate_str:
                    num, den = rate_str.split("/", 1)
                    if float(den) > 0:
                        meta["fps"] = round(float(num) / float(den), 3)
                else:
                    meta["fps"] = float(rate_str)
            fmt = payload.get("format", {})
            if fmt.get("duration"):
                meta["duration_sec"] = round(float(fmt["duration"]), 3)
            if meta["width"] > 0 and meta["fps"] > 0:
                return meta
    except Exception:
        pass

    # Fallback to OpenCV read-only capture
    cap = cv2.VideoCapture(str(path))
    if cap.isOpened():
        fps = float(cap.get(cv2.CAP_PROP_FPS) or 0.0)
        frames = float(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0.0)
        meta["width"] = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH) or 0)
        meta["height"] = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT) or 0)
        meta["fps"] = round(fps, 3)
        meta["duration_sec"] = round(frames / fps, 3) if fps > 0 else 0.0
        meta["codec"] = meta["codec"] or "opencv_fallback"
        cap.release()
    return meta


def ingest_case_clips(
    *,
    repo: ForensicRepository,
    case_id: str,
    fir_number: str,
    clip_specs: list[dict[str, Any]],
    actor_user_id: str = "SYSTEM-PIPELINE",
    actor_badge_id: str = "SYS-INGEST",
    actor_role: str = "OFFICER",
) -> dict[str, Any]:
    """
    Stage 1 entry point:
    1. Hash every clip read-only with SHA-256
    2. Probe video metadata via ffprobe
    3. Build RFC 6962 binary Merkle tree over ordered clip digests
    4. Persist media_clips, merkle_batches, and hash-chained audit entry
    """
    if not clip_specs:
        raise ValueError("No media clips provided for Stage 1 ingest")

    # Deterministic ordering by camera_id then filename
    ordered = sorted(
        clip_specs,
        key=lambda c: (str(c.get("camera_id", "")), Path(c["file_path"]).name),
    )

    ingested_clips: list[dict[str, Any]] = []
    leaf_records: list[dict[str, Any]] = []

    for spec in ordered:
        fpath = Path(spec["file_path"])
        sha256_hex = compute_file_sha256(fpath)
        probe = probe_video_metadata(fpath)

        stored = repo.insert_media_clip(
            {
                "case_id": case_id,
                "camera_id": spec.get("camera_id", fpath.stem),
                "camera_name": spec.get("camera_name", fpath.stem),
                "latitude": spec.get("latitude"),
                "longitude": spec.get("longitude"),
                "file_path": str(fpath.resolve()),
                "file_name": fpath.name,
                "file_size_bytes": fpath.stat().st_size,
                "sha256_hex": sha256_hex,
                "duration_sec": probe["duration_sec"],
                "fps": probe["fps"],
                "width": probe["width"],
                "height": probe["height"],
                "codec": probe["codec"],
                "raw_osd_start_utc": spec.get("raw_osd_start_utc", ""),
                "is_read_only_verified": True,
            }
        )
        ingested_clips.append(stored)
        leaf_records.append(
            {
                "clip_id": stored["clip_id"],
                "camera_id": stored["camera_id"],
                "file_name": stored["file_name"],
                "sha256_hex": sha256_hex,
            }
        )

    merkle = RFC6962MerkleTree([r["sha256_hex"] for r in leaf_records])
    batch = repo.insert_merkle_batch(
        case_id=case_id,
        merkle_root_hex=merkle.root_hex,
        leaf_hashes=leaf_records,
        tree_levels=merkle.levels_hex,
    )

    proofs: dict[str, list[dict[str, str]]] = {
        rec["clip_id"]: merkle.generate_inclusion_proof(idx)
        for idx, rec in enumerate(leaf_records)
    }

    repo.update_case_status(case_id, "INGESTED")
    repo.append_audit_event(
        case_id=case_id,
        fir_number=fir_number,
        actor_user_id=actor_user_id,
        actor_badge_id=actor_badge_id,
        actor_role=actor_role,
        action_type="STAGE1_INGEST_MERKLE_LOCKED",
        target_entity_type="merkle_batch",
        target_entity_id=batch["batch_id"],
        payload={
            "clip_count": len(ingested_clips),
            "merkle_root_hex": merkle.root_hex,
            "rfc_standard": "RFC-6962",
        },
    )

    return {
        "batch_id": batch["batch_id"],
        "merkle_root_hex": merkle.root_hex,
        "clips": ingested_clips,
        "inclusion_proofs": proofs,
    }
