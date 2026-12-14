import React from "react";
import { ArrowRight, Copy } from "lucide-react";
import type { PipelineStageState } from "../types/forensic";
import { LoaderGrid, ShimmerLabel } from "./beautiful/LoadingState";
import { TaskRows, badgeFor, type TaskStatus } from "./beautiful/TaskRows";
import { ToolChips, type ToolStep } from "./beautiful/ToolChips";
import { StreamingText, tokensFrom, type StreamingSource } from "./beautiful/StreamingText";
import { useToast } from "./ui/Toast";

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
  return { done, failed, running, totalMs, message, status: status as "FAILED" | "RUNNING" | "COMPLETED" | "PENDING" };
}

function fmtMs(ms: number) {
  return ms >= 1000 ? `${(ms / 1000).toFixed(1)} s` : `${ms.toFixed(0)} ms`;
}

const TOOL_ICON: Record<number, string> = { 1: "hash", 2: "read", 3: "run", 4: "think", 5: "run", 6: "think", 7: "write", 8: "write" };

function toTask(status: string): TaskStatus {
  if (status === "COMPLETED") return "done";
  if (status === "FAILED") return "failed";
  if (status === "RUNNING") return "running";
  return "pending";
}

function toolSteps(st: PipelineStageState): ToolStep[] {
  return (STAGE_TOOLS[st.stage_num] ?? []).map((t) => ({
    icon: TOOL_ICON[st.stage_num] ?? "run",
    label: t.label,
    chip: t.detail,
    mono: true,
    detailMono: true,
    detail: [
      {
        text: st.status === "COMPLETED" ? `✓ ${t.label} finished` : st.status === "FAILED" ? `✗ ${t.label} did not finish` : `… ${t.label} ${st.status.toLowerCase()}`,
        tone: st.status === "COMPLETED" ? ("add" as const) : st.status === "FAILED" ? ("del" as const) : undefined,
      },
    ],
  }));
}

/** Compact run summary on the review screen: live loader while running, stage dots, link to the trace. */
export const RunSummary: React.FC<{
  stages: PipelineStageState[];
  overallStatus?: string;
  onOpenTrace: () => void;
}> = ({ stages, overallStatus, onOpenTrace }) => {
  if (!stages.length) return null;
  const s = summarize(stages, overallStatus);
  return (
    <div className="card flex flex-col gap-3 px-3.5 py-3 sm:flex-row sm:items-center sm:gap-4">
      <div className="flex min-w-0 items-center gap-2.5 sm:w-[320px] sm:shrink-0">
        {s.running ? (
          <LoaderGrid />
        ) : (
          <span className="flex size-6 shrink-0 items-center justify-center">{badgeFor(s.failed ? "failed" : "done")}</span>
        )}
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-[13px] font-medium text-ink">
            {s.running ? <ShimmerLabel>{`Running ${s.running.label}`}</ShimmerLabel> : "Agent run"}
            <span className="mono text-[11.5px] font-normal text-ink-3">
              {s.done}/{stages.length} · {fmtMs(s.totalMs)}
            </span>
          </div>
          <div className="truncate text-[12px] text-ink-3">{s.message}</div>
        </div>
      </div>

      <ol className="flex min-w-0 flex-1 items-center gap-1" aria-label="Pipeline stages">
        {stages.map((st) => (
          <li
            key={st.stage_num}
            className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-field"
            title={`S${st.stage_num} ${st.label} · ${st.status}${st.elapsed_ms ? ` · ${fmtMs(st.elapsed_ms)}` : ""}`}
          >
            <span className="sr-only">
              Stage {st.stage_num} {st.label}: {st.status.toLowerCase()}
            </span>
            <span
              className={`meter-fill absolute inset-0 rounded-full ${
                st.status === "COMPLETED" ? "bg-green" : st.status === "FAILED" ? "bg-red" : st.status === "RUNNING" ? "bg-accent" : "bg-transparent"
              }`}
              style={{ transform: `scaleX(${st.status === "PENDING" ? 0 : 1})`, transitionDelay: `${st.stage_num * 60}ms` }}
              aria-hidden="true"
            />
          </li>
        ))}
      </ol>

      <button type="button" onClick={onOpenTrace} className="btn btn-quiet btn-sm shrink-0 self-start sm:self-auto">
        View trace
        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </div>
  );
};

export interface RunFacts {
  leads: number;
  open: number;
  held: number;
  clips: number;
  maxDriftSec: number | null;
  anomalies: number;
}

const SOURCES: StreamingSource[] = [
  { name: "Stage 1 · Ingest & Merkle", domain: "custody", glyph: "1", tone: "bg-accent" },
  { name: "Stage 4 · Multimodal Re-ID", domain: "re-id", glyph: "4", tone: "bg-[#8b5cf6]" },
  { name: "Stage 6 · Drift calibration", domain: "drift", glyph: "6", tone: "bg-orange" },
  { name: "Stage 7 · GIS corridor", domain: "gis", glyph: "7", tone: "bg-green" },
];
const SOURCE_VIEW = ["custody", "review", "drift", "map"];

/** Full agent run: streamed summary with citations, then every stage as an expandable task row of tool calls. */
export const RunTrace: React.FC<{
  stages: PipelineStageState[];
  overallStatus?: string;
  facts?: RunFacts;
  onNavigate?: (view: string) => void;
}> = ({ stages, overallStatus, facts, onNavigate }) => {
  const toast = useToast();
  const s = summarize(stages, overallStatus);

  const parts: Array<string | { cite: number }> = [
    `The agent ran ${s.done} of ${stages.length} stages in ${fmtMs(s.totalMs)}${facts ? `, hashing ${facts.clips} clip${facts.clips === 1 ? "" : "s"} into the custody tree` : ""}.`,
    { cite: 0 },
  ];
  if (facts) {
    parts.push(
      `It produced ${facts.leads} candidate lead${facts.leads === 1 ? "" : "s"}: ${facts.leads - facts.held} cleared the 0.90 officer gate and ${facts.held} ${
        facts.held === 1 ? "needs" : "need"
      } manual review.`,
      { cite: 1 }
    );
    if (facts.maxDriftSec !== null)
      parts.push(`DVR clocks were corrected by up to ${facts.maxDriftSec >= 0 ? "+" : ""}${facts.maxDriftSec.toFixed(1)} s against FASTag anchors.`, { cite: 2 });
    parts.push(
      facts.anomalies
        ? `${facts.anomalies} corridor leg${facts.anomalies === 1 ? " shows" : "s show"} an implausible speed.`
        : "No corridor leg shows an implausible speed.",
      { cite: 3 }
    );
  }
  if (s.failed) parts.push(`${s.failed} stage${s.failed > 1 ? "s" : ""} failed. Officer review is required before export.`);
  const tokens = tokensFrom(parts);
  const plain = tokens.map((t) => t.text).filter(Boolean).join(" ");

  const followUps = facts
    ? [facts.open ? `Review the ${facts.open} open lead${facts.open === 1 ? "" : "s"}` : "Review the ruled leads", "Show the corridor on the GIS trail", "Check the custody ledger"]
    : [];
  const followView = ["review", "map", "custody"];

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,420px)_minmax(0,1fr)]">
      <section className="card h-fit p-4" aria-labelledby="summary-title">
        <div className="mb-2 flex items-center gap-2">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="var(--ink-3)" aria-hidden="true">
            <path d="M12 2l2.4 7.2L22 12l-7.6 2.8L12 22l-2.4-7.2L2 12l7.6-2.8z" />
          </svg>
          <h2 id="summary-title" className="text-[13px] font-medium text-ink-2">
            Run report
          </h2>
          <span className="mono ml-auto text-[11.5px] text-ink-3">{overallStatus || "—"}</span>
        </div>
        <StreamingText
          content={tokens}
          sources={facts ? SOURCES : SOURCES.slice(0, 1)}
          sourcesLabel={facts ? "4 stages cited" : "1 stage cited"}
          followUps={followUps}
          followUpsLabel="Next steps"
          onFollowUp={(_, i) => onNavigate?.(followView[i])}
          onSource={(i) => onNavigate?.(SOURCE_VIEW[i])}
          actions={[
            {
              label: "Copy report",
              icon: <Copy className="h-[14px] w-[14px]" />,
              onClick: async () => {
                try {
                  await navigator.clipboard.writeText(plain);
                  toast.show({ tone: "ok", title: "Run report copied" });
                } catch {
                  toast.show({ tone: "warn", title: "Couldn’t copy", description: "Clipboard access is blocked in this browser." });
                }
              },
            },
          ]}
        />
      </section>

      <section aria-labelledby="trace-title" className="min-w-0">
        <div className="mb-2.5 flex items-center justify-between gap-3 px-1">
          <h2 id="trace-title" className="text-[13px] font-medium text-ink-2">
            {stages.length} stages · {stages.reduce((a, st) => a + (STAGE_TOOLS[st.stage_num]?.length ?? 0), 0)} tool calls
          </h2>
          <span className="mono text-[11.5px] text-ink-3">{fmtMs(s.totalMs)}</span>
        </div>
        <TaskRows
          initiallyOpen={stages.filter((st) => st.status === "FAILED" || st.status === "RUNNING").map((st) => String(st.stage_num))}
          rows={stages.map((st) => ({
            key: String(st.stage_num),
            step: st.stage_num,
            status: toTask(st.status),
            label: (
              <>
                <span className="mono mr-2 text-ink-3">{String(st.stage_num).padStart(2, "0")}</span>
                {st.label}
              </>
            ),
            amount: st.elapsed_ms > 0 ? fmtMs(st.elapsed_ms) : "—",
            body: (
              <div className="min-w-0">
                <p className="text-[12.5px] leading-relaxed text-ink-2">{st.detail || "No agent notes recorded for this stage."}</p>
                <ToolChips
                  className="mt-1.5"
                  header={`${(STAGE_TOOLS[st.stage_num] ?? []).length} tool calls`}
                  steps={toolSteps(st)}
                  artifacts={
                    st.stage_num === 8 && st.status === "COMPLETED"
                      ? [
                          { file: "dossier.pdf", meta: "BSA 63(4)" },
                          { file: "dossier.json", meta: "signed" },
                        ]
                      : st.stage_num === 6 && st.status === "COMPLETED"
                      ? [{ file: "drift.sidecar.json", meta: "HMAC", tone: "muted" }]
                      : undefined
                  }
                />
              </div>
            ),
          }))}
        />
      </section>
    </div>
  );
};
