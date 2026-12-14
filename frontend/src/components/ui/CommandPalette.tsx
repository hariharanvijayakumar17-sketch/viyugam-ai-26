import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { CornerDownLeft, Search, type LucideIcon } from "lucide-react";
import { GlideMenu } from "../beautiful/GlideMenu";

export interface PaletteCommand {
  id: string;
  label: string;
  group: string;
  icon: LucideIcon;
  shortcut?: string;
  keywords?: string;
  disabled?: boolean;
  tone?: "ok" | "warn" | "danger";
  run: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  commands: PaletteCommand[];
  contextLabel?: string;
}

const TONE: Record<NonNullable<PaletteCommand["tone"]>, string> = {
  ok: "text-ok",
  warn: "text-warn",
  danger: "text-danger",
};

/**
 * Agent command palette (⌘K or /). Replaces the old always-visible prompt bar,
 * which overlapped the workspace. Fully keyboard driven: ↑/↓ to move, Enter
 * to run, Esc to close; focus is trapped while open and restored afterwards.
 */
export const CommandPalette: React.FC<CommandPaletteProps> = ({
  open,
  onClose,
  commands,
  contextLabel,
}) => {
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const restoreRef = useRef<HTMLElement | null>(null);
  const listId = useId();

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase().replace(/^\//, "");
    if (!q) return commands;
    return commands.filter((c) =>
      `${c.label} ${c.group} ${c.keywords ?? ""}`.toLowerCase().includes(q)
    );
  }, [commands, query]);

  useEffect(() => {
    if (open) {
      restoreRef.current = document.activeElement as HTMLElement | null;
      setQuery("");
      setActive(0);
      requestAnimationFrame(() => inputRef.current?.focus());
    } else {
      restoreRef.current?.focus?.();
    }
  }, [open]);

  useEffect(() => setActive(0), [query]);

  useEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>(`[data-idx="${active}"]`);
    el?.scrollIntoView({ block: "nearest" });
  }, [active]);

  if (!open) return null;

  const runAt = (idx: number) => {
    const cmd = filtered[idx];
    if (!cmd || cmd.disabled) return;
    onClose();
    // Let the dialog unmount and focus restore before running the action.
    window.setTimeout(cmd.run, 0);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      onClose();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((i) => (filtered.length ? (i + 1) % filtered.length : 0));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => (filtered.length ? (i - 1 + filtered.length) % filtered.length : 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      runAt(active);
    } else if (e.key === "Tab") {
      // Only one focusable control lives in the dialog: keep focus there.
      e.preventDefault();
    }
  };

  let lastGroup = "";

  return (
    <div className="fixed inset-0 z-[90] flex items-start justify-center px-4 pt-[12vh]">
      <div
        className="animate-fade absolute inset-0 bg-black/60 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Command palette"
        onKeyDown={onKeyDown}
        className="animate-pop relative w-full max-w-xl overflow-hidden rounded-card bg-surface shadow-overlay"
      >
        <div className="flex items-center gap-3 border-b border-line px-4">
          <Search className="h-4 w-4 shrink-0 text-ink2" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Type a command or search…"
            className="h-11 flex-1 bg-transparent text-[14px] text-ink outline-none placeholder:text-ink-3 focus-visible:outline-none"
            role="combobox"
            aria-expanded="true"
            aria-controls={listId}
            aria-activedescendant={filtered[active] ? `${listId}-${filtered[active].id}` : undefined}
            aria-label="Search commands"
          />
          {contextLabel && <span className="badge badge-accent mono hidden sm:inline-flex">{contextLabel}</span>}
          <kbd className="kbd">Esc</kbd>
        </div>

        <div ref={listRef} id={listId} role="listbox" className="max-h-[52vh] overflow-y-auto p-1.5">
          {filtered.length === 0 && (
            <div className="flex flex-col items-center justify-center gap-1 px-4 py-8" style={{ animation: "fade-in 250ms ease-out both" }}>
              <span className="mb-1.5 flex size-8 items-center justify-center rounded-control bg-inset text-ink-3 shadow-hairline">
                <Search className="h-[15px] w-[15px]" aria-hidden="true" />
              </span>
              <span className="text-[13px] font-medium text-ink">No results found</span>
              <span className="text-[12px] text-ink-3">No command matches “{query}”. Adjust your search to try again.</span>
            </div>
          )}
          <GlideMenu role="presentation" activeIndex={filtered.length ? active : undefined} highlightClassName="rounded-[6px] bg-hover-2">
          {filtered.map((cmd, idx) => {
            const header = cmd.group !== lastGroup ? cmd.group : null;
            lastGroup = cmd.group;
            const Icon = cmd.icon;
            const isActive = idx === active;
            return (
              <React.Fragment key={cmd.id}>
                {header && <div className="relative z-10 px-2.5 pb-1 pt-3 text-[11.5px] font-medium text-ink-3 first:pt-1">{header}</div>}
                <div
                  id={`${listId}-${cmd.id}`}
                  role="option"
                  aria-selected={isActive}
                  aria-disabled={cmd.disabled || undefined}
                  data-idx={idx}
                  data-menu-row
                  onMouseMove={() => setActive(idx)}
                  onClick={() => runAt(idx)}
                  className={`relative z-10 flex h-9 cursor-pointer items-center gap-2.5 rounded-[6px] px-2.5 text-[13px] transition-colors duration-100 ${
                    isActive ? "text-ink" : "text-ink-2"
                  } ${cmd.disabled ? "cursor-not-allowed opacity-40" : ""}`}
                >
                  <Icon
                    className={`h-4 w-4 shrink-0 ${cmd.tone ? TONE[cmd.tone] : "text-ink2"}`}
                    aria-hidden="true"
                  />
                  <span className="flex-1 truncate">{cmd.label}</span>
                  {cmd.shortcut && <kbd className="kbd">{cmd.shortcut}</kbd>}
                  {isActive && !cmd.shortcut && (
                    <CornerDownLeft className="h-3.5 w-3.5 text-ink2" aria-hidden="true" />
                  )}
                </div>
              </React.Fragment>
            );
          })}
          </GlideMenu>
        </div>

        <div className="flex items-center gap-4 border-t border-line px-4 py-2.5 text-xs text-ink2">
          <span className="flex items-center gap-1.5">
            <kbd className="kbd">↑</kbd>
            <kbd className="kbd">↓</kbd> navigate
          </span>
          <span className="flex items-center gap-1.5">
            <kbd className="kbd">↵</kbd> run
          </span>
          <span className="ml-auto">Every verdict is hash-chained to the audit ledger</span>
        </div>
      </div>
    </div>
  );
};
