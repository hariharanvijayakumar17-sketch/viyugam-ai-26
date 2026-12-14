import React, { useEffect, useRef, useState } from "react";
import {
  Command,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  ShieldCheck,
  X,
  type LucideIcon,
} from "lucide-react";
import type { ForensicCase, OfficerProfile } from "../../types/forensic";
import { BrandMark } from "./primitives";

export interface NavItem {
  id: string;
  label: string;
  icon: LucideIcon;
  badge?: React.ReactNode;
  disabled?: boolean;
}

interface AppShellProps {
  officer: OfficerProfile;
  activeCase?: ForensicCase | null;
  merkleRoot?: string;
  hardwareTier?: string;
  nav: NavItem[];
  current: string;
  onNavigate: (id: string) => void;
  onLogout: () => void;
  onOpenPalette?: () => void;
  children: React.ReactNode;
}

const COLLAPSE_KEY = "vg.sidebar.collapsed";

function initials(name: string) {
  return name
    .replace(/\(.*?\)/g, "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(-2)
    .map((p) => p[0]?.toUpperCase())
    .join("");
}

/**
 * Application frame. Desktop: full-height sticky sidebar that collapses to an
 * icon rail (remembered locally). Mobile: compact top bar + slide-in drawer,
 * so the sidebar never squeezes the content or causes horizontal scroll.
 */
export const AppShell: React.FC<AppShellProps> = ({
  officer,
  activeCase,
  merkleRoot,
  hardwareTier,
  nav,
  current,
  onNavigate,
  onLogout,
  onOpenPalette,
  children,
}) => {
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return window.localStorage.getItem(COLLAPSE_KEY) === "1";
    } catch {
      return false;
    }
  });
  const [drawerOpen, setDrawerOpen] = useState(false);
  const drawerRef = useRef<HTMLDivElement>(null);
  const menuBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(COLLAPSE_KEY, collapsed ? "1" : "0");
    } catch {
      /* storage unavailable — ignore */
    }
  }, [collapsed]);

  // Drawer: Esc closes, focus moves in and is restored on close, body scroll locked.
  useEffect(() => {
    if (!drawerOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    drawerRef.current?.querySelector<HTMLElement>("button, a")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDrawerOpen(false);
    };
    window.addEventListener("keydown", onKey);
    const menuBtn = menuBtnRef.current;
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
      menuBtn?.focus();
    };
  }, [drawerOpen]);

  const go = (id: string) => {
    setDrawerOpen(false);
    onNavigate(id);
  };

  const renderNav = (isCollapsed: boolean) => (
    <nav aria-label="Primary" className="flex-1 overflow-y-auto px-3 py-3">
      <ul className="space-y-0.5">
        {nav.map((item) => {
          const active = current === item.id;
          const Icon = item.icon;
          return (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => go(item.id)}
                disabled={item.disabled}
                aria-current={active ? "page" : undefined}
                title={isCollapsed ? item.label : undefined}
                className={`group relative flex h-9 w-full items-center gap-3 rounded-md px-2.5 text-sm transition-colors duration-fast ${
                  active
                    ? "bg-white/[0.07] font-medium text-ink0"
                    : "text-ink1 hover:bg-white/[0.04] hover:text-ink0"
                } ${isCollapsed ? "justify-center px-0" : ""} disabled:opacity-40`}
              >
                {active && (
                  <span
                    className="absolute left-0 top-1/2 h-4 w-[3px] -translate-x-3 -translate-y-1/2 rounded-r-full bg-accent"
                    aria-hidden="true"
                  />
                )}
                <Icon
                  className={`h-4 w-4 shrink-0 transition-colors duration-fast ${
                    active ? "text-accentSoft" : "text-ink2 group-hover:text-ink1"
                  }`}
                  aria-hidden="true"
                />
                {!isCollapsed && (
                  <>
                    <span className="flex-1 truncate text-left">{item.label}</span>
                    {item.badge}
                  </>
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );

  const renderCaseCard = () =>
    activeCase ? (
      <div className="mx-3 mt-1 rounded-md border border-white/[0.07] bg-surface px-3 py-2.5">
        <div className="eyebrow">Active FIR</div>
        <div className="mono mt-1 truncate text-sm font-medium text-ink0">{activeCase.fir_number}</div>
        <div className="truncate text-xs text-ink2">{activeCase.police_station}</div>
        {merkleRoot && (
          <div className="mono mt-1.5 truncate text-2xs text-ink2" title={`RFC 6962 Merkle root: ${merkleRoot}`}>
            root {merkleRoot.slice(0, 10)}…{merkleRoot.slice(-6)}
          </div>
        )}
      </div>
    ) : null;

  const renderFooter = (isCollapsed: boolean) => (
    <div className="space-y-2 border-t border-white/[0.06] p-3">
      {!isCollapsed && (
        <div className="flex items-center gap-2 rounded-md px-1 text-xs">
          <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-ok" aria-hidden="true" />
          <span className="truncate text-ok">Air-gapped</span>
          {hardwareTier && <span className="mono ml-auto truncate text-2xs text-ink2">{hardwareTier}</span>}
        </div>
      )}
      <div className={`flex items-center gap-2.5 rounded-md p-1.5 ${isCollapsed ? "justify-center" : ""}`}>
        <span
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-surface3 text-xs font-semibold text-ink0 ring-1 ring-inset ring-white/10"
          title={isCollapsed ? `${officer.full_name} · ${officer.role}` : undefined}
        >
          {initials(officer.full_name) || "?"}
        </span>
        {!isCollapsed && (
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-medium text-ink0">{officer.full_name}</div>
            <div className="mono truncate text-2xs text-ink2">
              {officer.badge_id} · {officer.role}
            </div>
          </div>
        )}
        {!isCollapsed && (
          <button
            type="button"
            onClick={onLogout}
            className="btn btn-ghost btn-sm btn-icon shrink-0"
            aria-label="Lock workstation and sign out"
            title="Lock workstation"
          >
            <LogOut className="h-4 w-4" />
          </button>
        )}
      </div>
      {isCollapsed && (
        <button
          type="button"
          onClick={onLogout}
          className="btn btn-ghost btn-icon w-full"
          aria-label="Lock workstation and sign out"
          title="Lock workstation"
        >
          <LogOut className="h-4 w-4" />
        </button>
      )}
    </div>
  );

  return (
    <div className="flex min-h-screen">
      <a
        href="#main"
        className="sr-only z-[200] rounded-md bg-accent px-3 py-2 text-sm text-white focus:not-sr-only focus:fixed focus:left-3 focus:top-3"
      >
        Skip to content
      </a>

      {/* Desktop sidebar */}
      <aside
        className={`sticky top-0 hidden h-screen shrink-0 flex-col border-r border-white/[0.06] bg-rail transition-[width] duration-slow ease-out lg:flex ${
          collapsed ? "w-[68px]" : "w-[252px]"
        }`}
      >
        <div className={`flex h-14 items-center gap-2.5 px-4 ${collapsed ? "justify-center px-0" : ""}`}>
          <BrandMark size={28} />
          {!collapsed && (
            <div className="min-w-0 flex-1 leading-tight">
              <div className="truncate text-sm font-semibold tracking-tight text-ink0">VIYUGAM AI</div>
              <div className="truncate text-2xs text-ink2">வியூகம் · Agentic forensics</div>
            </div>
          )}
        </div>

        {!collapsed && onOpenPalette && (
          <div className="px-3 pb-1">
            <button
              type="button"
              onClick={onOpenPalette}
              className="flex h-9 w-full items-center gap-2 rounded-md border border-white/[0.08] bg-surface px-2.5 text-sm text-ink2 transition-colors duration-fast hover:border-white/[0.14] hover:text-ink1"
            >
              <Command className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="flex-1 text-left">Commands</span>
              <kbd className="kbd">⌘K</kbd>
            </button>
          </div>
        )}

        {!collapsed && renderCaseCard()}
        {renderNav(collapsed)}

        <div className={`px-3 pb-1 ${collapsed ? "flex justify-center" : ""}`}>
          <button
            type="button"
            onClick={() => setCollapsed((v) => !v)}
            className={`btn btn-ghost btn-sm ${collapsed ? "btn-icon" : "w-full justify-start"}`}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-expanded={!collapsed}
          >
            {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
            {!collapsed && <span>Collapse</span>}
          </button>
        </div>
        {renderFooter(collapsed)}
      </aside>

      {/* Mobile drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-[80] lg:hidden">
          <div className="animate-fade absolute inset-0 bg-black/60" onClick={() => setDrawerOpen(false)} aria-hidden="true" />
          <div
            ref={drawerRef}
            role="dialog"
            aria-modal="true"
            aria-label="Navigation"
            className="animate-drawer relative flex h-full w-[284px] max-w-[85vw] flex-col border-r border-white/[0.08] bg-rail shadow-pop"
          >
            <div className="flex h-14 items-center gap-2.5 px-4">
              <BrandMark size={28} />
              <div className="flex-1 text-sm font-semibold">VIYUGAM AI</div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="btn btn-ghost btn-icon"
                aria-label="Close navigation"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {renderCaseCard()}
            {renderNav(false)}
            {renderFooter(false)}
          </div>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile top bar */}
        <header className="sticky top-0 z-40 flex h-14 items-center gap-2 border-b border-white/[0.06] bg-canvas/85 px-3 backdrop-blur-md lg:hidden">
          <button
            ref={menuBtnRef}
            type="button"
            onClick={() => setDrawerOpen(true)}
            className="btn btn-ghost btn-icon"
            aria-label="Open navigation"
            aria-expanded={drawerOpen}
          >
            <Menu className="h-5 w-5" />
          </button>
          <BrandMark size={24} />
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-semibold">
              {activeCase ? <span className="mono">{activeCase.fir_number}</span> : "VIYUGAM AI"}
            </div>
          </div>
          {onOpenPalette && (
            <button type="button" onClick={onOpenPalette} className="btn btn-ghost btn-icon" aria-label="Open command palette">
              <Command className="h-4 w-4" />
            </button>
          )}
        </header>

        <main id="main" tabIndex={-1} className="flex min-w-0 flex-1 flex-col outline-none">
          {children}
        </main>
      </div>
    </div>
  );
};
