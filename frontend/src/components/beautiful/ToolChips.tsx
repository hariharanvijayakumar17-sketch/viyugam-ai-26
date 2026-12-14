import React, { useId, useState } from "react";

/* ─────────────────────────────────────────────────────────
 * TOOL CHIPS (beautifului.dev) — an agent run as compact
 * rows: tool calls with inline chips, then artifact chips.
 * Hover a row to reveal its chevron; every row expands to
 * show what the tool actually did.
 * ───────────────────────────────────────────────────────── */

const Icons: Record<string, React.ReactNode> = {
  think: <path d="M12 2l2.4 7.2L22 12l-7.6 2.8L12 22l-2.4-7.2L2 12l7.6-2.8z" />,
  write: (
    <g fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M17 3a2.8 2.8 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5z" />
    </g>
  ),
  run: (
    <g fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 17l6-5-6-5M12 19h8" />
    </g>
  ),
  read: (
    <g fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <path d="M14 2v6h6" />
    </g>
  ),
  hash: (
    <g fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <path d="M4 9h16M4 15h16M10 3 8 21M16 3l-2 18" />
    </g>
  ),
};

export type ToolDetailLine = { text: string; tone?: "add" | "del" };
export type ToolStep = {
  icon: keyof typeof Icons | string;
  label: string;
  chip: string;
  mono?: boolean;
  detailMono?: boolean;
  detail: ToolDetailLine[];
};
export type ToolArtifact = { file: string; meta?: string; tone?: "add" | "del" | "muted" };

export const ToolChips: React.FC<{
  steps: ToolStep[];
  artifacts?: ToolArtifact[];
  header?: string;
  defaultOpen?: boolean;
  className?: string;
}> = ({ steps, artifacts, header, defaultOpen = true, className = "" }) => {
  const [open, setOpen] = useState(defaultOpen);
  const [openRows, setOpenRows] = useState<Set<string>>(new Set());
  const id = useId();

  const toggleRow = (label: string) =>
    setOpenRows((current) => {
      const next = new Set(current);
      if (next.has(label)) next.delete(label);
      else next.add(label);
      return next;
    });

  return (
    <div className={`w-full ${className}`}>
      {header && (
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen((v) => !v)}
          className="-mx-1.5 flex w-fit items-center gap-1.5 rounded-control px-1.5 py-1 text-[12.5px] text-ink-2 transition-colors duration-100 hover:bg-hover-2"
        >
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="transition-transform duration-200" style={{ transform: open ? "rotate(0deg)" : "rotate(-90deg)" }} aria-hidden="true">
            <path d="M6 9l6 6 6-6" />
          </svg>
          <span className="tabular-nums">{header}</span>
        </button>
      )}

      <div
        id={id}
        className="grid transition-[grid-template-rows,opacity] duration-300"
        style={{ gridTemplateRows: open ? "1fr" : "0fr", opacity: open ? 1 : 0 }}
      >
        <div className="-mx-1 min-h-0 overflow-hidden px-1.5 pb-1">
          <div className={`flex flex-col gap-1 ${header ? "mt-1.5" : ""}`}>
            {steps.map((row, i) => {
              const rowOpen = openRows.has(row.label);
              return (
                <div key={row.label} style={{ animation: `fade-up 300ms cubic-bezier(0.23,1,0.32,1) ${Math.min(i, 8) * 70}ms both` }}>
                  <button
                    type="button"
                    aria-expanded={rowOpen}
                    onClick={() => toggleRow(row.label)}
                    className="group/row -mx-[3px] flex h-7 w-[calc(100%+6px)] min-w-0 items-center gap-2 rounded-control px-[3px] text-left transition-colors duration-100 hover:bg-hover-2"
                  >
                    <span className="relative flex size-4 shrink-0 items-center justify-center text-ink-3">
                      <svg
                        width="13"
                        height="13"
                        viewBox="0 0 24 24"
                        fill={row.icon === "think" ? "currentColor" : "none"}
                        stroke="currentColor"
                        className={`transition-opacity duration-100 group-hover/row:opacity-0 ${rowOpen ? "opacity-0" : ""}`}
                        aria-hidden="true"
                      >
                        {Icons[row.icon] ?? Icons.run}
                      </svg>
                      <svg
                        width="12"
                        height="12"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        className={`absolute transition-[opacity,transform] duration-150 group-hover/row:opacity-100 ${rowOpen ? "opacity-100" : "opacity-0"}`}
                        style={{ transform: rowOpen ? "rotate(0deg)" : "rotate(-90deg)" }}
                        aria-hidden="true"
                      >
                        <path d="M6 9l6 6 6-6" />
                      </svg>
                    </span>
                    <span className="shrink-0 text-[12.5px] font-medium text-ink">{row.label}</span>
                    <span
                      className={`inline-flex h-5.5 min-w-0 flex-1 items-center truncate rounded-chip bg-field px-1.5 text-[11.5px] text-ink-2 shadow-hairline ${
                        row.mono ? "mono" : ""
                      }`}
                    >
                      <span className="truncate">{row.chip}</span>
                    </span>
                  </button>

                  <div
                    className="grid transition-[grid-template-rows,opacity] duration-300"
                    style={{
                      gridTemplateRows: rowOpen ? "1fr" : "0fr",
                      opacity: rowOpen ? 1 : 0,
                      transitionTimingFunction: "cubic-bezier(0.23, 1, 0.32, 1)",
                    }}
                  >
                    <div className="min-h-0 overflow-hidden">
                      <div className="mb-1 ml-2 mt-0.5 flex flex-col gap-0.5 border-l border-line py-0.5 pl-3.5">
                        {row.detail.map((line) => (
                          <span
                            key={line.text}
                            className={`truncate text-[11.5px] leading-[1.6] ${row.detailMono ? "mono" : ""} ${
                              line.tone === "add" ? "text-green" : line.tone === "del" ? "text-red" : "text-ink-2"
                            }`}
                          >
                            {line.text}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {artifacts && artifacts.length > 0 && (
            <div className="mt-2.5 flex max-w-full flex-wrap gap-1.5 border-t border-line pt-2.5">
              {artifacts.map((a, i) => (
                <span
                  key={a.file}
                  className="mono inline-flex h-7 max-w-full items-center gap-2 rounded-chip bg-surface px-2 text-[11.5px] text-ink shadow-btn"
                  style={{ animation: `pop-in 250ms cubic-bezier(0.23,1,0.32,1) ${i * 80}ms both` }}
                >
                  <span className="min-w-0 truncate">{a.file}</span>
                  {a.meta && (
                    <span className={`shrink-0 tabular-nums ${a.tone === "del" ? "text-red" : a.tone === "muted" ? "text-ink-3" : "text-green"}`}>
                      {a.meta}
                    </span>
                  )}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
