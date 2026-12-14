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
import { GlideMenu } from "../beautiful/GlideMenu";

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

/* SidebarNav rows: fixed 224px content inside a clipping aside, so icons
   never move while the width animates and labels fade with an offset. */
const copyCls = (isCollapsed: boolean) =>
  `sidebar-copy transition-[opacity,transform] duration-[180ms] ease-snap ${
    isCollapsed ? "pointer-events-none -translate-x-2 opacity-0" : "translate-x-0 opacity-100"
  }`;

const RailButton: React.FC<{
  icon: LucideIcon;
  label: string;
  active?: boolean;
  disabled?: boolean;
  count?: React.ReactNode;
  trailing?: React.ReactNode;
  isCollapsed: boolean;
  onClick: () => void;
}> = ({ icon: Icon, label, active, disabled, count, trailing, isCollapsed, onClick }) => (
  <button
    data-row
    type="button"
    onClick={onClick}
    disabled={disabled}
    aria-current={active ? "page" : undefined}
    title={isCollapsed ? label : undefined}
    className={`relative z-10 mx-2 flex h-8 w-[208px] items-center rounded-[8px] px-2 text-left transition-[background-color,color,transform] duration-150 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40 ${
      active ? "bg-hover-2 group-hover/glide:bg-transparent" : ""
    }`}
  >
    <span className={`flex size-5 shrink-0 items-center justify-center ${active ? "text-ink" : "text-ink-2"}`}>
      <Icon className="h-[17px] w-[17px]" strokeWidth={1.9} aria-hidden="true" />
    </span>
    <span className={`ml-2 min-w-0 flex-1 truncate text-[13.5px] font-medium ${active ? "text-ink" : "text-ink-2"} ${copyCls(isCollapsed)}`}>
      {label}
    </span>
    {count !== undefined && count !== null && <span className={`mr-1 shrink-0 ${copyCls(isCollapsed)}`}>{count}</span>}
    {trailing && <span className={`shrink-0 ${copyCls(isCollapsed)}`}>{trailing}</span>}
  </button>
);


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
    <nav aria-label="Primary" className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden py-1">
      <GlideMenu rowSelector="[data-row]" highlightClassName="rounded-[8px] bg-hover-2" className="group/glide flex flex-col gap-px">
        {nav.map((item) => (
          <RailButton
            key={item.id}
            icon={item.icon}
            label={item.label}
            active={current === item.id}
            disabled={item.disabled}
            count={item.badge}
            isCollapsed={isCollapsed}
            onClick={() => go(item.id)}
          />
        ))}
      </GlideMenu>
    </nav>
  );

  const renderCaseCard = (isCollapsed: boolean) =>
    activeCase ? (
      <div className={`mx-2 mb-2 mt-3 w-[208px] ${copyCls(isCollapsed)}`} aria-hidden={isCollapsed}>
        <div className="flex h-7 items-center px-2 text-[12px] font-medium text-ink-3">Active FIR</div>
        <div className="rounded-[10px] bg-inset px-2.5 py-2 shadow-hairline">
          <div className="mono truncate text-[12.5px] font-medium text-ink">{activeCase.fir_number}</div>
          <div className="truncate text-[11.5px] text-ink-3">{activeCase.police_station.replace(" [SYNTHETIC DEMO]", "")}</div>
          {merkleRoot && (
            <div className="mono mt-1 truncate text-[10.5px] text-ink-3" title={`RFC 6962 Merkle root: ${merkleRoot}`}>
              root {merkleRoot.slice(0, 10)}…{merkleRoot.slice(-6)}
            </div>
          )}
        </div>
      </div>
    ) : null;

  const renderFooter = (isCollapsed: boolean) => (
    <div className="mx-2 mt-2 w-[208px] border-t border-line pb-2 pt-2">
      <div className={`flex h-7 items-center gap-1.5 px-2 text-[11.5px] ${copyCls(isCollapsed)}`}>
        <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-green" aria-hidden="true" />
        <span className="text-green">Air-gapped</span>
        {hardwareTier && <span className="mono ml-auto truncate text-[10.5px] text-ink-3">{hardwareTier}</span>}
      </div>
      <div className="flex h-10 items-center gap-2 rounded-[8px] px-1">
        <span
          className="flex size-7 shrink-0 items-center justify-center rounded-full bg-field text-[11px] font-semibold text-ink shadow-hairline"
          title={isCollapsed ? `${officer.full_name} · ${officer.role}` : undefined}
        >
          {initials(officer.full_name) || "?"}
        </span>
        <div className={`min-w-0 flex-1 ${copyCls(isCollapsed)}`}>
          <div className="truncate text-[12.5px] font-medium text-ink">{officer.full_name}</div>
          <div className="mono truncate text-[10.5px] text-ink-3">
            {officer.badge_id} · {officer.role}
          </div>
        </div>
        <button
          type="button"
          onClick={onLogout}
          tabIndex={isCollapsed ? -1 : 0}
          className={`icon-button size-7 shrink-0 ${copyCls(isCollapsed)}`}
          aria-label="Lock workstation and sign out"
          title="Lock workstation"
        >
          <LogOut className="h-4 w-4" />
        </button>
      </div>
      {isCollapsed && (
        <button
          type="button"
          onClick={onLogout}
          className="icon-button mt-1 size-9 translate-x-0"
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

      {/* Desktop sidebar — beautifului.dev SidebarNav */}
      <aside
        data-sidebar-collapsed={collapsed}
        aria-label="Workspace navigation"
        className="sticky top-0 hidden h-screen shrink-0 overflow-hidden border-r border-line bg-rail lg:flex"
        style={{
          width: collapsed ? 52 : 224,
          transition: "width 280ms cubic-bezier(0.16, 1, 0.3, 1)",
        }}
      >
        <div className="flex min-h-0 w-[224px] shrink-0 flex-col pt-2">
          <div className="relative mb-2.5 h-10 shrink-0">
            <div
              className={`absolute left-2 top-1 flex h-8 w-[164px] items-center gap-2 rounded-[8px] px-1.5 ${
                collapsed ? "pointer-events-none" : ""
              }`}
              aria-hidden={collapsed}
            >
              <span className={`transition-opacity duration-150 ${collapsed ? "opacity-0" : "opacity-100"}`}>
                <BrandMark size={22} />
              </span>
              <span className={`min-w-0 flex-1 leading-tight ${copyCls(collapsed)}`}>
                <span className="block truncate text-[13.5px] font-semibold tracking-tight text-ink">VIYUGAM AI</span>
              </span>
            </div>
            <button
              type="button"
              aria-label="Collapse sidebar"
              aria-hidden={collapsed}
              tabIndex={collapsed ? -1 : 0}
              onClick={() => setCollapsed(true)}
              className={`absolute right-2 top-1 flex size-8 items-center justify-center rounded-[8px] text-ink-3 transition-[opacity,background-color,color] duration-150 hover:bg-hover-2 hover:text-ink ${
                collapsed ? "pointer-events-none opacity-0" : "opacity-100"
              }`}
              title="Collapse sidebar"
            >
              <PanelLeftClose className="h-[17px] w-[17px]" />
            </button>
            <button
              type="button"
              aria-label="Expand sidebar"
              aria-hidden={!collapsed}
              tabIndex={collapsed ? 0 : -1}
              onClick={() => setCollapsed(false)}
              className={`absolute left-2 top-0.5 flex size-9 items-center justify-center rounded-[8px] text-ink-3 transition-[opacity,background-color,color] duration-150 hover:bg-hover-2 hover:text-ink ${
                collapsed ? "opacity-100" : "pointer-events-none opacity-0"
              }`}
              title="Expand sidebar"
            >
              <PanelLeftOpen className="h-[17px] w-[17px]" />
            </button>
          </div>

          {onOpenPalette && (
            <GlideMenu rowSelector="[data-row]" highlightClassName="rounded-[8px] bg-hover-2" className="group/glide flex flex-col gap-px">
              <RailButton
                icon={Command}
                label="Commands"
                isCollapsed={collapsed}
                trailing={<kbd className="kbd mr-1">⌘K</kbd>}
                onClick={onOpenPalette}
              />
            </GlideMenu>
          )}

          <div
            className="grid transition-[grid-template-rows] duration-[280ms] ease-snap"
            style={{ gridTemplateRows: collapsed ? "0fr" : "1fr" }}
            aria-hidden={collapsed}
          >
            <div className="min-h-0 overflow-hidden">
              {renderCaseCard(collapsed)}
              {!activeCase && <div className="h-2" />}
              <div className={`mx-2 flex h-7 w-[208px] items-center px-2 text-[12px] font-medium text-ink-3 ${copyCls(collapsed)}`}>
                Workspace
              </div>
            </div>
          </div>
          {collapsed && <div className="mx-auto my-2 h-px w-6 bg-line" aria-hidden="true" />}
          {renderNav(collapsed)}
          {renderFooter(collapsed)}
        </div>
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
            className="animate-drawer relative flex h-full w-[240px] max-w-[85vw] flex-col overflow-x-hidden bg-surface shadow-overlay"
          >
            <div className="flex h-14 items-center gap-2 px-3.5">
              <BrandMark size={22} />
              <div className="flex-1 text-[13.5px] font-semibold">VIYUGAM AI</div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="icon-button size-8"
                aria-label="Close navigation"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {renderCaseCard(false)}
            {renderNav(false)}
            {renderFooter(false)}
          </div>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile top bar */}
        <header className="sticky top-0 z-40 flex h-14 items-center gap-2 border-b border-line bg-canvas/85 px-3 backdrop-blur-md lg:hidden">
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
