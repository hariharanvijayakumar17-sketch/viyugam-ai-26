import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  Circle,
  Clock3,
  Cpu,
  Loader2,
  XCircle,
  type LucideIcon,
} from "lucide-react";

/* ------------------------------------------------------------------ */
/* Status dot — live agent task status language                        */
/* ------------------------------------------------------------------ */

export type AgentStatus = "COMPLETED" | "RUNNING" | "FAILED" | "PENDING" | "HOLD";

export const StatusDot: React.FC<{ status: AgentStatus; pulse?: boolean }> = ({
  status,
  pulse = false,
}) => {
  const color =
    status === "COMPLETED"
      ? "#3CE6C3"
      : status === "RUNNING"
      ? "#7C8CFF"
      : status === "FAILED"
      ? "#FB6F6F"
      : status === "HOLD"
      ? "#F5B544"
      : "#5F6B8C";
  return (
    <span
      className={`inline-block h-2 w-2 shrink-0 rounded-full ${
        pulse && status === "RUNNING" ? "agent-pulse-dot" : ""
      }`}
      style={{ backgroundColor: color }}
    />
  );
};

export const StageIcon: React.FC<{ status: string; className?: string }> = ({
  status,
  className = "h-4 w-4",
}) => {
  if (status === "COMPLETED") return <CheckCircle2 className={`${className} text-signal`} />;
  if (status === "FAILED") return <XCircle className={`${className} text-reject`} />;
  if (status === "RUNNING") return <Loader2 className={`${className} animate-spin text-agent`} />;
  if (status === "HOLD_MANUAL_REVIEW" || status === "HOLD")
    return <AlertTriangle className={`${className} text-hold`} />;
  return <Circle className={`${className} text-ink2`} />;
};

/* ------------------------------------------------------------------ */
/* Confidence meter — recommendation-card meter with gate threshold    */
/* ------------------------------------------------------------------ */

export const ConfidenceMeter: React.FC<{
  value: number;
  threshold?: number;
  showValue?: boolean;
}> = ({ value, threshold = 0.9, showValue = true }) => {
  const pct = Math.max(0, Math.min(1, value));
  const ok = value >= threshold;
  const bar = ok ? "#3CE6C3" : value >= threshold - 0.1 ? "#F5B544" : "#FB6F6F";
  return (
    <div className="flex items-center gap-2">
      <div className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
        <div
          className="h-full rounded-full transition-all duration-500"
          style={{ width: `${pct * 100}%`, backgroundColor: bar }}
        />
        <div
          className="absolute top-0 h-full w-px bg-white/70"
          style={{ left: `${threshold * 100}%` }}
          title={`Officer gate threshold ${threshold.toFixed(2)}`}
        />
      </div>
      {showValue && (
        <span className="font-forensic-mono text-[11px] font-semibold text-ink0">
          {value.toFixed(4)}
        </span>
      )}
    </div>
  );
};

/* ------------------------------------------------------------------ */
/* Tool chip — compact agent tool-call representation                  */
/* ------------------------------------------------------------------ */

export const ToolChip: React.FC<{
  icon?: LucideIcon;
  label: string;
  detail?: string;
}> = ({ icon: Icon, label, detail }) => (
  <span className="tool-chip">
    {Icon ? <Icon className="h-3 w-3 text-agentSoft" /> : <Cpu className="h-3 w-3 text-agentSoft" />}
    <span className="font-semibold text-ink0">{label}</span>
    {detail && <span className="text-ink2">{detail}</span>}
  </span>
);

/* ------------------------------------------------------------------ */
/* Thinking trace — expandable agent reasoning block                   */
/* ------------------------------------------------------------------ */

export const ThinkingTrace: React.FC<{
  title: string;
  subtitle?: string;
  elapsed?: string;
  status?: AgentStatus;
  defaultOpen?: boolean;
  children: React.ReactNode;
}> = ({ title, subtitle, elapsed, status = "COMPLETED", defaultOpen = false, children }) => {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="agent-inset overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-2.5 px-3 py-2 text-left hover:bg-white/[0.03]"
      >
        <StatusDot status={status} pulse />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[12px] font-semibold text-ink0">{title}</span>
          {subtitle && <span className="block truncate text-[11px] text-ink1">{subtitle}</span>}
        </span>
        {elapsed && (
          <span className="font-forensic-mono flex items-center gap-1 text-[10px] text-ink2">
            <Clock3 className="h-3 w-3" />
            {elapsed}
          </span>
        )}
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 text-ink2 transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>
      {open && (
        <div className="agent-fade-up border-t border-white/10 px-3 py-2.5 text-[12px] text-ink1">
          {children}
        </div>
      )}
    </div>
  );
};

/* ------------------------------------------------------------------ */
/* Agent loader — pixel-grid shimmer with elapsed time                 */
/* ------------------------------------------------------------------ */

export const AgentLoader: React.FC<{ label: string; hint?: string }> = ({ label, hint }) => {
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    const start = Date.now();
    const id = window.setInterval(() => setElapsed((Date.now() - start) / 1000), 100);
    return () => window.clearInterval(id);
  }, []);
  return (
    <div className="agent-panel agent-fade-up p-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-[12px] font-semibold text-ink0">
          <Loader2 className="h-4 w-4 animate-spin text-agent" />
          <span>{label}</span>
          <span className="agent-caret" />
        </div>
        <span className="font-forensic-mono text-[11px] text-ink2">{elapsed.toFixed(1)}s</span>
      </div>
      <div className="agent-shimmer-bar mt-3 h-1.5 overflow-hidden rounded-full" />
      <div className="mt-2 grid grid-cols-12 gap-1" aria-hidden="true">
        {Array.from({ length: 24 }).map((_, i) => (
          <div
            key={i}
            className="h-1.5 rounded-sm"
            style={{
              backgroundColor:
                i % 5 === 0 ? "rgba(124,140,255,0.5)" : "rgba(124,140,255,0.12)",
            }}
          />
        ))}
      </div>
      {hint && <div className="mt-2 text-[11px] text-ink2">{hint}</div>}
    </div>
  );
};

/* ------------------------------------------------------------------ */
/* Section header + empty state                                        */
/* ------------------------------------------------------------------ */

export const SectionHeader: React.FC<{
  icon: LucideIcon;
  title: string;
  action?: React.ReactNode;
}> = ({ icon: Icon, title, action }) => (
  <div className="mb-2.5 flex items-center justify-between gap-2">
    <div className="flex items-center gap-1.5">
      <Icon className="h-3.5 w-3.5 text-agentSoft" />
      <h3 className="agent-section-title">{title}</h3>
    </div>
    {action}
  </div>
);

export const EmptyState: React.FC<{
  icon: LucideIcon;
  title: string;
  hint?: string;
}> = ({ icon: Icon, title, hint }) => (
  <div className="agent-inset flex flex-col items-center gap-1.5 px-4 py-6 text-center">
    <Icon className="h-5 w-5 text-ink2" />
    <div className="text-[12px] font-semibold text-ink1">{title}</div>
    {hint && <div className="max-w-xs text-[11px] text-ink2">{hint}</div>}
  </div>
);

export const VerdictPill: React.FC<{
  verdict: string;
  gateStatus?: string;
}> = ({ verdict, gateStatus }) => {
  if (verdict === "ACCEPTED") return <span className="agent-pill agent-pill-signal">Accepted</span>;
  if (verdict === "REJECTED") return <span className="agent-pill agent-pill-reject">Rejected</span>;
  if (verdict === "FLAGGED") return <span className="agent-pill agent-pill-hold">Flagged</span>;
  if (gateStatus === "HOLD_MANUAL_REVIEW")
    return <span className="agent-pill agent-pill-hold">Hold · &lt;0.90</span>;
  return <span className="agent-pill agent-pill-agent">High conf</span>;
};
