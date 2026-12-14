import React, { useEffect, useId, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  Circle,
  Clock3,
  Cpu,
  Info,
  XCircle,
  type LucideIcon,
} from "lucide-react";

/* ------------------------------------------------------------------ */
/* Brand mark                                                          */
/* ------------------------------------------------------------------ */

export const BrandMark: React.FC<{ size?: number }> = ({ size = 32 }) => (
  <span
    className="relative inline-flex shrink-0 items-center justify-center rounded-[10px] bg-gradient-to-b from-accent to-[#6d3fe0]"
    style={{ width: size, height: size }}
    aria-hidden="true"
  >
    <svg viewBox="0 0 24 24" width={size * 0.56} height={size * 0.56} fill="none">
      {/* "Vyugam" = formation: three nodes converging on a target */}
      <circle cx="12" cy="12" r="3" fill="white" />
      <path
        d="M4 6l5.5 4.2M20 6l-5.5 4.2M12 21v-5.5"
        stroke="white"
        strokeWidth="2"
        strokeLinecap="round"
        opacity="0.85"
      />
      <circle cx="4" cy="6" r="1.6" fill="white" opacity="0.85" />
      <circle cx="20" cy="6" r="1.6" fill="white" opacity="0.85" />
      <circle cx="12" cy="21" r="1.6" fill="white" opacity="0.85" />
    </svg>
    <span className="pointer-events-none absolute inset-0 rounded-[10px] ring-1 ring-inset ring-white/20" />
  </span>
);

/* ------------------------------------------------------------------ */
/* Status language                                                     */
/* ------------------------------------------------------------------ */

export type AgentStatus = "COMPLETED" | "RUNNING" | "FAILED" | "PENDING" | "HOLD";

export function toAgentStatus(s: string): AgentStatus {
  if (s === "COMPLETED" || s === "RUNNING" || s === "FAILED" || s === "HOLD") return s;
  return "PENDING";
}

const STATUS_COLOR: Record<AgentStatus, string> = {
  COMPLETED: "text-ok",
  RUNNING: "text-accent",
  FAILED: "text-danger",
  HOLD: "text-warn",
  PENDING: "text-ink3",
};

export const StatusDot: React.FC<{ status: AgentStatus; className?: string }> = ({
  status,
  className = "",
}) => (
  <span
    className={`live-dot ${STATUS_COLOR[status]} ${className}`}
    data-live={status === "RUNNING" ? "true" : "false"}
    aria-hidden="true"
  />
);

export const StageIcon: React.FC<{ status: string; className?: string }> = ({
  status,
  className = "h-4 w-4",
}) => {
  if (status === "COMPLETED") return <CheckCircle2 className={`${className} text-ok`} aria-hidden="true" />;
  if (status === "FAILED") return <XCircle className={`${className} text-danger`} aria-hidden="true" />;
  if (status === "RUNNING") return <Spinner className={className} />;
  if (status === "HOLD_MANUAL_REVIEW" || status === "HOLD")
    return <AlertTriangle className={`${className} text-warn`} aria-hidden="true" />;
  return <Circle className={`${className} text-ink3`} aria-hidden="true" />;
};

export const Spinner: React.FC<{ className?: string; label?: string }> = ({
  className = "h-4 w-4",
  label,
}) => (
  <svg
    className={`animate-spin-slow text-accent ${className}`}
    viewBox="0 0 24 24"
    fill="none"
    role={label ? "status" : undefined}
    aria-label={label}
    aria-hidden={label ? undefined : true}
  >
    <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.2" strokeWidth="3" />
    <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
  </svg>
);

/* ------------------------------------------------------------------ */
/* Confidence meter — gate threshold tick, colour + numeric value      */
/* (never colour alone)                                                */
/* ------------------------------------------------------------------ */

export function confidenceTone(value: number, threshold = 0.9): "ok" | "warn" | "danger" {
  if (value >= threshold) return "ok";
  if (value >= threshold - 0.15) return "warn";
  return "danger";
}

const TONE_BG: Record<"ok" | "warn" | "danger" | "accent", string> = {
  ok: "bg-ok",
  warn: "bg-warn",
  danger: "bg-danger",
  accent: "bg-accent",
};

export const ConfidenceMeter: React.FC<{
  value: number;
  threshold?: number;
  showValue?: boolean;
  size?: "sm" | "md";
  tone?: "ok" | "warn" | "danger" | "accent";
  label?: string;
}> = ({ value, threshold = 0.9, showValue = true, size = "sm", tone, label }) => {
  const pct = Math.max(0, Math.min(1, value));
  const t = tone ?? confidenceTone(value, threshold);
  return (
    <div className="flex items-center gap-2.5">
      <div
        className={`relative flex-1 overflow-hidden rounded-full bg-white/[0.07] ${size === "md" ? "h-2" : "h-1.5"}`}
        role="meter"
        aria-valuemin={0}
        aria-valuemax={1}
        aria-valuenow={Number(value.toFixed(4))}
        aria-label={label ?? "Fused confidence"}
      >
        <div
          className={`meter-fill h-full w-full rounded-full ${TONE_BG[t]}`}
          style={{ transform: `scaleX(${pct})` }}
        />
        {threshold < 1 && (
          <div
            className="absolute inset-y-0 w-0.5 -translate-x-1/2 bg-white/70"
            style={{ left: `${threshold * 100}%` }}
            title={`Officer gate threshold ${threshold.toFixed(2)}`}
          />
        )}
      </div>
      {showValue && (
        <span className="mono w-[52px] text-right text-xs font-medium text-ink0">{value.toFixed(3)}</span>
      )}
    </div>
  );
};

/* ------------------------------------------------------------------ */
/* Tool chip — compact agent tool-call representation                  */
/* ------------------------------------------------------------------ */

export const ToolChip: React.FC<{ icon?: LucideIcon; label: string; detail?: string }> = ({
  icon: Icon = Cpu,
  label,
  detail,
}) => (
  <span className="chip mono">
    <Icon className="h-3 w-3 text-accentSoft" aria-hidden="true" />
    <span className="text-ink0">{label}</span>
    {detail && <span className="text-ink2">{detail}</span>}
  </span>
);

/* ------------------------------------------------------------------ */
/* Thinking trace — expandable agent reasoning step                    */
/* ------------------------------------------------------------------ */

export const ThinkingTrace: React.FC<{
  index?: number;
  title: string;
  subtitle?: string;
  elapsed?: string;
  status?: AgentStatus;
  defaultOpen?: boolean;
  isLast?: boolean;
  children: React.ReactNode;
}> = ({ index, title, subtitle, elapsed, status = "COMPLETED", defaultOpen = false, isLast, children }) => {
  const [open, setOpen] = useState(defaultOpen);
  const bodyId = useId();
  return (
    <div className="relative pl-8">
      {/* timeline rail */}
      {!isLast && <span className="absolute bottom-0 left-[11px] top-7 w-px bg-white/[0.08]" aria-hidden="true" />}
      <span className="absolute left-0 top-2 flex h-6 w-6 items-center justify-center rounded-full border border-white/[0.1] bg-surface2">
        <StageIcon status={status} className="h-3.5 w-3.5" />
      </span>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls={bodyId}
        className="flex min-h-[40px] w-full items-center gap-3 rounded-md px-2 py-1.5 text-left transition-colors duration-fast hover:bg-white/[0.03]"
      >
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium text-ink0">
            {index !== undefined && <span className="mono mr-2 text-ink2">{String(index).padStart(2, "0")}</span>}
            {title}
          </span>
          {subtitle && <span className="block truncate text-xs text-ink2">{subtitle}</span>}
        </span>
        {elapsed && (
          <span className="mono flex shrink-0 items-center gap-1 text-xs text-ink2">
            <Clock3 className="h-3 w-3" aria-hidden="true" />
            {elapsed}
          </span>
        )}
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-ink2 transition-transform duration-base ease-out ${open ? "rotate-180" : ""}`}
          aria-hidden="true"
        />
      </button>
      <div className="collapse-grid" data-open={open} id={bodyId}>
        <div>
          <div className="px-2 pb-3 pt-1 text-sm text-ink1">{children}</div>
        </div>
      </div>
    </div>
  );
};

/* ------------------------------------------------------------------ */
/* Agent loader — working state with elapsed timer                     */
/* ------------------------------------------------------------------ */

export const AgentLoader: React.FC<{ label: string; hint?: string; steps?: string[] }> = ({
  label,
  hint,
  steps,
}) => {
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    const start = Date.now();
    const id = window.setInterval(() => setElapsed((Date.now() - start) / 1000), 100);
    return () => window.clearInterval(id);
  }, []);
  const activeStep = steps?.length ? Math.min(steps.length - 1, Math.floor(elapsed / 0.6)) : -1;
  return (
    <div className="inset animate-enter p-4" role="status" aria-live="polite">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 text-sm font-medium text-ink0">
          <Spinner />
          <span>{label}</span>
          <span className="animate-blink inline-block h-4 w-[3px] rounded-full bg-accent" aria-hidden="true" />
        </div>
        <span className="mono text-xs text-ink2">{elapsed.toFixed(1)}s</span>
      </div>
      <div className="progress-indeterminate mt-3 h-1 rounded-full bg-white/[0.06]" aria-hidden="true" />
      {steps && (
        <ol className="mt-3 flex flex-wrap gap-1.5" aria-hidden="true">
          {steps.map((s, i) => (
            <li
              key={s}
              className={`chip transition-colors duration-base ${
                i < activeStep ? "text-ok" : i === activeStep ? "border-accent/40 text-ink0" : "text-ink3"
              }`}
            >
              {i < activeStep ? (
                <CheckCircle2 className="h-3 w-3" />
              ) : i === activeStep ? (
                <Spinner className="h-3 w-3" />
              ) : (
                <Circle className="h-3 w-3" />
              )}
              {s}
            </li>
          ))}
        </ol>
      )}
      {hint && <div className="mt-2.5 text-xs text-ink2">{hint}</div>}
    </div>
  );
};

/* ------------------------------------------------------------------ */
/* Section header, empty state, banner, skeleton                       */
/* ------------------------------------------------------------------ */

export const SectionHeader: React.FC<{
  icon?: LucideIcon;
  title: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
  as?: "h2" | "h3";
}> = ({ icon: Icon, title, description, action, as: Tag = "h3" }) => (
  <div className="flex items-start justify-between gap-3">
    <div className="flex min-w-0 items-start gap-2.5">
      {Icon && <Icon className="mt-0.5 h-4 w-4 shrink-0 text-ink2" aria-hidden="true" />}
      <div className="min-w-0">
        <Tag className="text-sm font-semibold text-ink0">{title}</Tag>
        {description && <p className="mt-0.5 text-xs text-ink2">{description}</p>}
      </div>
    </div>
    {action}
  </div>
);

export const EmptyState: React.FC<{
  icon: LucideIcon;
  title: string;
  hint?: React.ReactNode;
  action?: React.ReactNode;
}> = ({ icon: Icon, title, hint, action }) => (
  <div className="animate-fade flex flex-col items-center gap-2 px-6 py-10 text-center">
    <span className="mb-1 flex h-10 w-10 items-center justify-center rounded-full border border-white/[0.08] bg-surface2">
      <Icon className="h-[18px] w-[18px] text-ink2" aria-hidden="true" />
    </span>
    <div className="text-sm font-medium text-ink0">{title}</div>
    {hint && <div className="max-w-xs text-sm text-ink2">{hint}</div>}
    {action && <div className="mt-2">{action}</div>}
  </div>
);

type BannerTone = "ok" | "warn" | "danger" | "info";
const BANNER: Record<BannerTone, { cls: string; icon: LucideIcon }> = {
  ok: { cls: "border-ok/25 bg-ok/[0.07] text-ok", icon: CheckCircle2 },
  warn: { cls: "border-warn/25 bg-warn/[0.07] text-warn", icon: AlertTriangle },
  danger: { cls: "border-danger/25 bg-danger/[0.08] text-danger", icon: XCircle },
  info: { cls: "border-info/25 bg-info/[0.07] text-info", icon: Info },
};

export const Banner: React.FC<{
  tone: BannerTone;
  title?: React.ReactNode;
  children?: React.ReactNode;
  icon?: LucideIcon;
  action?: React.ReactNode;
  role?: "alert" | "status";
}> = ({ tone, title, children, icon, action, role }) => {
  const Icon = icon ?? BANNER[tone].icon;
  return (
    <div className={`flex items-start gap-3 rounded-md border px-3.5 py-3 ${BANNER[tone].cls}`} role={role}>
      <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1 text-sm">
        {title && <div className="font-medium">{title}</div>}
        {children && <div className={title ? "mt-0.5 text-ink1" : "text-ink1"}>{children}</div>}
      </div>
      {action}
    </div>
  );
};

export const Skeleton: React.FC<{ className?: string }> = ({ className = "h-4 w-full" }) => (
  <div className={`skeleton ${className}`} aria-hidden="true" />
);

/* ------------------------------------------------------------------ */
/* Verdict pill                                                        */
/* ------------------------------------------------------------------ */

export const VerdictPill: React.FC<{ verdict: string; gateStatus?: string }> = ({ verdict, gateStatus }) => {
  if (verdict === "ACCEPTED")
    return (
      <span className="badge badge-ok">
        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
        Accepted
      </span>
    );
  if (verdict === "REJECTED")
    return (
      <span className="badge badge-danger">
        <XCircle className="h-3 w-3" aria-hidden="true" />
        Rejected
      </span>
    );
  if (verdict === "FLAGGED")
    return (
      <span className="badge badge-warn">
        <AlertTriangle className="h-3 w-3" aria-hidden="true" />
        Flagged
      </span>
    );
  if (gateStatus === "HOLD_MANUAL_REVIEW")
    return (
      <span className="badge badge-warn" title="Below the 0.90 officer gate — manual review required">
        <span className="live-dot h-1.5 w-1.5 text-warn" aria-hidden="true" />
        Review
      </span>
    );
  return (
    <span className="badge badge-accent">
      <span className="live-dot h-1.5 w-1.5 text-accent" aria-hidden="true" />
      High conf
    </span>
  );
};

/* Small labelled stat used in headers and summaries */
export const Stat: React.FC<{ label: string; value: React.ReactNode; tone?: string }> = ({
  label,
  value,
  tone = "text-ink0",
}) => (
  <div className="min-w-0">
    <div className="text-xs text-ink2">{label}</div>
    <div className={`mono mt-0.5 truncate text-sm font-medium ${tone}`}>{value}</div>
  </div>
);
