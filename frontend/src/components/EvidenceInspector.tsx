import React, { useEffect, useState } from "react";
import {
  Check,
  Clock,
  Copy,
  Eye,
  EyeOff,
  FileSearch,
  Fingerprint,
  RotateCcw,
  ScanSearch,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { forensicApi } from "../api/client";
import type { CandidateLead, ForensicCase } from "../types/forensic";
import { ConfidenceMeter, SectionHeader, ToolChip } from "./agent/primitives";

interface EvidenceInspectorProps {
  activeCase: ForensicCase;
  lead: CandidateLead | null;
  showBoundingBoxes: boolean;
  onToggleBoundingBoxes: () => void;
}

export const EvidenceInspector: React.FC<EvidenceInspectorProps> = ({
  activeCase,
  lead,
  showBoundingBoxes,
  onToggleBoundingBoxes,
}) => {
  const [frameUrl, setFrameUrl] = useState<string>("");
  const [refPhotoUrl, setRefPhotoUrl] = useState<string>("");
  const [zoom, setZoom] = useState<number>(1);
  const [copiedHash, setCopiedHash] = useState<boolean>(false);

  useEffect(() => {
    let active = true;
    let prevUrl = "";
    if (!lead) {
      setFrameUrl("");
      return;
    }
    const targetPath =
      showBoundingBoxes && lead.annotated_frame_path
        ? lead.annotated_frame_path
        : lead.raw_frame_path;

    forensicApi.fetchProtectedImageUrl(activeCase.case_id, targetPath).then((url) => {
      if (!active) {
        if (url) URL.revokeObjectURL(url);
        return;
      }
      prevUrl = url;
      setFrameUrl(url);
    });

    return () => {
      active = false;
      if (prevUrl) URL.revokeObjectURL(prevUrl);
    };
  }, [activeCase.case_id, lead, showBoundingBoxes]);

  useEffect(() => {
    let active = true;
    let prevUrl = "";
    if (!activeCase.suspect_photo_path) return;
    forensicApi
      .fetchProtectedImageUrl(activeCase.case_id, activeCase.suspect_photo_path)
      .then((url) => {
        if (!active) {
          if (url) URL.revokeObjectURL(url);
          return;
        }
        prevUrl = url;
        setRefPhotoUrl(url);
      });
    return () => {
      active = false;
      if (prevUrl) URL.revokeObjectURL(prevUrl);
    };
  }, [activeCase.case_id, activeCase.suspect_photo_path]);

  if (!lead) {
    return (
      <div className="agent-card flex h-80 flex-col items-center justify-center gap-2 p-6 text-center">
        <FileSearch className="h-6 w-6 text-ink2" />
        <p className="max-w-sm text-[12px] text-ink1">
          Select a candidate lead from the queue to inspect the raw uncropped frame, score
          breakdown, and cryptographic digest.
        </p>
      </div>
    );
  }

  const handleCopyHash = async () => {
    const digest = lead.clip_sha256 || lead.raw_frame_sha256;
    if (!digest) return;
    await navigator.clipboard.writeText(digest).catch(() => undefined);
    setCopiedHash(true);
    setTimeout(() => setCopiedHash(false), 1800);
  };

  const driftSign = lead.offset_applied_sec >= 0 ? "+" : "";

  return (
    <div className="agent-card overflow-hidden">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-black/20 px-3 py-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span className="font-forensic-mono text-[12px] font-bold text-ink0">
            {lead.camera_id}
          </span>
          <span className="truncate text-[12px] text-ink1">{lead.camera_name}</span>
          <span className={`agent-pill ${showBoundingBoxes ? "agent-pill-agent" : ""}`}>
            <ScanSearch className="h-3 w-3" />
            {showBoundingBoxes ? "Overlay · boxes on" : "Raw uncropped frame"}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleBoundingBoxes}
            className="agent-btn-ghost !py-1.5"
            title="Toggle bounding boxes (B)"
          >
            {showBoundingBoxes ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
            <span>Boxes</span>
            <kbd className="agent-kbd">B</kbd>
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(2.5, Number((z + 0.25).toFixed(2))))}
            className="agent-btn-ghost !px-2 !py-1.5"
            title="Zoom in"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(1, Number((z - 0.25).toFixed(2))))}
            className="agent-btn-ghost !px-2 !py-1.5"
            title="Zoom out"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setZoom(1)}
            className="agent-btn-ghost !px-2 !py-1.5"
            title="Reset zoom"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Frame + context cards */}
      <div className="grid grid-cols-1 gap-3 p-3 lg:grid-cols-12">
        <div className="agent-inset overflow-auto lg:col-span-8">
          <div className="flex min-h-[260px] items-center justify-center p-2">
            {frameUrl ? (
              <img
                src={frameUrl}
                alt={`Evidence frame from ${lead.camera_id}`}
                style={{ transform: `scale(${zoom})`, transformOrigin: "center center" }}
                className="max-h-[340px] w-auto rounded-md object-contain transition-transform duration-150"
              />
            ) : (
              <span className="flex items-center gap-2 text-[12px] text-ink2">
                Loading raw frame<span className="agent-caret" />
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-col gap-2.5 lg:col-span-4">
          {/* Suspect reference context card */}
          <div className="agent-inset p-2.5">
            <SectionHeader icon={FileSearch} title="Suspect reference" />
            {refPhotoUrl ? (
              <img
                src={refPhotoUrl}
                alt="Suspect reference"
                className="mx-auto max-h-[150px] w-auto rounded-md border border-white/10 object-contain"
              />
            ) : (
              <div className="flex h-24 items-center justify-center text-[11px] text-ink2">
                No reference photo
              </div>
            )}
            <div
              className="font-forensic-mono mt-1.5 truncate text-center text-[10px] text-ink2"
              title={activeCase.suspect_photo_sha256}
            >
              sha256 {activeCase.suspect_photo_sha256?.slice(0, 20) ?? "—"}…
            </div>
          </div>

          {/* Score breakdown context card */}
          <div className="agent-inset p-2.5">
            <SectionHeader icon={ScanSearch} title="Fusion trace" />
            <dl className="space-y-1.5 text-[12px]">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-ink1">ArcFace · face</dt>
                <dd className="font-forensic-mono font-semibold text-ink0">
                  {lead.face_score.toFixed(4)}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-ink1">OpenCLIP · body</dt>
                <dd className="font-forensic-mono font-semibold text-ink0">
                  {lead.body_score.toFixed(4)}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-ink1">Tamil→EN · text</dt>
                <dd className="font-forensic-mono font-semibold text-ink0">
                  {lead.text_score.toFixed(4)}
                </dd>
              </div>
              {lead.handoff && (
                <div className="flex items-center justify-between gap-2 border-t border-white/10 pt-1.5">
                  <dt className="text-ink1">Vehicle handoff</dt>
                  <dd className="font-forensic-mono font-semibold text-agentSoft">
                    {lead.handoff.handoff_confidence.toFixed(3)} · {lead.handoff.plate_validated}
                  </dd>
                </div>
              )}
              <div className="border-t border-white/10 pt-1.5">
                <div className="mb-1 flex items-center justify-between">
                  <dt className="font-semibold text-ink0">Fused</dt>
                  <span className="agent-pill agent-pill-agent !py-0.5">gate 0.90</span>
                </div>
                <ConfidenceMeter value={lead.fused_confidence} threshold={0.9} />
              </div>
            </dl>
          </div>
        </div>
      </div>

      {/* Clock + hash strip */}
      <div className="grid grid-cols-1 gap-2 border-t border-white/10 bg-black/20 px-3 py-2.5 md:grid-cols-2">
        <div className="flex items-start gap-2">
          <Clock className="mt-0.5 h-4 w-4 shrink-0 text-info" />
          <div className="min-w-0 text-[11px]">
            <div className="font-semibold text-ink0">Clock calibration · bit-preserving</div>
            <div className="font-forensic-mono truncate text-ink1">
              OSD {lead.raw_osd_ts || "N/A"}
            </div>
            <div className="font-forensic-mono text-ink0">
              IST {lead.calibrated_ist_ts || "pending"}{" "}
              <span className="agent-pill agent-pill-hold ml-1 !py-0">
                Δ {driftSign}
                {lead.offset_applied_sec.toFixed(1)}s
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-start gap-2">
            <Fingerprint className="mt-0.5 h-4 w-4 shrink-0 text-signal" />
            <div className="min-w-0 text-[11px]">
              <div className="flex flex-wrap items-center gap-1.5 font-semibold text-ink0">
                <span>Clip SHA-256</span>
                <span className="agent-pill agent-pill-signal !py-0">verified</span>
              </div>
              <div
                className="font-forensic-mono truncate text-ink1"
                title={lead.clip_sha256 || lead.raw_frame_sha256}
              >
                {lead.clip_sha256 || lead.raw_frame_sha256}
              </div>
              <div className="mt-1 flex flex-wrap gap-1">
                <ToolChip label="sha256-verify" detail="read-only" />
              </div>
            </div>
          </div>
          <button type="button" onClick={handleCopyHash} className="agent-btn-ghost shrink-0 !py-1.5">
            {copiedHash ? (
              <Check className="h-3 w-3 text-signal" />
            ) : (
              <Copy className="h-3 w-3" />
            )}
            <span>{copiedHash ? "Copied" : "Copy"}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
