import React, { useState } from "react";

/* ─────────────────────────────────────────────────────────
 * INSIGHT CARDS (beautifului.dev) — embedded mini
 * visualisations in an "Insights N ‹ ›" pager with a blurred
 * crossfade. Charts are plain SVG (no chart library, air-gap).
 * ───────────────────────────────────────────────────────── */

export type InsightPage = {
  key: string;
  prose: React.ReactNode;
  card: React.ReactNode;
  pill?: { label: string; onClick: () => void };
};

export const Mono: React.FC<{ children: React.ReactNode; tone?: "red" | "green" | "ink" }> = ({ children, tone = "ink" }) => (
  <code className={`mono text-[11.5px] ${tone === "red" ? "text-red" : tone === "green" ? "text-green" : "text-ink"}`}>{children}</code>
);

export const InsightCards: React.FC<{ pages: InsightPage[]; title?: string; className?: string }> = ({
  pages,
  title = "Insights",
  className = "",
}) => {
  const [page, setPage] = useState(0);
  if (!pages.length) return null;
  const safe = Math.min(page, pages.length - 1);
  const move = (d: -1 | 1) => setPage((p) => (p + d + pages.length) % pages.length);
  const { prose, card, pill, key } = pages[safe];

  return (
    <section className={`w-full ${className}`} aria-roledescription="carousel" aria-label={title}>
      <div className="flex items-center justify-between">
        <span className="flex items-baseline gap-1.5">
          <span className="text-[13px] font-semibold text-ink">{title}</span>
          <span className="text-[13px] tabular-nums text-ink-3">
            {safe + 1}/{pages.length}
          </span>
        </span>
        <span className="flex items-center gap-0.5">
          {(["M15 18l-6-6 6-6", "M9 6l6 6-6 6"] as const).map((d, i) => (
            <button key={d} type="button" aria-label={i === 0 ? "Previous insight" : "Next insight"} onClick={() => move(i === 0 ? -1 : 1)} className="icon-button">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d={d} />
              </svg>
            </button>
          ))}
        </span>
      </div>

      <div key={key} style={{ animation: "blur-in 280ms ease-out both" }} aria-live="polite">
        <p className="mt-1.5 text-[12.5px] leading-relaxed text-ink-2">{prose}</p>
        <div className="mt-2">{card}</div>
        {pill && (
          <button type="button" onClick={pill.onClick} className="btn btn-secondary btn-sm mt-2 text-[12px] font-normal">
            {pill.label}
          </button>
        )}
      </div>
    </section>
  );
};

/** Bar chart with an optional threshold line and hover read-out. */
export const BarsCard: React.FC<{
  heading: React.ReactNode;
  values: Array<{ label: string; value: number; flag?: boolean }>;
  format: (v: number) => string;
  threshold?: { value: number; label: string };
}> = ({ heading, values, format, threshold }) => {
  const [hover, setHover] = useState<number | null>(null);
  // One flagged outlier (e.g. a 999 km/h impossible leg) would flatten every other bar:
  // scale to the plausible values and let flagged bars run off the top.
  const plain = values.filter((v) => !v.flag).map((v) => v.value);
  const flaggedOnly = plain.length === 0;
  const max = Math.max(1, ...(flaggedOnly ? values.map((v) => v.value) : plain), threshold?.value ?? 0) * (flaggedOnly ? 1.12 : 1.5);
  const W = 300;
  const H = 120;
  const gap = 6;
  const bw = values.length ? (W - gap * (values.length - 1)) / values.length : 0;
  const shown = hover ?? values.length - 1;

  return (
    <div className="rounded-card bg-surface p-3 shadow-hairline">
      <div className="flex items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-1.5 text-[12px] font-medium text-ink">{heading}</span>
        <span className="rounded-full bg-field px-2 py-0.5 text-[10.5px] font-medium text-ink-2">Snapshot</span>
      </div>
      <div className="mt-2 overflow-hidden rounded-control bg-inset shadow-hairline">
        <div className="flex items-center justify-between gap-2 border-b border-line px-2.5 py-1.5">
          <span className="mono truncate text-[11px] text-ink-3">{values[shown]?.label ?? "—"}</span>
          <span className={`mono text-[11px] font-medium ${values[shown]?.flag ? "text-red" : "text-ink"}`}>
            {values[shown] ? format(values[shown].value) : ""}
          </span>
        </div>
        <svg viewBox={`0 0 ${W} ${H}`} className="block h-[130px] w-full px-2.5 py-2" preserveAspectRatio="none" onMouseLeave={() => setHover(null)} role="img" aria-label="Bar chart">
          {threshold && (
            <line x1="0" x2={W} y1={H - (threshold.value / max) * H} y2={H - (threshold.value / max) * H} stroke="var(--red)" strokeDasharray="3 4" strokeWidth="1" opacity="0.7" vectorEffect="non-scaling-stroke" />
          )}
          {values.map((v, i) => {
            const h = Math.min(H, Math.max(2, (v.value / max) * H));
            return (
              <rect
                key={i}
                x={i * (bw + gap)}
                y={H - h}
                width={bw}
                height={h}
                rx={3}
                onMouseEnter={() => setHover(i)}
                fill={v.flag ? "var(--red)" : "var(--accent)"}
                opacity={hover === null || hover === i ? 1 : 0.45}
                style={{ transition: "opacity 150ms ease", transformOrigin: `0 ${H}px`, animation: `fade-in 300ms ease-out ${i * 50}ms both` }}
              />
            );
          })}
        </svg>
      </div>
      {threshold && <div className="mt-1.5 text-[11px] text-ink-3">Dashed line: {threshold.label}</div>}
    </div>
  );
};

/** Hero number + segmented allocation bar + legend. */
export const AllocationCard: React.FC<{
  heading: React.ReactNode;
  segments: Array<{ name: string; value: number; display: string; cls: string }>;
  note?: (seg: { name: string; display: string; pct: number }) => React.ReactNode;
}> = ({ heading, segments, note }) => {
  const total = segments.reduce((a, s) => a + s.value, 0) || 1;
  const [selected, setSelected] = useState(0);
  const active = segments[Math.min(selected, segments.length - 1)];
  if (!active) return null;
  const pct = (v: number) => (v / total) * 100;

  return (
    <div className="rounded-card bg-surface p-3 shadow-hairline">
      <span className="text-[12px] font-medium text-ink">{heading}</span>
      <span className="mono mt-1 block text-[20px] font-semibold tracking-[-0.01em] text-ink">{active.display}</span>
      <div className="mt-3 flex h-8 gap-0.5 overflow-hidden rounded-full bg-field p-0.5" role="group" aria-label="Segments">
        {segments.map((s, i) => (
          <button
            key={s.name}
            type="button"
            aria-pressed={selected === i}
            aria-label={`${s.name}: ${pct(s.value).toFixed(1)}%`}
            onClick={() => setSelected(i)}
            className={`relative h-full min-w-[6px] overflow-hidden rounded-full ${s.cls} transition-[opacity,transform] duration-300 active:scale-[0.98]`}
            style={{ width: `${pct(s.value)}%`, opacity: selected === i ? 1 : 0.5 }}
          />
        ))}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-1">
        {segments.map((s, i) => (
          <button
            key={s.name}
            type="button"
            aria-pressed={selected === i}
            onClick={() => setSelected(i)}
            className={`flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[11px] transition-colors duration-150 active:scale-[0.96] ${
              selected === i ? "bg-field text-ink" : "text-ink-2 hover:bg-hover hover:text-ink"
            }`}
          >
            <span className={`size-1.5 rounded-full ${s.cls}`} />
            <span className="mono">{s.name}</span> <span className="tabular-nums">{pct(s.value).toFixed(0)}%</span>
          </button>
        ))}
      </div>
      {note && (
        <div className="mt-3 rounded-control bg-inset px-2.5 py-2 text-[11.5px] leading-relaxed text-ink-3 shadow-hairline">
          {note({ name: active.name, display: active.display, pct: pct(active.value) })}
        </div>
      )}
    </div>
  );
};
