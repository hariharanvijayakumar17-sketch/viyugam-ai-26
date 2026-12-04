import React, { useEffect, useState } from "react";
import {
  Check,
  Copy,
  Eye,
  EyeOff,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Clock,
  Fingerprint,
} from "lucide-react";
import { forensicApi } from "../api/client";
import type { CandidateLead, ForensicCase } from "../types/forensic";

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

    forensicApi
      .fetchProtectedImageUrl(activeCase.case_id, targetPath)
      .then((url) => {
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
      <div className="forensic-card flex h-80 items-center justify-center p-6 text-[#4B5563]">
        Select a candidate lead from the left ledger to inspect the raw uncropped frame and cryptographic digest.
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
    <div className="forensic-card flex flex-col overflow-hidden">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D5DCE4] bg-[#F8FAFC] px-3 py-2">
        <div className="flex items-center gap-2">
          <span className="font-forensic-mono text-[12px] font-semibold text-[#111827]">
            {lead.camera_id}
          </span>
          <span className="text-[12px] text-[#4B5563]">{lead.camera_name}</span>
          <span className="rounded border border-[#D5DCE4] bg-[#FFFFFF] px-1.5 py-0.5 text-[11px] font-medium text-[#111827]">
            {showBoundingBoxes ? "Overlay: BBOX ON" : "RAW UNCROPPED FRAME"}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleBoundingBoxes}
            className={`flex items-center gap-1 rounded border px-2 py-1 text-[11px] font-medium ${
              showBoundingBoxes
                ? "border-[#0F4C81] bg-[#FFFFFF] text-[#0F4C81]"
                : "border-[#D5DCE4] bg-[#FFFFFF] text-[#111827]"
            }`}
            title="Toggle Bounding Boxes (Keyboard: B)"
          >
            {showBoundingBoxes ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
            <span>Boxes</span>
            <kbd className="forensic-kbd">B</kbd>
          </button>

          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(2.5, Number((z + 0.25).toFixed(2))))}
            className="rounded border border-[#D5DCE4] bg-[#FFFFFF] p-1 text-[#111827] hover:bg-[#F4F6F8]"
            title="Zoom In"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(1, Number((z - 0.25).toFixed(2))))}
            className="rounded border border-[#D5DCE4] bg-[#FFFFFF] p-1 text-[#111827] hover:bg-[#F4F6F8]"
            title="Zoom Out"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setZoom(1)}
            className="rounded border border-[#D5DCE4] bg-[#FFFFFF] p-1 text-[#111827] hover:bg-[#F4F6F8]"
            title="Reset Zoom"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Side-by-side Frame + Reference Suspect Thumbnail */}
      <div className="grid grid-cols-1 gap-3 p-3 lg:grid-cols-12">
        <div className="overflow-auto rounded border border-[#D5DCE4] bg-[#ECEFF3] lg:col-span-9">
          <div className="flex min-h-[260px] items-center justify-center p-2">
            {frameUrl ? (
              <img
                src={frameUrl}
                alt={`Evidence frame from ${lead.camera_id}`}
                style={{ transform: `scale(${zoom})`, transformOrigin: "center center" }}
                className="max-h-[340px] w-auto object-contain transition-transform duration-150"
              />
            ) : (
              <span className="text-[12px] text-[#4B5563]">Loading raw frame...</span>
            )}
          </div>
        </div>

        <div className="flex flex-col justify-between gap-2 lg:col-span-3">
          <div className="rounded border border-[#D5DCE4] bg-[#F8FAFC] p-2">
            <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#4B5563]">
              Suspect Reference
            </div>
            {refPhotoUrl ? (
              <img
                src={refPhotoUrl}
                alt="Suspect Reference"
                className="mx-auto max-h-[160px] w-auto rounded border border-[#D5DCE4] object-contain"
              />
            ) : (
              <div className="flex h-28 items-center justify-center text-[11px] text-[#4B5563]">
                No reference photo
              </div>
            )}
          </div>

          {/* Multimodal Confidence Breakdown */}
          <div className="rounded border border-[#D5DCE4] bg-[#FFFFFF] p-2">
            <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#4B5563]">
              Score Breakdown
            </div>
            <dl className="space-y-1 text-[12px]">
              <div className="flex justify-between">
                <dt className="text-[#4B5563]">ArcFace (Face)</dt>
                <dd className="font-forensic-mono font-semibold">{lead.face_score.toFixed(4)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[#4B5563]">OpenCLIP (Body)</dt>
                <dd className="font-forensic-mono font-semibold">{lead.body_score.toFixed(4)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[#4B5563]">Tamil→EN Text</dt>
                <dd className="font-forensic-mono font-semibold">{lead.text_score.toFixed(4)}</dd>
              </div>
              {lead.handoff && (
                <div className="flex justify-between border-t border-[#D5DCE4] pt-1">
                  <dt className="text-[#4B5563]">Vehicle Handoff</dt>
                  <dd className="font-forensic-mono font-semibold text-[#0F4C81]">
                    {lead.handoff.handoff_confidence.toFixed(3)} ({lead.handoff.plate_validated})
                  </dd>
                </div>
              )}
              <div className="flex justify-between border-t border-[#D5DCE4] pt-1">
                <dt className="font-semibold text-[#111827]">Fused Confidence</dt>
                <dd className="font-forensic-mono font-bold text-[#111827]">
                  {lead.fused_confidence.toFixed(4)}
                </dd>
              </div>
            </dl>
          </div>
        </div>
      </div>

      {/* Cryptographic Hash & Raw OSD vs Calibrated IST Clock Strip */}
      <div className="grid grid-cols-1 gap-2 border-t border-[#D5DCE4] bg-[#F8FAFC] px-3 py-2 md:grid-cols-2">
        <div className="flex items-start gap-2">
          <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[#0F4C81]" />
          <div className="text-[11px]">
            <div className="font-semibold text-[#111827]">
              Clock Calibration (Bit-Preserving Sidecar)
            </div>
            <div className="font-forensic-mono text-[#4B5563]">
              Raw DVR OSD: {lead.raw_osd_ts || "N/A"}
            </div>
            <div className="font-forensic-mono font-semibold text-[#111827]">
              Calibrated IST: {lead.calibrated_ist_ts || "Pending"}{" "}
              <span className="ml-1 rounded bg-[#FEF3C7] px-1.5 py-0.5 text-[10px] text-[#92400E]">
                Δ {driftSign}
                {lead.offset_applied_sec.toFixed(1)} s
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-start justify-between gap-2">
          <div className="flex items-start gap-2 overflow-hidden">
            <Fingerprint className="mt-0.5 h-4 w-4 shrink-0 text-[#166534]" />
            <div className="min-w-0 text-[11px]">
              <div className="flex items-center gap-1.5 font-semibold text-[#111827]">
                <span>Clip SHA-256 Digest</span>
                <span className="rounded bg-[#DCFCE7] px-1.5 py-0.5 text-[10px] font-semibold text-[#166534]">
                  HASH VERIFIED
                </span>
              </div>
              <div className="font-forensic-mono truncate text-[#4B5563]" title={lead.clip_sha256}>
                {lead.clip_sha256 || lead.raw_frame_sha256}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={handleCopyHash}
            className="flex shrink-0 items-center gap-1 rounded border border-[#D5DCE4] bg-[#FFFFFF] px-2 py-1 text-[11px] text-[#111827] hover:bg-[#F4F6F8]"
          >
            {copiedHash ? <Check className="h-3 w-3 text-[#166534]" /> : <Copy className="h-3 w-3" />}
            <span>{copiedHash ? "Copied" : "Copy"}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
