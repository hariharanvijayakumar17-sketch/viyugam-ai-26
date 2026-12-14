import React, { useState } from "react";

/* ─────────────────────────────────────────────────────────
 * TASK ROWS (beautifului.dev) — capsule rows with a status
 * badge (spinner ring → check / failed), amount, status
 * pill and an expandable detail drawer. Status comes from
 * real data; only the reveal is animated.
 * ───────────────────────────────────────────────────────── */

export type TaskStatus = "done" | "running" | "failed" | "pending" | "hold";

export type TaskRow = {
  key: string;
  label: React.ReactNode;
  amount?: React.ReactNode;
  status: TaskStatus;
  step?: number;
  details?: Array<{ label: React.ReactNode; meta?: React.ReactNode }>;
  /** custom drawer body — rendered after `details` */
  body?: React.ReactNode;
};

export const SpinnerRing: React.FC<{ active?: boolean; children?: React.ReactNode; size?: number }> = ({
  active,
  children,
  size = 24,
}) => {
  const stroke = 2;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <span className="relative inline-flex shrink-0 items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="absolute inset-0" style={active ? { animation: "spin 1.1s linear infinite" } : undefined} aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--line-strong)" strokeWidth={stroke} />
        {active && (
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke="var(--accent)"
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={`${c * 0.28} ${c * 0.72}`}
          />
        )}
      </svg>
      <span className="relative text-[10.5px] font-semibold tabular-nums text-ink">{children}</span>
    </span>
  );
};

export const StatusBadge: React.FC<{ tone: "red" | "green" | "orange"; children: React.ReactNode; size?: number }> = ({
  tone,
  children,
  size = 22,
}) => (
  <span
    className={`flex shrink-0 items-center justify-center rounded-full text-white ${
      tone === "red" ? "bg-red" : tone === "orange" ? "bg-orange" : "bg-green"
    }`}
    style={{ width: size, height: size, animation: "pop-in 300ms cubic-bezier(0.23,1,0.32,1) both" }}
  >
    {children}
  </span>
);

export const XIcon = (
  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" aria-hidden="true">
    <path d="M18 6L6 18M6 6l12 12" />
  </svg>
);
export const CheckIcon = (
  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M20 6L9 17l-5-5" />
  </svg>
);
const BangIcon = (
  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" aria-hidden="true">
    <path d="M12 6v8M12 18.5v.01" />
  </svg>
);

const PILL: Partial<Record<TaskStatus, { label: string; cls: string }>> = {
  done: { label: "Completed", cls: "bg-green-tint text-green" },
  failed: { label: "Failed", cls: "bg-red-tint text-red" },
  hold: { label: "Review", cls: "bg-orange-tint text-orange" },
};

export function badgeFor(status: TaskStatus, step?: number) {
  if (status === "done") return <StatusBadge tone="green">{CheckIcon}</StatusBadge>;
  if (status === "failed") return <StatusBadge tone="red">{XIcon}</StatusBadge>;
  if (status === "hold") return <StatusBadge tone="orange">{BangIcon}</StatusBadge>;
  return <SpinnerRing active={status === "running"}>{step}</SpinnerRing>;
}

export const TaskRows: React.FC<{
  rows: TaskRow[];
  variant?: "Capsules" | "List";
  className?: string;
  /** rows open on first render (e.g. running / failed) */
  initiallyOpen?: string[];
}> = ({ rows, variant = "Capsules", className = "", initiallyOpen = [] }) => {
  const [openMap, setOpenMap] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(initiallyOpen.map((k) => [k, true]))
  );
  const list = variant === "List";

  return (
    <div
      className={`flex w-full flex-col ${list ? "gap-0 overflow-hidden rounded-card bg-surface shadow-card" : "gap-2"} ${className}`}
    >
      {rows.map((row, i) => {
        const open = Boolean(openMap[row.key]);
        const expandable = Boolean(row.details?.length || row.body);
        const pill = PILL[row.status];
        return (
          <div
            key={row.key}
            className={`self-stretch overflow-hidden transition-[border-radius,background-color] duration-300 ${
              list ? "border-b border-line last:border-0 hover:bg-hover" : "bg-surface shadow-card hover:bg-inset"
            }`}
            style={{
              borderRadius: list ? 0 : open ? 14 : 22,
              animation: `fade-up 450ms cubic-bezier(0.23,1,0.32,1) ${Math.min(i, 10) * 60}ms both`,
            }}
          >
            <button
              type="button"
              aria-expanded={expandable ? open : undefined}
              disabled={!expandable}
              onClick={() => setOpenMap((m) => ({ ...m, [row.key]: !open }))}
              className="flex h-11 w-full items-center gap-2.5 px-2.5 text-left disabled:cursor-default"
            >
              <span className="flex size-6 shrink-0 items-center justify-center">{badgeFor(row.status, row.step)}</span>
              <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-ink">{row.label}</span>
              {row.amount !== undefined && <span className="mono shrink-0 text-[12px] text-ink-2">{row.amount}</span>}
              {pill && (
                <span
                  key={row.status}
                  className={`hidden h-5.5 shrink-0 items-center rounded-full px-2 text-[11.5px] font-medium sm:inline-flex ${pill.cls}`}
                  style={{ animation: "fade-in 200ms ease-out both" }}
                >
                  {pill.label}
                </span>
              )}
              {expandable && (
                <span aria-hidden="true" className="-ml-1 flex size-7 shrink-0 items-center justify-center rounded-full text-ink-3">
                  <svg
                    width="15"
                    height="15"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="transition-transform duration-300"
                    style={{ transform: open ? "rotate(180deg)" : "rotate(0)" }}
                  >
                    <path d="M6 9l6 6 6-6" />
                  </svg>
                </span>
              )}
            </button>

            {expandable && (
              <div
                className="grid transition-[grid-template-rows,opacity] duration-300"
                style={{
                  gridTemplateRows: open ? "1fr" : "0fr",
                  opacity: open ? 1 : 0,
                  transitionTimingFunction: "cubic-bezier(0.23, 1, 0.32, 1)",
                }}
              >
                <div className="min-h-0 overflow-hidden">
                  <div className="mb-2.5 grid grid-cols-[24px_minmax(0,1fr)] gap-2.5 px-2.5">
                    <span aria-hidden="true" className="mx-auto h-full w-px bg-line" />
                    <div className="flex min-w-0 flex-col gap-1.5">
                      {row.details?.map((d, j) => (
                        <div
                          key={j}
                          className="flex items-center justify-between gap-3"
                          style={open ? { animation: `fade-up 300ms cubic-bezier(0.23,1,0.32,1) ${120 + j * 100}ms both` } : undefined}
                        >
                          <span className="min-w-0 text-[12px] text-ink-2">{d.label}</span>
                          {d.meta !== undefined && <span className="mono shrink-0 text-[11.5px] text-ink-3">{d.meta}</span>}
                        </div>
                      ))}
                      {row.body}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};
