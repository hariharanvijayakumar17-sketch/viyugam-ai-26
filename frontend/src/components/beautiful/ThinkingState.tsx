import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ShimmerLabel } from "./LoadingState";

/* ─────────────────────────────────────────────────────────
 * THINKING (beautifului.dev) — expandable agent trace.
 *   Steps      step list with spinner → muted checks
 *   Reasoning  prose reasoning lines
 * Data-driven: `working` comes from the real run state, never
 * a timer. Rows enter staggered; the rail grows to fit.
 * ───────────────────────────────────────────────────────── */

export type ThinkingRow = {
  primary: React.ReactNode;
  secondary?: React.ReactNode;
  mono?: boolean;
  tone?: "default" | "warn" | "danger";
};

const Sparkle: React.FC<{ color: string }> = ({ color }) => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill={color} aria-hidden="true" className="shrink-0 transition-[fill] duration-200">
    <path d="M12 2l2.4 7.2L22 12l-7.6 2.8L12 22l-2.4-7.2L2 12l7.6-2.8z" />
  </svg>
);

const Check: React.FC<{ tone?: ThinkingRow["tone"] }> = ({ tone }) =>
  tone === "danger" || tone === "warn" ? (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={tone === "danger" ? "var(--red)" : "var(--orange)"} strokeWidth="2.5" strokeLinecap="round" className="shrink-0" aria-hidden="true">
      <path d="M12 8v5M12 16.5v.01" />
    </svg>
  ) : (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--ink-3)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="shrink-0" aria-hidden="true">
      <path d="M20 6L9 17l-5-5" />
    </svg>
  );

export const RingSpinner: React.FC<{ size?: number }> = ({ size = 12 }) => (
  <span
    aria-hidden="true"
    className="shrink-0 rounded-full border-[1.5px] border-line-strong border-t-ink-2"
    style={{ width: size, height: size, animation: "spin 700ms linear infinite", borderTopColor: "var(--ink-2)" }}
  />
);

export const ThinkingState: React.FC<{
  rows: ThinkingRow[];
  working?: boolean;
  activeLabel?: string;
  doneLabel: string;
  variant?: "Steps" | "Reasoning";
  defaultExpanded?: boolean;
  icon?: React.ReactNode;
  className?: string;
}> = ({
  rows,
  working = false,
  activeLabel = "Thinking",
  doneLabel,
  variant = "Steps",
  defaultExpanded = false,
  icon,
  className = "",
}) => {
  const [manual, setManual] = useState<boolean | null>(null);
  const expanded = manual ?? (working || defaultExpanded);
  const traceRef = useRef<HTMLDivElement>(null);
  const [lineHeight, setLineHeight] = useState(0);

  useLayoutEffect(() => {
    if (traceRef.current) setLineHeight(traceRef.current.offsetHeight);
  }, [rows.length, expanded, working]);

  // when the run finishes, hand control back to the default
  useEffect(() => {
    if (!working) setManual((m) => (m === null ? null : m));
  }, [working]);

  return (
    <div className={`flex w-full flex-col ${className}`}>
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setManual(!expanded)}
        className="-mx-1.5 flex w-fit items-center gap-2 rounded-control px-1.5 py-1 transition-colors duration-100 hover:bg-hover-2"
      >
        {icon ? (
          <span className="flex shrink-0" style={{ color: working ? "var(--ink-2)" : "var(--ink-3)" }}>
            {icon}
          </span>
        ) : (
          <Sparkle color={working ? "var(--ink-2)" : "var(--ink-3)"} />
        )}
        <span aria-live="polite" className="contents">
          {working ? (
            <ShimmerLabel>{activeLabel}</ShimmerLabel>
          ) : (
            <span key="done" className="whitespace-nowrap text-[13px] font-medium text-ink-2" style={{ animation: "fade-in 350ms ease-out both" }}>
              {doneLabel}
            </span>
          )}
        </span>
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="var(--ink-3)"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="shrink-0 transition-transform duration-300"
          style={{ transform: expanded ? "rotate(180deg)" : "rotate(0)" }}
          aria-hidden="true"
        >
          <path d="M6 9l6 6 6-6" />
        </svg>
      </button>

      <div
        className="grid transition-[grid-template-rows,opacity] duration-400"
        style={{
          gridTemplateRows: expanded ? "1fr" : "0fr",
          opacity: expanded ? 1 : 0,
          transitionTimingFunction: "cubic-bezier(0.23, 1, 0.32, 1)",
        }}
        aria-hidden={!expanded}
      >
        <div className="min-h-0 overflow-hidden">
          <div className="relative ml-[5px] mt-1 pl-4">
            <span
              aria-hidden="true"
              className="absolute left-[3px] w-px bg-line"
              style={{ top: -8, height: lineHeight ? lineHeight - 2 : 0, transition: "height 500ms cubic-bezier(0.23,1,0.32,1)" }}
            />
            <div ref={traceRef} className="flex flex-col gap-1 py-1">
              {rows.map((row, i) => {
                const last = i === rows.length - 1;
                return (
                  <div
                    key={i}
                    className="flex min-h-7 w-full items-center gap-2 rounded-[6px] px-1.5 py-0.5 text-left"
                    style={expanded ? { animation: `fade-up 320ms cubic-bezier(0.23,1,0.32,1) ${Math.min(i, 8) * 90}ms both` } : undefined}
                  >
                    {variant === "Steps" && (working && last ? <RingSpinner /> : <Check tone={row.tone} />)}
                    <span
                      className={`min-w-0 text-[12.5px] ${
                        variant === "Reasoning" ? "whitespace-normal leading-relaxed text-ink-2" : "truncate font-medium text-ink"
                      } ${row.mono ? "mono" : ""}`}
                    >
                      {row.primary}
                    </span>
                    {row.secondary !== undefined && (
                      <span
                        className={`ml-auto shrink-0 text-[11.5px] ${
                          row.tone === "danger" ? "text-red" : row.tone === "warn" ? "text-orange" : "text-ink-3"
                        } ${row.mono ? "mono" : "mono"}`}
                      >
                        {row.secondary}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
