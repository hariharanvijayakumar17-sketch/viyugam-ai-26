import React from "react";
import { ArrowRight, Bot, Wrench } from "lucide-react";
import type { PipelineStageState } from "../types/forensic";
import { StageIcon, StatusDot, ThinkingTrace, ToolChip, toAgentStatus } from "./agent/primitives";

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

function summarize(stages: PipelineStageState[], overallStatus?: string) {
  const done = stages.filter((s) => s.status === "COMPLETED").length;
  const failed = stages.filter((s) => s.status === "FAILED").length;
  const running = stages.find((s) => s.status === "RUNNING");
  const totalMs = stages.reduce((acc, s) => acc + (s.elapsed_ms || 0), 0);
  const message =
    failed > 0
      ? `${failed} stage${failed > 1 ? "s" : ""} failed. Officer review required.`
      : running
      ? `Working on ${running.label}…`
      : overallStatus === "COMPLETED"
      ? "Complete · leads queued for officer review"
      : `Run status: ${overallStatus || "unknown"}`;
  const status = failed ? "FAILED" : running ? "RUNNING" : done === stages.length ? "COMPLETED" : "PENDING";
  return { done, failed, running, totalMs, message, status: status as ReturnType<typeof toAgentStatus> };
}

function fmtMs(ms: number) {
  return ms >= 1000 ? `${(ms / 1000).toFixed(1)} s` : `${ms.toFixed(0)} ms`;
}

/** Compact run summary: one row of stage pills + link to the full trace. */
export const RunSummary: React.FC<{
  stages: PipelineStageState[];
  overallStatus?: string;
  onOpenTrace: () => void;
}> = ({ stages, overallStatus, onOpenTrace }) => {
  if (!stages.length) return null;
  const s = summarize(stages, overallStatus);
  return (
    <div className="card flex flex-col gap-3 p-3 sm:flex-row sm:items-center sm:gap-4">
      <div className="flex min-w-0 items-center gap-3 sm:w-[300px] sm:shrink-0">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-accent/30 bg-accent/10">
          <Bot className="h-4 w-4 text-accentSoft" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-sm font-medium">
            <StatusDot status={s.status} />
            Agent run
            <span className="mono text-xs text-ink2">
              {s.done}/{stages.length} · {fmtMs(s.totalMs)}
            </span>
          </div>
          <div className="truncate text-xs text-ink2">{s.message}</div>
        </div>
      </div>

      <ol className="flex min-w-0 flex-1 gap-1" aria-label="Pipeline stages">
        {stages.map((st) => (
          <li
            key={st.stage_num}
            className="group relative h-1.5 flex-1 overflow-hidden rounded-full bg-white/[0.07]"
            title={`S${st.stage_num} ${st.label} · ${st.status}${st.elapsed_ms ? ` · ${fmtMs(st.elapsed_ms)}` : ""}`}
          >
            <span className="sr-only">
              Stage {st.stage_num} {st.label}: {st.status.toLowerCase()}
            </span>
            <span
              className={`meter-fill absolute inset-0 rounded-full ${
                st.status === "COMPLETED"
                  ? "bg-ok"
                  : st.status === "FAILED"
                  ? "bg-danger"
                  : st.status === "RUNNING"
                  ? "bg-accent"
                  : "bg-transparent"
              }`}
              style={{ transform: `scaleX(${st.status === "PENDING" ? 0 : 1})`, transitionDelay: `${st.stage_num * 60}ms` }}
              aria-hidden="true"
            />
          </li>
        ))}
      </ol>

      <button type="button" onClick={onOpenTrace} className="btn btn-ghost btn-sm shrink-0 self-start sm:self-auto">
        View trace
        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </div>
  );
};

/** Full thinking trace: every stage as an expandable reasoning step. */
export const RunTrace: React.FC<{ stages: PipelineStageState[]; overallStatus?: string }> = ({
  stages,
  overallStatus,
}) => {
  const s = summarize(stages, overallStatus);
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {[
          { label: "Stages complete", value: `${s.done}/${stages.length}` },
          { label: "Wall time", value: fmtMs(s.totalMs) },
          { label: "Failed", value: String(s.failed), tone: s.failed ? "text-danger" : "text-ink0" },
          { label: "Status", value: overallStatus || "—" },
        ].map((k, i) => (
          <div key={k.label} className="card animate-enter p-4" style={{ "--i": i } as React.CSSProperties}>
            <div className="text-xs text-ink2">{k.label}</div>
            <div className={`mono mt-1 text-xl font-medium ${k.tone ?? "text-ink0"}`}>{k.value}</div>
          </div>
        ))}
      </div>

      <section className="card" aria-labelledby="trace-title">
        <div className="card-header">
          <div>
            <h2 id="trace-title" className="text-sm font-semibold">
              Thinking trace
            </h2>
            <p className="text-xs text-ink2">{s.message}</p>
          </div>
          <StageIcon status={s.status} />
        </div>
        <div className="p-3 sm:p-4">
          {stages.map((st, i) => (
            <div key={st.stage_num} className="animate-enter" style={{ "--i": i } as React.CSSProperties}>
              <ThinkingTrace
                index={st.stage_num}
                title={st.label}
                subtitle={st.detail || st.status.toLowerCase()}
                elapsed={st.elapsed_ms > 0 ? fmtMs(st.elapsed_ms) : undefined}
                status={toAgentStatus(st.status)}
                defaultOpen={st.status === "FAILED" || st.status === "RUNNING"}
                isLast={i === stages.length - 1}
              >
                <p className="leading-relaxed">{st.detail || "No agent notes recorded for this stage."}</p>
                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  <Wrench className="h-3.5 w-3.5 text-ink2" aria-label="Tools called" />
                  {(STAGE_TOOLS[st.stage_num] ?? []).map((t) => (
                    <ToolChip key={t.label} label={t.label} detail={t.detail} />
                  ))}
                </div>
              </ThinkingTrace>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
