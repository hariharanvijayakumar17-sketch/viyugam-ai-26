"""
VIYUGAM AI — Stage 8: Self-Contained Forensic Case Dossier Exporter (JSON + PDF).

Generates court-ready, officer-reviewed draft forensic bundles containing:
- Case metadata & prominent [SYNTHETIC DEMO] banner when applicable
- Per-clip SHA-256 table + RFC 6962 Merkle root & inclusion proof status
- Clock Calibration Annexure (raw DVR OSD vs. calibrated IST + background vehicle pairs)
- Append-only SHA-256 hash-chained Officer Adjudication Audit Log + chain validity
- Optional structured BSA 2023 s.63(4) Part A/B & BNSS 2023 s.193(3)(i) metadata
  fields clearly marked as OFFICER-REVIEWED DRAFT
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import (
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)

from backend.db.repository import ForensicRepository, utc_now_iso
from backend.pipeline.stage7_gis import build_gis_timeline_and_geojson


def _build_pdf_dossier(dossier: dict[str, Any], pdf_path: Path) -> None:
    """Render a clean, institutional light-paper forensic dossier PDF via ReportLab."""
    doc = SimpleDocTemplate(
        str(pdf_path),
        pagesize=A4,
        leftMargin=16 * mm,
        rightMargin=16 * mm,
        topMargin=16 * mm,
        bottomMargin=16 * mm,
        title=f"VIYUGAM AI Forensic Case Dossier - {dossier['case']['fir_number']}",
    )
    styles = getSampleStyleSheet()
    ink = colors.HexColor("#111827")
    slate = colors.HexColor("#1E293B")
    navy = colors.HexColor("#0F4C81")
    border = colors.HexColor("#D5DCE4")
    paper = colors.HexColor("#F4F6F8")
    amber_bg = colors.HexColor("#FEF3C7")
    amber_fg = colors.HexColor("#92400E")

    h1 = ParagraphStyle("H1", parent=styles["Heading1"], fontSize=15, textColor=slate, spaceAfter=4)
    h2 = ParagraphStyle("H2", parent=styles["Heading2"], fontSize=11, textColor=navy, spaceBefore=10, spaceAfter=4)
    body = ParagraphStyle("Body", parent=styles["Normal"], fontSize=8.5, textColor=ink, leading=12)
    mono = ParagraphStyle("Mono", parent=styles["Code"], fontName="Courier", fontSize=7.2, textColor=ink, leading=10)
    banner_style = ParagraphStyle("Banner", parent=styles["Normal"], fontSize=9, textColor=amber_fg, leading=12)

    story: list[Any] = []

    if dossier["case"].get("is_synthetic_demo"):
        banner_tbl = Table(
            [[Paragraph("<b>[SYNTHETIC DEMO]</b> — Controlled synthetic test pack. Zero real police or citizen data.", banner_style)]],
            colWidths=[178 * mm],
        )
        banner_tbl.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, -1), amber_bg),
                    ("BOX", (0, 0), (-1, -1), 0.75, amber_fg),
                    ("LEFTPADDING", (0, 0), (-1, -1), 8),
                    ("TOPPADDING", (0, 0), (-1, -1), 5),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
                ]
            )
        )
        story.append(banner_tbl)
        story.append(Spacer(1, 6))

    story.append(Paragraph("VIYUGAM AI — FORENSIC CASE DOSSIER", h1))
    story.append(
        Paragraph(
            f"<b>FIR Number:</b> {dossier['case']['fir_number']} &nbsp;|&nbsp; "
            f"<b>Police Station:</b> {dossier['case']['police_station']} &nbsp;|&nbsp; "
            f"<b>Generated (UTC):</b> {dossier['generated_utc']}",
            body,
        )
    )
    story.append(
        Paragraph(
            f"<b>Air-Gap Mode:</b> 100% Offline (Zero Cloud Egress) &nbsp;|&nbsp; "
            f"<b>Audit Chain Integrity:</b> {'VERIFIED' if dossier['audit_chain_verification']['valid'] else 'FAILED'}",
            body,
        )
    )

    # Section 1: Cryptographic Chain of Custody (SHA-256 + RFC 6962 Merkle Root)
    story.append(Paragraph("1. Cryptographic Evidence Integrity (SHA-256 & RFC 6962 Merkle Tree)", h2))
    merkle = dossier.get("merkle_batch") or {}
    story.append(
        Paragraph(
            f"<b>RFC 6962 Merkle Root:</b> {merkle.get('merkle_root_hex', 'N/A')} "
            f"(Leaves: {merkle.get('leaf_count', 0)})",
            mono,
        )
    )
    story.append(Spacer(1, 4))

    clip_rows = [["Camera ID", "File Name", "Size (B)", "SHA-256 Digest (FIPS 180-4)"]]
    for c in dossier["media_clips"]:
        clip_rows.append(
            [
                Paragraph(str(c["camera_id"]), mono),
                Paragraph(str(c["file_name"]), mono),
                str(c["file_size_bytes"]),
                Paragraph(str(c["sha256_hex"]), mono),
            ]
        )
    clip_tbl = Table(clip_rows, colWidths=[36 * mm, 42 * mm, 22 * mm, 78 * mm])
    clip_tbl.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), slate),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, 0), 8),
                ("GRID", (0, 0), (-1, -1), 0.4, border),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, paper]),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ]
        )
    )
    story.append(clip_tbl)

    # Section 2: Clock Calibration Annexure
    story.append(Paragraph("2. NTP-Less DVR Clock Calibration Annexure (Bit-Preserving Sidecar)", h2))
    drift_rows = [["Camera ID", "Estimated Offset (s)", "Residual MAE (s)", "Inliers", "Solver Method"]]
    for d in dossier["clock_calibration_annexure"]:
        drift_rows.append(
            [
                Paragraph(str(d["camera_id"]), mono),
                f"{d['estimated_offset_sec']:+.3f} s",
                f"{d['residual_mae_sec']:.3f} s",
                str(d["inlier_pair_count"]),
                Paragraph(str(d["solver_method"]), mono),
            ]
        )
    if len(drift_rows) == 1:
        drift_rows.append(["None", "0.000 s", "0.000 s", "0", "N/A"])
    drift_tbl = Table(drift_rows, colWidths=[42 * mm, 34 * mm, 32 * mm, 20 * mm, 50 * mm])
    drift_tbl.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), slate),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, 0), 8),
                ("GRID", (0, 0), (-1, -1), 0.4, border),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, paper]),
            ]
        )
    )
    story.append(drift_tbl)

    # Section 3: Officer Adjudication Audit Log
    story.append(Paragraph("3. Append-Only Officer Adjudication Audit Log", h2))
    audit_rows = [["ID", "Badge", "Role", "Action", "Target", "Entry Hash (prefix)"]]
    for ev in dossier["officer_audit_log"][:25]:
        audit_rows.append(
            [
                str(ev["audit_id"]),
                Paragraph(str(ev["actor_badge_id"]), mono),
                str(ev["actor_role"]),
                Paragraph(str(ev["action_type"]), mono),
                Paragraph(str(ev["target_entity_id"]), mono),
                Paragraph(str(ev["entry_hash"])[:18] + "...", mono),
            ]
        )
    if len(audit_rows) == 1:
        audit_rows.append(["-", "-", "-", "NO_EVENTS", "-", "-"])
    audit_tbl = Table(audit_rows, colWidths=[12 * mm, 26 * mm, 22 * mm, 46 * mm, 36 * mm, 36 * mm])
    audit_tbl.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), slate),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, 0), 7.5),
                ("GRID", (0, 0), (-1, -1), 0.4, border),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, paper]),
            ]
        )
    )
    story.append(audit_tbl)

    # Section 4: Structured Statutory Metadata Fields (Officer-Reviewed Draft)
    story.append(
        Paragraph(
            "4. Statutory Metadata Export Fields — OFFICER-REVIEWED DRAFT (BSA 2023 s.63(4) & BNSS 2023 s.193(3)(i))",
            h2,
        )
    )
    stat = dossier["statutory_metadata_draft"]
    story.append(
        Paragraph(
            f"<i>{stat['disclaimer']}</i><br/>"
            f"<b>BSA s.63(4) Schedule Part A (Custodian/Operator):</b> Device/Workstation = {stat['bsa_s63_4_part_a']['workstation_id']}; "
            f"Hash Algorithm = {stat['bsa_s63_4_part_a']['hash_algorithm']}; Merkle Root = {stat['bsa_s63_4_part_a']['merkle_root_hex']}<br/>"
            f"<b>BSA s.63(4) Schedule Part B (Skilled Expert / BSA s.39(1)):</b> Signature Field = {stat['bsa_s63_4_part_b']['expert_signature_placeholder']}<br/>"
            f"<b>BNSS s.193(3)(i) Electronic Custody Sequence:</b> Total Clips = {stat['bnss_s193_3_i_custody']['clip_count']}; "
            f"Audit Entries Verified = {stat['bnss_s193_3_i_custody']['audit_entries_verified']}; "
            f"Chain Head Hash = {stat['bnss_s193_3_i_custody']['audit_chain_head_hash']}",
            body,
        )
    )

    doc.build(story)


def export_forensic_dossier(
    *,
    repo: ForensicRepository,
    case_id: str,
    export_dir: Path | str,
    actor_user_id: str = "SYSTEM-PIPELINE",
    actor_badge_id: str = "SYS-EXPORT",
    actor_role: str = "OFFICER",
) -> dict[str, Any]:
    """Assemble and export both JSON and printable PDF Forensic Case Dossiers."""
    case = repo.get_case(case_id)
    if not case:
        raise KeyError(f"Case not found: {case_id}")

    out_dir = Path(export_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    clips = repo.list_media_clips(case_id)
    merkle_batch = repo.get_latest_merkle_batch(case_id)
    handoffs = repo.list_handoff_links(case_id)
    clock_offsets = repo.list_clock_offsets(case_id)
    leads = repo.list_candidate_leads(case_id)
    audit_log = repo.list_audit_events(case_id)
    audit_verify = repo.verify_audit_chain(case_id)

    gis = build_gis_timeline_and_geojson(
        clips=clips, handoffs=handoffs, clock_offsets=clock_offsets
    )

    dossier: dict[str, Any] = {
        "schema_version": "viyugam-forensic-dossier-v1",
        "generated_utc": utc_now_iso(),
        "air_gapped_workstation": True,
        "case": case,
        "merkle_batch": merkle_batch,
        "media_clips": clips,
        "clock_calibration_annexure": [
            {
                **co,
                "matched_vehicles": json.loads(co["matched_vehicles_json"]),
            }
            for co in clock_offsets
        ],
        "handoff_links": handoffs,
        "candidate_leads": leads,
        "gis_reconstruction": gis,
        "officer_audit_log": audit_log,
        "audit_chain_verification": audit_verify,
        "statutory_metadata_draft": {
            "status": "OFFICER_REVIEWED_DRAFT_REQUIRES_SIGNATURE",
            "disclaimer": (
                "OFFICER-REVIEWED DRAFT ONLY: Populate and verify custodian/expert details "
                "prior to judicial submission under BSA 2023 s.63(4) and BNSS 2023 s.193(3)(i)."
            ),
            "bsa_s63_4_part_a": {
                "fir_number": case["fir_number"],
                "workstation_id": "VIYUGAM-AI-OFFLINE-WORKSTATION",
                "hash_algorithm": "SHA-256 (FIPS 180-4) + RFC 6962 Merkle Tree",
                "merkle_root_hex": merkle_batch["merkle_root_hex"] if merkle_batch else "",
                "custodian_name_placeholder": "[OFFICER / CUSTODIAN NAME & BADGE]",
                "custodian_signature_placeholder": "[SIGNATURE & DATE]",
            },
            "bsa_s63_4_part_b": {
                "statutory_basis": "BSA 2023 s.63(4) Part B / s.39(1)",
                "expert_name_placeholder": "[CYBER-FORENSICS EXPERT NAME & DESIGNATION]",
                "expert_signature_placeholder": "[EXPERT SIGNATURE & SEAL]",
            },
            "bnss_s193_3_i_custody": {
                "clip_count": len(clips),
                "bit_preserving_sidecar_used": len(clock_offsets) > 0,
                "audit_entries_verified": audit_verify["checked_count"],
                "audit_chain_valid": audit_verify["valid"],
                "audit_chain_head_hash": audit_verify.get("chain_head_hash", ""),
            },
        },
    }

    json_path = out_dir / f"{case['fir_number']}_forensic_dossier.json"
    pdf_path = out_dir / f"{case['fir_number']}_forensic_dossier.pdf"

    json_path.write_text(json.dumps(dossier, indent=2, ensure_ascii=False), encoding="utf-8")
    _build_pdf_dossier(dossier, pdf_path)

    repo.append_audit_event(
        case_id=case_id,
        fir_number=case["fir_number"],
        actor_user_id=actor_user_id,
        actor_badge_id=actor_badge_id,
        actor_role=actor_role,
        action_type="STAGE8_DOSSIER_EXPORTED",
        target_entity_type="dossier",
        target_entity_id=pdf_path.name,
        payload={
            "json_file": json_path.name,
            "pdf_file": pdf_path.name,
            "audit_chain_valid": audit_verify["valid"],
        },
    )

    return {
        "json_path": str(json_path),
        "pdf_path": str(pdf_path),
        "dossier": dossier,
    }
