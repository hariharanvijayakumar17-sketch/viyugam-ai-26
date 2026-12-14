import React, { useEffect, useState } from "react";
import {
  Car,
  Check,
  Clock,
  Copy,
  FileSearch,
  Fingerprint,
  ImageOff,
  Minus,
  Plus,
  RotateCcw,
  ScanSearch,
  UserRound,
} from "lucide-react";
import type { CandidateLead, ForensicCase } from "../types/forensic";
import { useProtectedImage } from "../hooks/useProtectedImage";
import { ConfidenceMeter, EmptyState, Skeleton } from "./agent/primitives";
import { useToast } from "./ui/Toast";
import { ScreenViewer } from "./beautiful/ScreenViewer";
import { LoadingState } from "./beautiful/LoadingState";

interface EvidenceInspectorProps {
  activeCase: ForensicCase;
  lead: CandidateLead | null;
  showBoundingBoxes: boolean;
  onToggleBoundingBoxes: () => void;
}

const ZOOM_MIN = 1;
const ZOOM_MAX = 3;

const ScoreRow: React.FC<{ label: string; engine: string; value: number }> = ({ label, engine, value }) => (
  <div>
    <div className="mb-1 flex items-baseline justify-between gap-2 text-sm">
      <span className="shrink-0 text-ink0">{label}</span>
      <span className="truncate text-xs text-ink2">{engine}</span>
    </div>
    <ConfidenceMeter value={value} threshold={1} tone="accent" label={`${label} score`} />
  </div>
);

export const EvidenceInspector: React.FC<EvidenceInspectorProps> = ({
  activeCase,
  lead,
  showBoundingBoxes,
  onToggleBoundingBoxes,
}) => {
  const toast = useToast();
  const [zoom, setZoom] = useState(1);
  const [copied, setCopied] = useState(false);

  const framePath = lead ? (showBoundingBoxes && lead.annotated_frame_path ? lead.annotated_frame_path : lead.raw_frame_path) : null;
  const frame = useProtectedImage(activeCase.case_id, framePath);
  const ref = useProtectedImage(activeCase.case_id, activeCase.suspect_photo_path);

  // Reset zoom when moving between leads.
  useEffect(() => setZoom(1), [lead?.lead_id]);

  if (!lead) {
    return (
      <div className="card flex min-h-[360px] items-center justify-center">
        <EmptyState
          icon={FileSearch}
          title="Select a lead to inspect"
          hint="The raw uncropped frame, score breakdown and cryptographic digest appear here."
        />
      </div>
    );
  }

  const digest = lead.clip_sha256 || lead.raw_frame_sha256;
  const handleCopyHash = async () => {
    if (!digest) return;
    try {
      await navigator.clipboard.writeText(digest);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      toast.show({ tone: "warn", title: "Couldn’t copy", description: "Clipboard access is blocked in this browser." });
    }
  };

  const driftSign = lead.offset_applied_sec >= 0 ? "+" : "";

  return (
    <article className="card overflow-hidden" aria-label={`Evidence for ${lead.camera_id}`}>
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-3.5 py-2.5">
        <div className="min-w-0">
          <h2 className="mono truncate text-[13px] font-medium text-ink">{lead.camera_id}</h2>
          <p className="truncate text-[12px] text-ink-3">{lead.camera_name}</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="seg" role="group" aria-label="Frame view">
            <button
              type="button"
              className="seg-item"
              aria-pressed={!showBoundingBoxes}
              onClick={() => showBoundingBoxes && onToggleBoundingBoxes()}
            >
              Raw
            </button>
            <button
              type="button"
              className="seg-item"
              aria-pressed={showBoundingBoxes}
              onClick={() => !showBoundingBoxes && onToggleBoundingBoxes()}
              title="Toggle detection overlay (B)"
            >
              <ScanSearch className="h-3.5 w-3.5" aria-hidden="true" />
              Overlay
            </button>
          </div>
          <div className="seg" role="group" aria-label="Zoom">
            <button
              type="button"
              className="seg-item w-7 px-0"
              onClick={() => setZoom((z) => Math.max(ZOOM_MIN, +(z - 0.25).toFixed(2)))}
              disabled={zoom <= ZOOM_MIN}
              aria-label="Zoom out"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              className="seg-item mono w-12 px-0 text-[11.5px]"
              onClick={() => setZoom(1)}
              aria-label="Reset zoom"
              title="Reset zoom"
            >
              {zoom === 1 ? `${Math.round(zoom * 100)}%` : <RotateCcw className="h-3.5 w-3.5" />}
            </button>
            <button
              type="button"
              className="seg-item w-7 px-0"
              onClick={() => setZoom((z) => Math.min(ZOOM_MAX, +(z + 0.25).toFixed(2)))}
              disabled={zoom >= ZOOM_MAX}
              aria-label="Zoom in"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Frame stage — beautifului.dev Agent Screen: hover → Open → full viewer */}
      <ScreenViewer
        className="aspect-video bg-black"
        disabled={!frame.url}
        openLabel="Open frame"
        title={lead.camera_id}
        badges={
          <>
            <span className={`badge ${showBoundingBoxes ? "badge-accent" : ""}`}>{showBoundingBoxes ? "Overlay" : "Raw · uncropped"}</span>
            <span className="mono hidden text-[11.5px] text-ink-3 sm:inline">{lead.calibrated_ist_ts || lead.raw_osd_ts}</span>
          </>
        }
        controls={
          <div className="seg" role="group" aria-label="Frame view">
            <button type="button" className="seg-item" aria-pressed={!showBoundingBoxes} onClick={() => showBoundingBoxes && onToggleBoundingBoxes()}>
              Raw
            </button>
            <button type="button" className="seg-item" aria-pressed={showBoundingBoxes} onClick={() => !showBoundingBoxes && onToggleBoundingBoxes()}>
              Overlay
            </button>
          </div>
        }
        media={
          frame.url ? (
            <img
              src={frame.url}
              alt={`${showBoundingBoxes ? "Annotated" : "Raw uncropped"} evidence frame from ${lead.camera_id}, full size`}
              className="mx-auto block h-auto max-h-[calc(100vh-150px)] w-auto max-w-full object-contain"
            />
          ) : null
        }
      >
        <div className="relative h-full w-full overflow-auto bg-grid">
          {frame.url ? (
            <img
              key={frame.url}
              src={frame.url}
              alt={`${showBoundingBoxes ? "Annotated" : "Raw uncropped"} evidence frame from ${lead.camera_id} at ${lead.calibrated_ist_ts || lead.raw_osd_ts}`}
              style={{ transform: `scale(${zoom})` }}
              className="animate-fade h-full w-full origin-center object-contain transition-transform duration-slow ease-out"
            />
          ) : frame.failed ? (
            <div className="flex h-full items-center justify-center">
              <EmptyState icon={ImageOff} title="Frame unavailable" hint="The evidence frame could not be loaded from the local store." />
            </div>
          ) : (
            <div className="flex h-full items-center justify-center">
              <LoadingState label="Loading frame" timer={false} />
            </div>
          )}
          {frame.loading && frame.url && (
            <div className="absolute left-3 top-3 rounded-full bg-black/60 px-2.5 py-1.5">
              <LoadingState label="Loading" timer={false} variant="Dots" />
            </div>
          )}
        </div>
      </ScreenViewer>

      {/* Context */}
      <div className="grid grid-cols-1 gap-px border-t border-line bg-line sm:grid-cols-[minmax(0,180px)_minmax(0,1fr)]">
        <div className="bg-surface p-4">
          <div className="eyebrow mb-2.5 flex items-center gap-1.5">
            <UserRound className="h-3.5 w-3.5" aria-hidden="true" />
            Reference
          </div>
          <div className="flex aspect-[3/4] max-h-[200px] items-center justify-center overflow-hidden rounded-control bg-inset shadow-hairline sm:max-h-none">
            {ref.url ? (
              <img src={ref.url} alt="Suspect reference photo" className="animate-fade h-full w-full object-contain" />
            ) : ref.failed || !activeCase.suspect_photo_path ? (
              <span className="px-3 text-center text-xs text-ink2">No reference photo</span>
            ) : (
              <Skeleton className="h-full w-full" />
            )}
          </div>
          <div className="mono mt-2 truncate text-2xs text-ink2" title={activeCase.suspect_photo_sha256}>
            sha256 {activeCase.suspect_photo_sha256?.slice(0, 16) ?? "—"}…
          </div>
        </div>

        <div className="bg-surface p-4">
          <div className="eyebrow mb-3 flex items-center gap-1.5">
            <ScanSearch className="h-3.5 w-3.5" aria-hidden="true" />
            Fusion trace
          </div>
          <div className="space-y-3">
            <ScoreRow label="Face" engine="ArcFace" value={lead.face_score} />
            <ScoreRow label="Body" engine="OpenCLIP B/32" value={lead.body_score} />
            <ScoreRow label="Text query" engine="Tamil → EN" value={lead.text_score} />
            {lead.handoff && <ScoreRow label="Vehicle handoff" engine={lead.handoff.plate_validated} value={lead.handoff.handoff_confidence} />}
          </div>
          <div className="mt-4 border-t border-line pt-3">
            <div className="mb-1.5 flex items-center justify-between text-sm">
              <span className="font-medium text-ink0">Fused confidence</span>
              <span className="text-xs text-ink2">gate 0.90</span>
            </div>
            <ConfidenceMeter value={lead.fused_confidence} threshold={0.9} size="md" />
          </div>
        </div>
      </div>

      {/* Provenance */}
      <div className="grid grid-cols-1 gap-px border-t border-line bg-line">
        <div className="flex items-start gap-3 bg-surface p-4">
          <Clock className="mt-0.5 h-4 w-4 shrink-0 text-info" aria-hidden="true" />
          <div className="min-w-0 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium text-ink0">Clock calibration</span>
              <span className="badge badge-warn h-5 px-2 text-2xs">
                Δ {driftSign}
                {lead.offset_applied_sec.toFixed(1)} s
              </span>
            </div>
            <dl className="mono mt-1.5 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-xs">
              <dt className="text-ink2">OSD</dt>
              <dd className="truncate text-ink1">{lead.raw_osd_ts || "n/a"}</dd>
              <dt className="text-ink2">IST</dt>
              <dd className="truncate text-ink0">{lead.calibrated_ist_ts || "pending"}</dd>
            </dl>
          </div>
        </div>
        <div className="flex items-start gap-3 bg-surface p-4">
          <Fingerprint className="mt-0.5 h-4 w-4 shrink-0 text-ok" aria-hidden="true" />
          <div className="min-w-0 flex-1 text-sm">
            <div className="flex items-center gap-2">
              <span className="font-medium text-ink0">Clip SHA-256</span>
              <span className="badge badge-ok h-5 px-2 text-2xs">verified</span>
            </div>
            <div className="mono mt-1.5 truncate text-xs text-ink1" title={digest}>
              {digest || "—"}
            </div>
          </div>
          <button
            type="button"
            onClick={handleCopyHash}
            disabled={!digest}
            className="btn btn-secondary btn-sm shrink-0"
            aria-label={copied ? "Digest copied" : "Copy SHA-256 digest"}
          >
            {copied ? <Check className="h-3.5 w-3.5 text-ok" /> : <Copy className="h-3.5 w-3.5" />}
            <span aria-live="polite">{copied ? "Copied" : "Copy"}</span>
          </button>
        </div>
      </div>

      {lead.handoff && (
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-line px-4 py-3 text-sm">
          <span className="flex items-center gap-2 font-medium text-ink0">
            <Car className="h-4 w-4 text-accentSoft" aria-hidden="true" />
            <span className="mono">{lead.handoff.plate_validated}</span>
          </span>
          <span className="text-ink2">
            {lead.handoff.fastag_plaza_name || "No FASTag match"}
            {lead.handoff.fastag_utc_ts && <span className="mono"> · {lead.handoff.fastag_utc_ts}</span>}
          </span>
          {Boolean(lead.handoff.speed_anomaly_flag) && (
            <span className="badge badge-danger">Speed anomaly · {lead.handoff.implied_speed_kmh.toFixed(0)} km/h</span>
          )}
        </div>
      )}
    </article>
  );
};
