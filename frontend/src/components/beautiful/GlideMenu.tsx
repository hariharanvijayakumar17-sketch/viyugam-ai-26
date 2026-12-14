import React, { useCallback, useLayoutEffect, useRef, useState } from "react";

/* ─────────────────────────────────────────────────────────
 * GLIDE MENU (beautifului.dev primitive)
 * One highlight glides to the hovered / focused row instead
 * of every row toggling its own background. Rows opt in with
 * a `data-menu-row` (or custom selector) attribute.
 * ───────────────────────────────────────────────────────── */

type Box = { top: number; height: number; left: number; width: number };

export const GlideMenu: React.FC<{
  children: React.ReactNode;
  className?: string;
  highlightClassName?: string;
  rowSelector?: string;
  /** keep the highlight on this row when nothing is hovered (e.g. keyboard active row) */
  activeIndex?: number;
  as?: "div" | "ul" | "nav";
} & Omit<React.HTMLAttributes<HTMLElement>, "className" | "children">> = ({
  children,
  className = "",
  highlightClassName = "rounded-[7px] bg-hover-2",
  rowSelector = "[data-menu-row]",
  activeIndex,
  as: Tag = "div",
  ...rest
}) => {
  const ref = useRef<HTMLElement | null>(null);
  const [box, setBox] = useState<Box | null>(null);
  const [visible, setVisible] = useState(false);
  const [animate, setAnimate] = useState(false);

  const moveTo = useCallback((row: Element | null) => {
    const root = ref.current;
    if (!root || !(row instanceof HTMLElement)) return;
    const r = row.getBoundingClientRect();
    const p = root.getBoundingClientRect();
    setBox({ top: r.top - p.top + root.scrollTop, left: r.left - p.left, height: r.height, width: r.width });
  }, []);

  useLayoutEffect(() => {
    if (activeIndex === undefined || !ref.current) return;
    const rows = ref.current.querySelectorAll(rowSelector);
    const row = rows[activeIndex] ?? null;
    if (row) {
      moveTo(row);
      setVisible(true);
    }
  }, [activeIndex, rowSelector, moveTo, children]);

  const onOver = (e: React.SyntheticEvent) => {
    const row = (e.target as Element).closest(rowSelector);
    if (!row || !ref.current?.contains(row) || row.getAttribute("aria-disabled") === "true" || (row as HTMLButtonElement).disabled)
      return;
    moveTo(row);
    // first appearance fades in place; later moves glide
    setAnimate(visible);
    setVisible(true);
  };

  const onLeave = () => {
    if (activeIndex === undefined) setVisible(false);
  };

  return (
    <Tag
      ref={ref as React.Ref<never>}
      className={`relative ${className}`}
      onMouseOver={onOver}
      onFocus={onOver}
      onMouseLeave={onLeave}
      onBlur={(e: React.FocusEvent) => {
        if (!ref.current?.contains(e.relatedTarget as Node)) onLeave();
      }}
      {...rest}
    >
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute z-0 ${highlightClassName}`}
        style={{
          top: box?.top ?? 0,
          left: box?.left ?? 0,
          width: box?.width ?? 0,
          height: box?.height ?? 0,
          opacity: box && visible ? 1 : 0,
          transition: animate
            ? "top 220ms cubic-bezier(0.23,1,0.32,1), height 220ms cubic-bezier(0.23,1,0.32,1), left 220ms cubic-bezier(0.23,1,0.32,1), width 220ms cubic-bezier(0.23,1,0.32,1), opacity 150ms ease"
            : "opacity 150ms ease",
        }}
      />
      {children}
    </Tag>
  );
};
