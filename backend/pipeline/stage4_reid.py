"""
VIYUGAM AI — Stage 4: Multimodal Re-Identification & Cross-Modal Retrieval.

Implements:
- Face Verification (`ArcFaceAdapter`): wraps `insightface` (SCRFD + ArcFace ONNX)
  with a strict blur (Laplacian variance), minimum pixel size, and yaw quality gate
  before computing cosine similarity.
- Body Appearance & Text-to-Image Retrieval (`OpenCLIPAdapter`): wraps `open_clip`
  (local ViT-B-32 weights) with clean plugin slots (`BodyReIDPluginSlot`) ready to
  mount `IRRA`, `TransReID`, or `CLIP-ReID` checkpoints on GPU hardware.
- Deterministic local CPU fallback embeddings so air-gapped tests run reproducibly
  even without downloaded neural weights.
- Weighted multimodal score fusion + calibrated confidence [0, 1] enforcing the
  mandatory < 0.90 officer review hold gate.
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import cv2
import numpy as np

from backend.config import HUMAN_GATE_THRESHOLD, ViyugamSettings, get_settings
from backend.db.repository import ForensicRepository
from backend.services.translator import OfflineQueryTranslator


def cosine_similarity(vec_a: np.ndarray, vec_b: np.ndarray) -> float:
    """Compute bounded cosine similarity mapped to [0.0, 1.0]."""
    norm_a = float(np.linalg.norm(vec_a))
    norm_b = float(np.linalg.norm(vec_b))
    if norm_a < 1e-8 or norm_b < 1e-8:
        return 0.0
    raw = float(np.dot(vec_a, vec_b) / (norm_a * norm_b))
    return float(np.clip((raw + 1.0) / 2.0 if raw < 0 else raw, 0.0, 1.0))


@dataclass(frozen=True)
class FaceQualityAssessment:
    passed: bool
    quality_score: float
    blur_laplacian: float
    min_dim_px: int
    estimated_yaw_deg: float
    rejection_reason: str = ""


class FaceQualityGate:
    """Gates low-resolution, motion-blurred, or extreme-yaw faces prior to ArcFace matching."""

    def __init__(
        self,
        *,
        min_face_px: int = 18,
        min_laplacian_var: float = 12.0,
        max_abs_yaw_deg: float = 42.0,
    ) -> None:
        self.min_face_px = min_face_px
        self.min_laplacian_var = min_laplacian_var
        self.max_abs_yaw_deg = max_abs_yaw_deg

    def evaluate(
        self, face_crop_bgr: np.ndarray, estimated_yaw_deg: float = 0.0
    ) -> FaceQualityAssessment:
        if face_crop_bgr.size == 0:
            return FaceQualityAssessment(False, 0.0, 0.0, 0, estimated_yaw_deg, "empty_crop")
        h, w = face_crop_bgr.shape[:2]
        min_dim = min(h, w)
        gray = cv2.cvtColor(face_crop_bgr, cv2.COLOR_BGR2GRAY)
        blur_var = float(cv2.Laplacian(gray, cv2.CV_64F).var())

        if min_dim < self.min_face_px:
            return FaceQualityAssessment(
                False, 0.1, blur_var, min_dim, estimated_yaw_deg, "below_min_resolution"
            )
        if blur_var < self.min_laplacian_var:
            return FaceQualityAssessment(
                False, 0.2, blur_var, min_dim, estimated_yaw_deg, "excessive_blur"
            )
        if abs(estimated_yaw_deg) > self.max_abs_yaw_deg:
            return FaceQualityAssessment(
                False, 0.25, blur_var, min_dim, estimated_yaw_deg, "extreme_yaw_pose"
            )

        size_factor = min(1.0, min_dim / 64.0)
        blur_factor = min(1.0, blur_var / 120.0)
        yaw_factor = max(0.0, 1.0 - abs(estimated_yaw_deg) / self.max_abs_yaw_deg)
        quality = round(0.45 * size_factor + 0.35 * blur_factor + 0.20 * yaw_factor, 4)
        return FaceQualityAssessment(True, quality, blur_var, min_dim, estimated_yaw_deg)


class ArcFaceAdapter:
    """
    Wraps InsightFace (SCRFD/RetinaFace + ArcFace ONNX) with deterministic
    offline face-patch fallback when InsightFace weights are absent.
    """

    def __init__(self, models_dir: Path | str | None = None) -> None:
        self.model_name = "insightface_arcface_fallback"
        self._app = None
        self.quality_gate = FaceQualityGate()
        if models_dir and (Path(models_dir) / "insightface").is_dir():
            try:
                from insightface.app import FaceAnalysis  # type: ignore

                app = FaceAnalysis(
                    name="buffalo_l",
                    root=str(Path(models_dir) / "insightface"),
                    providers=["CPUExecutionProvider"],
                )
                app.prepare(ctx_id=-1, det_size=(320, 320))
                self._app = app
                self.model_name = "insightface_buffalo_l_arcface_onnx"
            except Exception:
                self._app = None

    def extract_face_embedding(
        self, person_crop_bgr: np.ndarray
    ) -> tuple[np.ndarray | None, FaceQualityAssessment]:
        h, w = person_crop_bgr.shape[:2]
        # Head/face ROI is upper 32% of person bounding box
        head_crop = person_crop_bgr[: max(1, int(h * 0.36)), :]
        if self._app is not None:
            faces = self._app.get(person_crop_bgr)
            if faces:
                top_face = max(faces, key=lambda f: float(f.det_score))
                pose = getattr(top_face, "pose", None)
                yaw = float(pose[1]) if pose is not None and len(pose) > 1 else 0.0
                x1, y1, x2, y2 = [int(v) for v in top_face.bbox]
                crop = person_crop_bgr[max(0, y1) : max(1, y2), max(0, x1) : max(1, x2)]
                qa = self.quality_gate.evaluate(crop, estimated_yaw_deg=yaw)
                if not qa.passed:
                    return None, qa
                emb = np.asarray(top_face.normed_embedding, dtype=np.float32)
                return emb, qa

        # Deterministic offline face-patch descriptor (64-dim normalized)
        qa = self.quality_gate.evaluate(head_crop, estimated_yaw_deg=0.0)
        if not qa.passed:
            return None, qa
        resized = cv2.resize(head_crop, (32, 32), interpolation=cv2.INTER_AREA)
        hsv = cv2.cvtColor(resized, cv2.COLOR_BGR2HSV)
        h_hist = cv2.calcHist([hsv], [0], None, [16], [0, 180]).flatten()
        s_hist = cv2.calcHist([hsv], [1], None, [16], [0, 256]).flatten()
        v_hist = cv2.calcHist([hsv], [2], None, [16], [0, 256]).flatten()
        gray_small = cv2.resize(
            cv2.cvtColor(resized, cv2.COLOR_BGR2GRAY), (4, 4)
        ).flatten().astype(np.float32)
        vec = np.concatenate([h_hist, s_hist, v_hist, gray_small]).astype(np.float32)
        norm = float(np.linalg.norm(vec))
        if norm > 1e-8:
            vec /= norm
        return vec, qa


class BodyReIDPluginSlot:
    """
    Clean plugin slot structured to mount specialized GPU Re-ID checkpoints
    (`IRRA`, `TransReID`, or `CLIP-ReID`) without refactoring Stage 4.
    """

    SUPPORTED_PLUGINS = ("IRRA", "TransReID", "CLIP-ReID")

    def __init__(self, models_dir: Path | str | None = None) -> None:
        self.active_plugin: str | None = None
        self.checkpoint_path: Path | None = None
        if models_dir:
            base = Path(models_dir)
            for name in self.SUPPORTED_PLUGINS:
                candidate = base / f"{name.lower().replace('-', '_')}.onnx"
                if candidate.is_file():
                    self.active_plugin = name
                    self.checkpoint_path = candidate
                    break


class OpenCLIPAdapter:
    """
    Wraps `open_clip` (local ViT-B-32 weights) for unified body appearance and
    English text-to-image scoring, with deterministic color/attribute fallback.
    """

    COLOR_KEYWORDS: dict[str, tuple[tuple[int, int, int], tuple[int, int, int]]] = {
        # HSV bounds in OpenCV scale (H: 0..179, S: 0..255, V: 0..255)
        "blue": ((95, 60, 40), (132, 255, 255)),
        "navy": ((95, 60, 30), (135, 255, 200)),
        "ochre": ((14, 70, 80), (34, 255, 255)),
        "yellow": ((15, 70, 80), (38, 255, 255)),
        "red": ((0, 70, 50), (10, 255, 255)),
        "green": ((36, 50, 40), (85, 255, 255)),
        "white": ((0, 0, 195), (179, 45, 255)),
        "black": ((0, 0, 0), (179, 255, 55)),
    }

    def __init__(self, models_dir: Path | str | None = None) -> None:
        self.model_name = "openclip_vit_b_32_offline_fallback"
        self.plugin_slot = BodyReIDPluginSlot(models_dir)
        self._model = None
        self._preprocess = None
        self._tokenizer = None

        if models_dir:
            local_ckpt = Path(models_dir) / "open_clip_vit_b_32.bin"
            if local_ckpt.is_file():
                try:
                    import open_clip  # type: ignore

                    model, _, preprocess = open_clip.create_model_and_transforms(
                        "ViT-B-32", pretrained=str(local_ckpt)
                    )
                    model.eval()
                    self._model = model
                    self._preprocess = preprocess
                    self._tokenizer = open_clip.get_tokenizer("ViT-B-32")
                    self.model_name = "openclip_vit_b_32_local"
                except Exception:
                    self._model = None

    def extract_body_embedding(self, crop_bgr: np.ndarray) -> np.ndarray:
        if self._model is not None and self._preprocess is not None:
            import torch  # type: ignore
            from PIL import Image

            rgb = cv2.cvtColor(crop_bgr, cv2.COLOR_BGR2RGB)
            tensor = self._preprocess(Image.fromarray(rgb)).unsqueeze(0)
            with torch.no_grad():
                feats = self._model.encode_image(tensor)
                feats = feats / feats.norm(dim=-1, keepdim=True)
            return feats.squeeze(0).cpu().numpy().astype(np.float32)

        # Deterministic 3-stripe spatial HSV descriptor (upper/torso/lower body)
        resized = cv2.resize(crop_bgr, (48, 96), interpolation=cv2.INTER_AREA)
        hsv = cv2.cvtColor(resized, cv2.COLOR_BGR2HSV)
        stripes = [hsv[0:32, :, :], hsv[32:64, :, :], hsv[64:96, :, :]]
        parts: list[np.ndarray] = []
        for stripe in stripes:
            h_hist = cv2.calcHist([stripe], [0], None, [18], [0, 180]).flatten()
            s_hist = cv2.calcHist([stripe], [1], None, [8], [0, 256]).flatten()
            v_hist = cv2.calcHist([stripe], [2], None, [8], [0, 256]).flatten()
            parts.extend([h_hist, s_hist, v_hist])
        vec = np.concatenate(parts).astype(np.float32)
        norm = float(np.linalg.norm(vec))
        if norm > 1e-8:
            vec /= norm
        return vec

    def score_text_against_crop(self, crop_bgr: np.ndarray, query_en: str) -> float:
        """Compute text-to-image relevance [0.0, 1.0]."""
        if not query_en.strip():
            return 0.5
        if self._model is not None and self._tokenizer is not None:
            import torch  # type: ignore

            img_emb = self.extract_body_embedding(crop_bgr)
            tokens = self._tokenizer([query_en])
            with torch.no_grad():
                t_feats = self._model.encode_text(tokens)
                t_feats = t_feats / t_feats.norm(dim=-1, keepdim=True)
            txt_emb = t_feats.squeeze(0).cpu().numpy().astype(np.float32)
            # Rescale CLIP cosine (~0.18..0.38) to calibrated [0, 1]
            raw = float(np.dot(img_emb, txt_emb))
            return float(np.clip((raw - 0.15) / 0.25, 0.0, 1.0))

        # Deterministic color/attribute evidence match in HSV space
        q_lower = query_en.lower()
        hsv = cv2.cvtColor(crop_bgr, cv2.COLOR_BGR2HSV)
        total_px = float(max(1, hsv.shape[0] * hsv.shape[1]))
        matched_keywords = [k for k in self.COLOR_KEYWORDS if k in q_lower]
        if not matched_keywords:
            return 0.65

        hits = 0.0
        for kw in matched_keywords:
            lo, hi = self.COLOR_KEYWORDS[kw]
            mask = cv2.inRange(hsv, np.array(lo, dtype=np.uint8), np.array(hi, dtype=np.uint8))
            coverage = float(np.count_nonzero(mask)) / total_px
            if coverage >= 0.03:
                hits += min(1.0, 0.72 + coverage * 1.6)
        return round(float(np.clip(hits / len(matched_keywords), 0.0, 1.0)), 4)


def fuse_multimodal_scores(
    *,
    face_score: float,
    face_passed_gate: bool,
    body_score: float,
    text_score: float,
    handoff_score: float = 0.0,
) -> tuple[float, str]:
    """
    Fuse multimodal scores into a calibrated [0, 1] confidence and determine
    mandatory human verification gate status (< 0.90 -> HOLD_MANUAL_REVIEW).
    """
    if face_passed_gate:
        w_face, w_body, w_text = 0.45, 0.40, 0.15
    else:
        # When face fails quality gate (blur/yaw/size), never rely on noisy face score
        w_face, w_body, w_text = 0.0, 0.72, 0.28

    base = w_face * face_score + w_body * body_score + w_text * text_score
    if handoff_score > 0.0:
        fused = 0.85 * base + 0.15 * handoff_score
    else:
        fused = base
    fused = round(float(np.clip(fused, 0.0, 1.0)), 4)
    gate_status = "AUTO_HIGH" if fused >= HUMAN_GATE_THRESHOLD else "HOLD_MANUAL_REVIEW"
    return fused, gate_status


def _draw_annotated_frame(
    raw_frame_path: Path, bbox: list[float], label: str, out_path: Path
) -> str:
    frame = cv2.imread(str(raw_frame_path))
    if frame is None:
        return ""
    x1, y1, x2, y2 = [int(round(v)) for v in bbox]
    cv2.rectangle(frame, (x1, y1), (x2, y2), (129, 76, 15), 2)  # Institutional navy #0F4C81
    cv2.rectangle(frame, (x1, max(0, y1 - 20)), (min(frame.shape[1], x1 + 220), y1), (129, 76, 15), -1)
    cv2.putText(
        frame,
        label[:34],
        (x1 + 4, max(14, y1 - 6)),
        cv2.FONT_HERSHEY_SIMPLEX,
        0.42,
        (255, 255, 255),
        1,
        cv2.LINE_AA,
    )
    cv2.imwrite(str(out_path), frame)
    return str(out_path)


def run_stage4_reid(
    *,
    repo: ForensicRepository,
    case_id: str,
    suspect_photo_path: Path | str,
    query_tamil: str = "",
    query_english: str = "",
    tracklets: list[dict[str, Any]],
    output_dir: Path | str,
    settings: ViyugamSettings | None = None,
) -> dict[str, Any]:
    """
    Score all person tracklets against the reference photo + bilingual query,
    persist embeddings & candidate_leads, and enforce the < 0.90 officer gate.
    """
    cfg = settings or get_settings()
    out_dir = Path(output_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    translator = OfflineQueryTranslator(models_dir=cfg.models_dir)
    translation = translator.translate_to_english(
        query_tamil=query_tamil, query_english=query_english
    )
    repo.update_case_status(case_id, "RUNNING", translated_query_en=translation.translated_text)

    ref_img = cv2.imread(str(suspect_photo_path))
    if ref_img is None:
        raise FileNotFoundError(f"Suspect reference image unreadable: {suspect_photo_path}")

    arcface = ArcFaceAdapter(models_dir=cfg.models_dir)
    openclip = OpenCLIPAdapter(models_dir=cfg.models_dir)

    ref_face_emb, ref_face_qa = arcface.extract_face_embedding(ref_img)
    ref_body_emb = openclip.extract_body_embedding(ref_img)

    leads: list[dict[str, Any]] = []
    person_tracklets = [t for t in tracklets if t["entity_class"] == "person"]

    for trk in person_tracklets:
        crop_paths = (
            json.loads(trk["best_crop_paths_json"])
            if isinstance(trk.get("best_crop_paths_json"), str)
            else trk.get("best_crop_paths", [])
        )
        if not crop_paths:
            continue

        best_face = 0.0
        face_passed = False
        best_body = 0.0
        best_text = 0.0
        saved_face_emb: np.ndarray | None = None
        saved_face_qa = None
        saved_body_emb: np.ndarray | None = None

        for cp in crop_paths:
            crop = cv2.imread(cp)
            if crop is None:
                continue
            f_emb, f_qa = arcface.extract_face_embedding(crop)
            if f_emb is not None and ref_face_emb is not None and f_qa.passed:
                f_sim = cosine_similarity(ref_face_emb, f_emb)
                if f_sim >= best_face:
                    best_face = round(f_sim, 4)
                    face_passed = True
                    saved_face_emb = f_emb
                    saved_face_qa = f_qa

            b_emb = openclip.extract_body_embedding(crop)
            b_sim = cosine_similarity(ref_body_emb, b_emb)
            if b_sim >= best_body:
                best_body = round(b_sim, 4)
                saved_body_emb = b_emb

            t_sim = openclip.score_text_against_crop(crop, translation.translated_text)
            if t_sim > best_text:
                best_text = round(t_sim, 4)

        if saved_face_emb is not None and saved_face_qa is not None:
            repo.insert_embedding(
                {
                    "tracklet_id": trk["tracklet_id"],
                    "case_id": case_id,
                    "modality": "face_arcface",
                    "model_name": arcface.model_name,
                    "vector_dim": int(saved_face_emb.shape[0]),
                    "vector_blob": saved_face_emb.tobytes(),
                    "quality_score": saved_face_qa.quality_score,
                    "yaw_deg": saved_face_qa.estimated_yaw_deg,
                    "blur_laplacian": saved_face_qa.blur_laplacian,
                }
            )

        if saved_body_emb is not None:
            repo.insert_embedding(
                {
                    "tracklet_id": trk["tracklet_id"],
                    "case_id": case_id,
                    "modality": "body_openclip",
                    "model_name": openclip.model_name,
                    "vector_dim": int(saved_body_emb.shape[0]),
                    "vector_blob": saved_body_emb.tobytes(),
                    "quality_score": best_body,
                }
            )

        fused, gate_status = fuse_multimodal_scores(
            face_score=best_face,
            face_passed_gate=face_passed,
            body_score=best_body,
            text_score=best_text,
        )

        raw_frame_path = trk.get("_best_raw_frame_path", "")
        annotated_path = ""
        if raw_frame_path and Path(raw_frame_path).is_file() and trk.get("_best_bbox"):
            annotated_file = out_dir / f"{trk['tracklet_id']}_annotated.png"
            annotated_path = _draw_annotated_frame(
                Path(raw_frame_path),
                trk["_best_bbox"],
                f"CONF {fused:.3f} | {gate_status}",
                annotated_file,
            )

        lead = repo.insert_candidate_lead(
            {
                "case_id": case_id,
                "tracklet_id": trk["tracklet_id"],
                "clip_id": trk["clip_id"],
                "face_score": best_face,
                "body_score": best_body,
                "text_score": best_text,
                "handoff_score": 0.0,
                "fused_confidence": fused,
                "gate_status": gate_status,
                "raw_frame_path": raw_frame_path,
                "annotated_frame_path": annotated_path,
                "raw_frame_sha256": trk.get("_best_raw_frame_sha256", ""),
                "raw_osd_ts": trk.get("raw_osd_first_ts", ""),
            }
        )
        leads.append(lead)

    return {
        "translation": {
            "source_text": translation.source_text,
            "translated_text": translation.translated_text,
            "engine": translation.engine,
        },
        "ref_face_quality_passed": ref_face_qa.passed,
        "candidate_leads": leads,
        "held_for_manual_review": sum(
            1 for ld in leads if ld["gate_status"] == "HOLD_MANUAL_REVIEW"
        ),
    }
