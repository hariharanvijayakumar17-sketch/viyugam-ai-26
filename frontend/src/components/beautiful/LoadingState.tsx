import React, { useEffect, useState } from "react";

/* ─────────────────────────────────────────────────────────
 * LOADING STATE (beautifului.dev) — pixel-grid loader for
 * long-running work. Variants: Drive (chevron wavefront),
 * Dots (round cells), Orbit (comet lapping the perimeter).
 * Shimmering label + live elapsed timer in mono tabular
 * figures. Reduced motion freezes the grid; the timer ticks.
 * ───────────────────────────────────────────────────────── */

const chevron = Array.from({ length: 9 }, (_, i) => {
  const r = Math.floor(i / 3);
  const c = i % 3;
  return (c + Math.abs(r - 1)) * 90;
});

const ORBIT_ORDER = [0, 1, 2, 5, 8, 7, 6, 3];
const orbit = Array.from({ length: 9 }, (_, i) => {
  const k = ORBIT_ORDER.indexOf(i);
  return k === -1 ? null : k * 110;
});

export type LoaderVariant = "Drive" | "Dots" | "Orbit";

const PATTERNS: Record<LoaderVariant, { delays: (number | null)[]; dur: number; round: boolean }> = {
  Drive: { delays: chevron, dur: 650, round: false },
  Dots: { delays: chevron, dur: 650, round: true },
  Orbit: { delays: orbit, dur: 950, round: false },
};

export const LoaderGrid: React.FC<{ variant?: LoaderVariant; className?: string; cell?: number }> = ({
  variant = "Drive",
  className = "",
  cell = 4,
}) => {
  const { delays, dur, round } = PATTERNS[variant];
  return (
    <span
      aria-hidden="true"
      className={`grid shrink-0 gap-[1.5px] ${className}`}
      style={{ gridTemplateColumns: `repeat(3, ${cell}px)` }}
    >
      {delays.map((delay, index) => (
        <span
          key={index}
          className={`pixel-cell bg-ink ${round ? "rounded-full" : "rounded-[1px]"}`}
          style={{
            width: cell,
            height: cell,
            opacity: delay === null ? 0.07 : 0.15,
            animation: delay === null ? "none" : `pixel-on ${dur}ms ease-in-out ${delay}ms infinite`,
          }}
        />
      ))}
    </span>
  );
};

export function formatElapsed(totalSec: number) {
  if (totalSec < 60) return `${totalSec.toFixed(1)}s`;
  return `${Math.floor(totalSec / 60)}m ${(totalSec % 60).toFixed(1)}s`;
}

export function useElapsed(running = true) {
  const [sec, setSec] = useState(0);
  useEffect(() => {
    if (!running) return;
    const start = Date.now();
    const t = window.setInterval(() => setSec((Date.now() - start) / 1000), 100);
    return () => window.clearInterval(t);
  }, [running]);
  return sec;
}

export const ShimmerLabel: React.FC<{ children: React.ReactNode; className?: string }> = ({ children, className = "" }) => (
  <span className={`shimmer-text whitespace-nowrap text-[13px] font-medium ${className}`}>{children}</span>
);

export const LoadingState: React.FC<{
  label?: string;
  variant?: LoaderVariant;
  className?: string;
  /** show the live elapsed timer (default true) */
  timer?: boolean;
}> = ({ label = "Working", variant = "Drive", className = "", timer = true }) => {
  const elapsed = useElapsed(timer);
  return (
    <div role="status" aria-live="polite" className={`flex w-fit items-center gap-2.5 ${className}`}>
      <LoaderGrid variant={variant} />
      <ShimmerLabel>{label}</ShimmerLabel>
      {timer && <span className="mono text-[12px] text-ink-3">{formatElapsed(elapsed)}</span>}
    </div>
  );
};
