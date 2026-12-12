import React from "react";
import {
  Bot,
  ChevronLeft,
  ChevronRight,
  Clock3,
  FolderOpen,
  Layers,
  Lock,
  LogOut,
  Map as MapIcon,
  ScanSearch,
  ScrollText,
  ShieldCheck,
} from "lucide-react";
import type { ForensicCase, OfficerProfile } from "../../types/forensic";

export type WorkbenchView = "leads" | "evidence" | "run" | "gis" | "drift" | "custody";

interface AgentSidebarProps {
  officer: OfficerProfile;
  activeCase: ForensicCase | null;
  merkleRoot?: string;
  collapsed: boolean;
  onToggleCollapse: () => void;
  currentView: WorkbenchView | "launch";
  onNavigate: (view: WorkbenchView | "launch") => void;
  /** Nav ids that require an active case — rendered visibly locked. */
  disabledIds?: Array<WorkbenchView | "launch">;
  hardwareTier?: string;
  onLogout: () => void;
}

const NAV: Array<{ id: WorkbenchView | "launch"; label: string; hint: string; icon: typeof Bot }> = [
  { id: "launch", label: "Mission Launch", hint: "Ingest & cases", icon: FolderOpen },
  { id: "run", label: "Agent Run", hint: "8-stage trace", icon: Bot },
  { id: "leads", label: "Lead Queue", hint: "J / K", icon: Layers },
  { id: "evidence", label: "Evidence", hint: "B boxes", icon: ScanSearch },
  { id: "gis", label: "GIS Trail", hint: "IST map", icon: MapIcon },
  { id: "drift", label: "Drift Annexure", hint: "Clock cal", icon: Clock3 },
  { id: "custody", label: "Custody Ledger", hint: "Audit chain", icon: ScrollText },
];

export const AgentSidebar: React.FC<AgentSidebarProps> = ({
  officer,
  activeCase,
  merkleRoot,
  collapsed,
  onToggleCollapse,
  currentView,
  onNavigate,
  disabledIds = [],
  hardwareTier,
  onLogout,
}) => (
  <aside
    className={`flex shrink-0 flex-col border-r border-white/10 bg-panel/90 backdrop-blur transition-all duration-200 ${
      collapsed ? "w-[60px]" : "w-[232px]"
    }`}
  >
    {/* Brand */}
    <div className="flex items-center justify-between gap-2 border-b border-white/10 px-3 py-3">
      {!collapsed && (
        <button type="button" onClick={() => onNavigate("launch")} className="text-left">
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-agent/50 bg-agent/15">
              <Bot className="h-4 w-4 text-agentSoft" />
            </span>
            <span>
              <span className="block text-[13px] font-bold leading-tight tracking-tight text-ink0">
                VIYUGAM AI
              </span>
              <span className="block text-[10px] leading-tight text-ink2">
                வியூகம் · Agentic Forensics
              </span>
            </span>
          </div>
        </button>
      )}
      <button
        type="button"
        onClick={onToggleCollapse}
        className="agent-btn-ghost !border-0 !p-1.5"
        title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
      >
        {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
      </button>
    </div>

    {/* Active FIR context */}
    {!collapsed && (
      <div className="border-b border-white/10 px-3 py-2.5">
        {activeCase ? (
          <div className="agent-inset px-2.5 py-2">
            <div className="font-forensic-mono text-[11px] font-bold text-agentSoft">
              {activeCase.fir_number}
            </div>
            <div className="truncate text-[11px] text-ink1">{activeCase.police_station}</div>
            {merkleRoot && (
              <div
                className="font-forensic-mono mt-1 truncate text-[10px] text-ink2"
                title={`RFC 6962 Merkle root: ${merkleRoot}`}
              >
                ⬡ {merkleRoot.slice(0, 12)}…{merkleRoot.slice(-6)}
              </div>
            )}
          </div>
        ) : (
          <div className="text-[11px] text-ink2">No active FIR — launch a mission.</div>
        )}
      </div>
    )}

    {/* Nav */}
    <nav className="flex-1 space-y-0.5 overflow-y-auto p-2">
      {NAV.map((item) => {
        const active = currentView === item.id;
        const locked = disabledIds.includes(item.id);
        const Icon = locked ? Lock : item.icon;
        return (
          <button
            key={item.id}
            type="button"
            disabled={locked}
            onClick={() => onNavigate(item.id)}
            title={
              locked
                ? `${item.label} — open a case to unlock`
                : collapsed
                ? `${item.label} — ${item.hint}`
                : undefined
            }
            className={`flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[12px] font-medium transition-colors ${
              locked
                ? "cursor-not-allowed border border-transparent text-ink2 opacity-45"
                : active
                ? "border border-agent/40 bg-agent/15 text-ink0"
                : "border border-transparent text-ink1 hover:bg-white/[0.05] hover:text-ink0"
            } ${collapsed ? "justify-center" : ""}`}
          >
            <Icon
              className={`h-4 w-4 shrink-0 ${active && !locked ? "text-agentSoft" : "text-ink2"}`}
            />
            {!collapsed && (
              <>
                <span className="flex-1">{item.label}</span>
                <span className="font-forensic-mono text-[10px] text-ink2">
                  {locked ? "locked" : item.hint}
                </span>
              </>
            )}
          </button>
        );
      })}
    </nav>

    {/* Officer + air-gap footer */}
    <div className="space-y-2 border-t border-white/10 p-2.5">
      {!collapsed && (
        <>
          <div className="flex items-center gap-1.5 rounded-lg border border-signal/30 bg-signal/10 px-2.5 py-1.5 text-[10px] font-bold tracking-wide text-signal">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
            <span>AIR-GAPPED · ZERO EGRESS</span>
          </div>
          {hardwareTier && (
            <div className="font-forensic-mono px-1 text-[10px] text-ink2">
              ENGINE · {hardwareTier}
            </div>
          )}
          <div className="agent-inset flex items-center gap-2 px-2.5 py-2">
            <Lock className="h-3.5 w-3.5 shrink-0 text-ink2" />
            <div className="min-w-0">
              <div className="font-forensic-mono truncate text-[11px] font-bold text-ink0">
                {officer.badge_id}
              </div>
              <div className="truncate text-[10px] text-ink2">
                {officer.full_name} · {officer.role}
              </div>
            </div>
          </div>
        </>
      )}
      <button
        type="button"
        onClick={onLogout}
        className={`agent-btn-ghost w-full ${collapsed ? "justify-center !px-0" : ""}`}
        title="Lock workstation & sign out"
      >
        <LogOut className="h-3.5 w-3.5" />
        {!collapsed && <span>Lock workstation</span>}
      </button>
    </div>
  </aside>
);
