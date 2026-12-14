import React, { useEffect, useMemo, useState } from "react";

/* ─────────────────────────────────────────────────────────
 * STREAMING TEXT (beautifului.dev) — words resolve out of
 * blur, inline citations appear in context, then actions and
 * follow-up prompts become usable. Streams once (no loop);
 * reduced motion renders the finished text immediately.
 * ───────────────────────────────────────────────────────── */

const WORD_MS = 38;

export type StreamingToken = { text: string; cite?: number };
export type StreamingSource = { name: string; domain: string; glyph: string; tone: string };

export function tokensFrom(parts: Array<string | { cite: number }>): StreamingToken[] {
  const out: StreamingToken[] = [];
  for (const p of parts) {
    if (typeof p === "string") p.split(/\s+/).filter(Boolean).forEach((w) => out.push({ text: w }));
    else out.push({ text: "", cite: p.cite });
  }
  return out;
}

const SourceAvatar: React.FC<{ source: StreamingSource; size?: number; ring?: boolean }> = ({ source, size = 12, ring }) => (
  <span
    aria-hidden="true"
    className={`mono inline-flex shrink-0 items-center justify-center rounded-[3px] font-bold leading-none text-white ${source.tone}`}
    style={{
      width: size,
      height: size,
      fontSize: Math.max(7, size * 0.55),
      boxShadow: ring ? "0 0 0 1.5px var(--surface)" : undefined,
    }}
  >
    {source.glyph}
  </span>
);

const SourceChip: React.FC<{ source?: StreamingSource; onClick?: () => void }> = ({ source, onClick }) => {
  if (!source) return null;
  return (
    <button
      type="button"
      onClick={onClick}
      className="mono mr-1 inline-flex h-4.5 -translate-y-px items-center gap-1 rounded-[5px] bg-inset px-[3px] align-middle text-[10.5px] text-ink-2 shadow-hairline transition-colors duration-150 hover:bg-hover hover:text-ink"
      style={{ animation: "pop-in 250ms cubic-bezier(0.23,1,0.32,1) both" }}
    >
      <SourceAvatar source={source} />
      <span>{source.domain}</span>
    </button>
  );
};

export const StreamingText: React.FC<{
  content: StreamingToken[];
  sources: StreamingSource[];
  followUps?: string[];
  followUpsLabel?: string;
  sourcesLabel?: string;
  onFollowUp?: (text: string, index: number) => void;
  onSource?: (index: number) => void;
  actions?: Array<{ label: string; icon: React.ReactNode; onClick: () => void }>;
}> = ({ content, sources, followUps = [], followUpsLabel = "Follow-ups", sourcesLabel, onFollowUp, onSource, actions = [] }) => {
  const reduce = useMemo(
    () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches,
    []
  );
  const [count, setCount] = useState(reduce ? content.length : 0);
  const [sourcesOpen, setSourcesOpen] = useState(false);
  const done = count >= content.length;

  useEffect(() => {
    if (done) return;
    const t = window.setTimeout(() => setCount((c) => c + 1), WORD_MS);
    return () => window.clearTimeout(t);
  }, [count, done]);

  return (
    <div className="w-full">
      <p className="text-[13.5px] leading-relaxed text-ink" aria-live="off">
        {/* screen readers get the full text at once */}
        <span className="sr-only">{content.map((t) => t.text).join(" ")}</span>
        <span aria-hidden="true">
          {content.slice(0, count).map((token, i) =>
            token.cite !== undefined ? (
              <SourceChip key={i} source={sources[token.cite]} onClick={() => onSource?.(token.cite!)} />
            ) : (
              <span key={i} className="inline" style={reduce ? undefined : { animation: "blur-in 260ms ease-out both" }}>
                {token.text}{" "}
              </span>
            )
          )}
          {!done && (
            <span className="ml-0.5 inline-block h-3 w-0.5 translate-y-0.5 rounded-full bg-ink" style={{ animation: "fade-in 150ms ease-out both" }} />
          )}
        </span>
      </p>

      <div
        className="mt-2 flex items-center gap-0.5 transition-opacity duration-400"
        style={{ opacity: done ? 1 : 0, pointerEvents: done ? "auto" : "none" }}
      >
        {actions.map((a) => (
          <button key={a.label} type="button" aria-label={a.label} title={a.label} onClick={a.onClick} className="icon-button">
            {a.icon}
          </button>
        ))}
        {sources.length > 0 && (
          <button
            type="button"
            aria-expanded={sourcesOpen}
            onClick={() => setSourcesOpen((v) => !v)}
            className="ml-1.5 flex items-center gap-1.5 rounded-[6px] px-1 py-0.5 text-left transition-colors duration-150 hover:bg-hover"
          >
            <span className="flex -space-x-1">
              {sources.map((s) => (
                <SourceAvatar key={s.domain} source={s} size={14} ring />
              ))}
            </span>
            <span className="text-[12px] text-ink-2">{sourcesLabel ?? `${sources.length} sources`}</span>
          </button>
        )}
      </div>

      <div
        className="grid transition-[grid-template-rows,opacity] duration-300"
        style={{
          gridTemplateRows: done && sourcesOpen ? "1fr" : "0fr",
          opacity: done && sourcesOpen ? 1 : 0,
          transitionTimingFunction: "cubic-bezier(0.23, 1, 0.32, 1)",
        }}
      >
        <div className="min-h-0 overflow-hidden">
          <div className="mt-1.5 flex flex-col rounded-[10px] bg-inset p-1 shadow-hairline">
            {sources.map((s, i) => (
              <button
                key={s.domain}
                type="button"
                tabIndex={sourcesOpen ? 0 : -1}
                onClick={() => onSource?.(i)}
                className="flex items-center gap-2 rounded-[6px] px-1.5 py-1 text-left text-[12px] text-ink-2 transition-colors duration-150 hover:bg-hover hover:text-ink"
              >
                <SourceAvatar source={s} size={16} />
                <span className="animated-underline">{s.name}</span>
                <span className="mono ml-auto text-[10.5px] text-ink-3">{s.domain}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {followUps.length > 0 && (
        <div className="mt-2.5 transition-opacity duration-400" style={{ opacity: done ? 1 : 0, pointerEvents: done ? "auto" : "none" }}>
          <p className="text-[12px] font-medium text-ink-2">{followUpsLabel}</p>
          <div className="mt-0.5 flex flex-col">
            {followUps.map((text, i) => (
              <button
                key={text}
                type="button"
                tabIndex={done ? 0 : -1}
                onClick={() => onFollowUp?.(text, i)}
                className="-mx-1.5 flex items-center gap-2 rounded-[7px] border-b border-line px-1.5 py-1.5 text-left text-[12.5px] text-ink transition-colors duration-100 last:border-0 hover:bg-hover-2"
                style={done ? { animation: `fade-up 350ms cubic-bezier(0.23,1,0.32,1) ${i * 90}ms both` } : { opacity: 0 }}
              >
                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="var(--ink-3)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0" aria-hidden="true">
                  <path d="M9 10l-5 5 5 5" />
                  <path d="M20 4v7a4 4 0 0 1-4 4H4" />
                </svg>
                {text}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
