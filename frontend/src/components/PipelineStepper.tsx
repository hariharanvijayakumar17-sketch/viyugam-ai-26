import React, { useState } from "react";
import { Bot, ChevronDown, ListTree, Wrench } from "lucide-react";
import type { PipelineStageState } from "../types/forensic";
import { ConfidenceMeter, StageIcon, StatusDot, ThinkingTrace, ToolChip } from "./agent/primitives";

interface PipelineStepperProps {
  stages: PipelineStageState[];
  overallStatus?: string;
}

/** Agent tool mapping per pipeline stage (tool-chip language). */
const STAGE_TOOLS: Record<number, Array<{ label: string; detail: string }>> = {
  1: [
    { label: "rfc6962-merkle", detail: "SHA-256 ×N" },
    { label: "ffprobe", detail: "metadata" },
  ],
  2: [
    { label: "yolo-detect", detail: "1–2 FPS" },
    { label: "keyframe-triage", detail: "swap RT-DETR" },
  ],
  3: [
    { label: "bytetrack", detail: "IoU ×2" },
    { label: "sharpness-rank", detail: "Laplacian" },
  ],
  4: [
    { label: "arcface", detail: "quality-gated" },
    { label: "openclip-b32", detail: "body" },
    { label: "ta→en", detail: "offline NMT" },
  ],
  5: [
    { label: "handoff-solver", detail: "≤30s dwell" },
    { label: "anpr+fastag", detail: "plate join" },
  ],
  6: [
    { label: "ransac-1d", detail: "Huber LS" },
    { label: "hmac-sidecar", detail: "bit-preserving" },
  ],
  7: [
    { label: "gis-route", detail: "GeoJSON" },
    { label: "ist-timeline", detail: "UTC+5:30" },
  ],
  8: [
    { label: "dossier-pdf", detail: "BSA s.63(4)" },
    { label: "dossier-json", detail: "self-contained" },
  ],
};

/**
 * Agent Run trace: the 8-stage pipeline rendered as an agentic task-row +
 * thinking-trace timeline with per-stage tool chips.
 */
export const PipelineStepper: React.FC<PipelineStepperProps> = ({ stages, overallStatus }) => {
  const [expanded, setExpanded] = useState(false);
  if (!stages.length) return null;

  const done = stages.filter((s) => s.status === "COMPLETED").length;
  const failed = stages.filter((s) => s.status === "FAILED").length;
  const running = stages.find((s) => s.status === "RUNNING");
  const totalMs = stages.reduce((acc, s) => acc + (s.elapsed_ms || 0), 0);

  return (
    <div className="agent-card mx-3 mt-3 overflow-hidden !shadow-none">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="flex w-full flex-wrap items-center gap-2.5 px-3.5 py-2.5 text-left hover:bg-white/[0.02]"
      >
        <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-agent/50 bg-agent/15">
          <Bot className="h-4 w-4 text-agentSoft" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[12px] font-bold text-ink0">
            Agent Run · 8-Stage Forensic Pipeline{" "}
            <span className="font-forensic-mono font-medium text-ink2">
              {done}/{stages.length} stages
            </span>
          </span>
          <span className="block truncate text-[11px] text-ink1">
            {failed > 0
              ? `${failed} stage${failed > 1 ? "s" : ""} failed — officer review required`
              : running
              ? `Working · ${running.label}…`
              : overallStatus === "COMPLETED"
              ? "Run complete — leads queued for officer gate"
              : "Run status: " + (overallStatus || "UNKNOWN")}
          </span>
        </span>
        <span className="font-forensic-mono text-[11px] text-ink2">
          {(totalMs / 1000).toFixed(1)}s
        </span>
        <span className="hidden w-36 sm:block" title="Stage completion">
          <ConfidenceMeter value={stages.length ? done / stages.length : 0} threshold={1} showValue={false} />
        </span>
        <ChevronDown
          className={`h-4 w-4 text-ink2 transition-transform ${expanded ? "rotate-180" : ""}`}
        />
      </button>

      {/* Collapsed task-row strip */}
      {!expanded && (
        <div className="flex items-center gap-1.5 overflow-x-auto border-t border-white/10 px-3.5 py-2">
          {stages.map((st) => (
            <span
              key={st.stage_num}
              title={`S${st.stage_num} ${st.label} — ${st.status}${st.elapsed_ms ? ` (${st.elapsed_ms.toFixed(0)} ms)` : ""}`}
              className={`flex shrink-0 items-center gap-1.5 rounded-md border px-2 py-1 text-[10px] font-semibold ${
                st.status === "COMPLETED"
                  ? "border-signal/30 bg-signal/10 text-signal"
                  : st.status === "FAILED"
                  ? "border-reject/30 bg-reject/10 text-reject"
                  : st.status === "RUNNING"
                  ? "border-agent/40 bg-agent/10 text-agentSoft"
                  : "border-white/10 bg-black/30 text-ink2"
              }`}
            >
              <StatusDot
                status={
                  st.status === "COMPLETED"
                    ? "COMPLETED"
                    : st.status === "FAILED"
                    ? "FAILED"
                    : st.status === "RUNNING"
                    ? "RUNNING"
                    : "PENDING"
                }
                pulse
              />
              S{st.stage_num} {st.label}
            </span>
          ))}
        </div>
      )}

      {/* Expanded thinking traces */}
      {expanded && (
        <div className="agent-fade-up space-y-2 border-t border-white/10 p-3">
          <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-widest text-ink2">
            <ListTree className="h-3.5 w-3.5" />
            <span>Thinking trace · expandable steps</span>
          </div>
          {stages.map((st) => (
            <ThinkingTrace
              key={st.stage_num}
              title={`Stage ${st.stage_num} — ${st.label}`}
              subtitle={st.detail || st.status}
              elapsed={st.elapsed_ms > 0 ? `${st.elapsed_ms.toFixed(0)} ms` : st.status}
              status={
                st.status === "COMPLETED"
                  ? "COMPLETED"
                  : st.status === "FAILED"
                  ? "FAILED"
                  : st.status === "RUNNING"
                  ? "RUNNING"
                  : "PENDING"
              }
              defaultOpen={st.status === "FAILED" || st.status === "RUNNING"}
            >
              <div className="space-y-2">
                <div className="flex items-start gap-2">
                  <StageIcon status={st.status} />
                  <p className="flex-1 leading-relaxed">
                    {st.detail || "No agent notes recorded for this stage."}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <Wrench className="h-3 w-3 text-ink2" />
                  {(STAGE_TOOLS[st.stage_num] ?? []).map((t) => (
                    <ToolChip key={t.label} label={t.label} detail={t.detail} />
                  ))}
                </div>
              </div>
            </ThinkingTrace>
          ))}
        </div>
      )}
    </div>
  );
};
