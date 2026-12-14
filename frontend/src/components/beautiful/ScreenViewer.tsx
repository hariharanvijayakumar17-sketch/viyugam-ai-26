import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

/* ─────────────────────────────────────────────────────────
 * SCREEN VIEWER (beautifului.dev "Agent Screen") — the resting
 * card is a framed capture; hover reveals an "Open" pill; Open
 * expands to a full-viewport viewer (portaled to <body>) that
 * collapses on Esc, backdrop click or the collapse button.
 * ───────────────────────────────────────────────────────── */

const Ico: React.FC<{ children: React.ReactNode; size?: number }> = ({ children, size = 15 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
);

export const openIcon = (
  <>
    <polyline points="15 3 21 3 21 9" />
    <polyline points="9 21 3 21 3 15" />
    <line x1="21" y1="3" x2="14" y2="10" />
    <line x1="3" y1="21" x2="10" y2="14" />
  </>
);
const collapseIcon = (
  <>
    <polyline points="4 14 10 14 10 20" />
    <polyline points="20 10 14 10 14 4" />
    <line x1="14" y1="10" x2="21" y2="3" />
    <line x1="3" y1="21" x2="10" y2="14" />
  </>
);

export const ScreenViewer: React.FC<{
  /** what sits in the resting frame */
  children: React.ReactNode;
  /** full-size media for the expanded viewer */
  media: React.ReactNode;
  title: React.ReactNode;
  badges?: React.ReactNode;
  controls?: React.ReactNode;
  disabled?: boolean;
  className?: string;
  openLabel?: string;
}> = ({ children, media, title, badges, controls, disabled, className = "", openLabel = "Open" }) => {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setOpen(false);
      }
    };
    document.addEventListener("keydown", onKey, true);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    const trigger = triggerRef.current;
    return () => {
      document.removeEventListener("keydown", onKey, true);
      document.body.style.overflow = prev;
      trigger?.focus();
    };
  }, [open]);

  return (
    <>
      <div className={`group/screen relative overflow-hidden ${className}`}>
        {children}
        {!disabled && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-[rgba(0,0,0,0)] transition-colors duration-150 group-hover/screen:bg-[rgba(0,0,0,0.28)] group-focus-within/screen:bg-[rgba(0,0,0,0.28)]">
            <button
              ref={triggerRef}
              type="button"
              onClick={() => setOpen(true)}
              className="btn btn-accent btn-sm pointer-events-auto translate-y-1 opacity-0 transition duration-150 focus-visible:translate-y-0 focus-visible:opacity-100 group-hover/screen:translate-y-0 group-hover/screen:opacity-100"
            >
              <Ico size={14}>{openIcon}</Ico>
              {openLabel}
            </button>
          </div>
        )}
      </div>

      {open &&
        createPortal(
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 sm:p-6" role="dialog" aria-modal="true" aria-label={typeof title === "string" ? title : "Evidence viewer"}>
            <div className="absolute inset-0 bg-black/75" style={{ animation: "fade-in 180ms ease-out both" }} onClick={() => setOpen(false)} />
            <div
              className="relative flex max-h-full w-full max-w-[1100px] flex-col overflow-hidden rounded-[16px] bg-surface p-2 pt-0 shadow-overlay"
              style={{ animation: "pop-in 240ms cubic-bezier(0.23,1,0.32,1) both" }}
            >
              <div className="flex h-11 shrink-0 items-center justify-between gap-3 px-1.5">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="mono truncate text-[13px] font-semibold text-ink">{title}</span>
                  {badges}
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  {controls}
                  <button ref={closeRef} type="button" aria-label="Collapse viewer" title="Collapse (Esc)" onClick={() => setOpen(false)} className="icon-button size-7">
                    <Ico>{collapseIcon}</Ico>
                  </button>
                </div>
              </div>
              <div className="relative min-h-0 flex-1 overflow-auto rounded-[8px] bg-black">{media}</div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
};
