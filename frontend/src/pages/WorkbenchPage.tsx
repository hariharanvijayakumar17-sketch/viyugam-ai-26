import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Bot,
  Car,
  CheckCircle2,
  ChevronRight,
  Clock3,
  Command as CommandIcon,
  Download,
  FileJson,
  FlaskConical,
  Flag,
  FolderOpen,
  Layers,
  LogOut,
  Map as MapIcon,
  RefreshCw,
  ScanSearch,
  ScrollText,
  Search,
  XCircle,
} from "lucide-react";
import { forensicApi } from "../api/client";
import type {
  AuditEvent,
  CandidateLead,
  ClockOffsetRecord,
  ForensicCase,
  GisPayload,
  MediaClip,
  OfficerProfile,
  PipelineState,
} from "../types/forensic";
import { AppShell, type NavItem } from "../components/agent/AppShell";
import { RunSummary, RunTrace } from "../components/PipelineStepper";
import { EvidenceInspector } from "../components/EvidenceInspector";
import { AdjudicationDock } from "../components/AdjudicationDock";
import { TrailMapPanel } from "../components/TrailMapPanel";
import { DriftAnnexureView } from "../components/DriftAnnexureView";
import { CustodyAuditTable } from "../components/CustodyAuditTable";
import { Banner, ConfidenceMeter, EmptyState, Skeleton, Spinner, VerdictPill } from "../components/agent/primitives";
import { CommandPalette, type PaletteCommand } from "../components/ui/CommandPalette";
import { useToast } from "../components/ui/Toast";
import { useHotkeys } from "../hooks/useHotkeys";
import { GlideMenu } from "../components/beautiful/GlideMenu";
import { LoadingState } from "../components/beautiful/LoadingState";

interface WorkbenchPageProps {
  activeCase: ForensicCase;
  initialPipeline?: PipelineState;
  officer: OfficerProfile;
  onBackToIngest: () => void;
  onLogout: () => void;
}

type View = "review" | "run" | "map" | "drift" | "custody";
type Verdict = "ACCEPTED" | "FLAGGED" | "REJECTED";
type LeadFilter = "ALL" | "OPEN" | "HOLD" | "ACCEPTED" | "FLAGGED" | "REJECTED";

const VIEWS: View[] = ["review", "run", "map", "drift", "custody"];

const VIEW_META: Record<View, { title: string; description: string }> = {
  review: { title: "Lead review", description: "Inspect each candidate and rule on it" },
  run: { title: "Agent run", description: "What the agent did at each of the eight stages" },
  map: { title: "GIS trail", description: "Calibrated movement corridor on offline tiles" },
  drift: { title: "Drift annexure", description: "DVR clock offsets solved against FASTag anchors" },
  custody: { title: "Custody ledger", description: "Media hashes and the append-only audit chain" },
};

const FILTERS: Array<{ id: LeadFilter; label: string }> = [
  { id: "ALL", label: "All" },
  { id: "OPEN", label: "Open" },
  { id: "HOLD", label: "Review" },
  { id: "ACCEPTED", label: "Accepted" },
  { id: "FLAGGED", label: "Flagged" },
  { id: "REJECTED", label: "Rejected" },
];

const VERDICT_TOAST: Record<Verdict, { tone: "ok" | "warn" | "danger"; verb: string }> = {
  ACCEPTED: { tone: "ok", verb: "accepted" },
  FLAGGED: { tone: "warn", verb: "flagged" },
  REJECTED: { tone: "danger", verb: "rejected" },
};

function readViewFromHash(): View {
  const h = window.location.hash.replace(/^#\/?/, "") as View;
  return VIEWS.includes(h) ? h : "review";
}

function matchesFilter(ld: CandidateLead, f: LeadFilter) {
  switch (f) {
    case "OPEN":
      return ld.officer_verdict === "PENDING";
    case "HOLD":
      return ld.officer_verdict === "PENDING" && ld.gate_status === "HOLD_MANUAL_REVIEW";
    case "ACCEPTED":
    case "FLAGGED":
    case "REJECTED":
      return ld.officer_verdict === f;
    default:
      return true;
  }
}

export const WorkbenchPage: React.FC<WorkbenchPageProps> = ({
  activeCase,
  initialPipeline,
  officer,
  onBackToIngest,
  onLogout,
}) => {
  const toast = useToast();
  const isAuditor = officer.role === "AUDITOR";

  const [view, setView] = useState<View>(readViewFromHash);
  const [pipeline, setPipeline] = useState<PipelineState | undefined>(initialPipeline);
  const [merkleRoot, setMerkleRoot] = useState("");
  const [clips, setClips] = useState<MediaClip[]>([]);
  const [leads, setLeads] = useState<CandidateLead[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showBoundingBoxes, setShowBoundingBoxes] = useState(false);
  const [reasonNote, setReasonNote] = useState("");
  const [submitting, setSubmitting] = useState<Verdict | null>(null);
  const [exporting, setExporting] = useState<"pdf" | "json" | null>(null);
  const [booting, setBooting] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [paletteOpen, setPaletteOpen] = useState(false);

  const [driftOffsets, setDriftOffsets] = useState<ClockOffsetRecord[]>([]);
  const [gis, setGis] = useState<GisPayload | null>(null);
  const [auditEvents, setAuditEvents] = useState<AuditEvent[]>([]);
  const [auditVerify, setAuditVerify] = useState<{ valid: boolean; checked_count: number; chain_head_hash?: string } | null>(null);
  const [hardwareTier, setHardwareTier] = useState("");

  const [leadFilter, setLeadFilter] = useState<LeadFilter>("ALL");
  const [leadSearch, setLeadSearch] = useState("");
  const queueRef = useRef<HTMLUListElement>(null);

  /* ---------------- data ---------------- */

  const loadWorkspaceData = useCallback(async () => {
    const [detail, leadsRes, driftRes, gisRes, auditRes] = await Promise.all([
      forensicApi.getCaseDetail(activeCase.case_id),
      forensicApi.getLeads(activeCase.case_id),
      forensicApi.getDrift(activeCase.case_id),
      forensicApi.getGis(activeCase.case_id),
      forensicApi.getAudit(activeCase.case_id),
    ]);
    setMerkleRoot(detail.merkle_batch?.merkle_root_hex || "");
    setClips(detail.media_clips);
    if (detail.pipeline?.stages?.length) setPipeline(detail.pipeline);
    setLeads(leadsRes.leads);
    setSelectedId((prev) => prev ?? leadsRes.leads[0]?.lead_id ?? null);
    setDriftOffsets(driftRes.clock_offsets);
    setGis(gisRes);
    setAuditEvents(auditRes.events);
    setAuditVerify(auditRes.verification);
    return leadsRes.leads;
  }, [activeCase.case_id]);

  const boot = useCallback(() => {
    setBooting(true);
    setLoadError("");
    loadWorkspaceData()
      .catch((err) => setLoadError(err instanceof Error ? err.message : "Could not load the case workspace."))
      .finally(() => setBooting(false));
  }, [loadWorkspaceData]);

  useEffect(() => {
    boot();
    forensicApi
      .getHealth()
      .then((h) => setHardwareTier(h.hardware_tier))
      .catch(() => undefined);
  }, [boot]);

  /* ---------------- routing (hash = deep link + back button) ---------------- */

  useEffect(() => {
    const onHash = () => setView(readViewFromHash());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const navigate = useCallback(
    (id: string) => {
      if (id === "launch") {
        history.replaceState(null, "", window.location.pathname);
        onBackToIngest();
        return;
      }
      if (VIEWS.includes(id as View)) {
        if (readViewFromHash() !== id) window.location.hash = `/${id}`;
        setView(id as View);
        window.scrollTo({ top: 0 });
        document.getElementById("main")?.focus({ preventScroll: true });
      }
    },
    [onBackToIngest]
  );

  /* ---------------- leads ---------------- */

  const filteredLeads = useMemo(() => {
    const q = leadSearch.trim().toLowerCase();
    return leads.filter(
      (ld) =>
        matchesFilter(ld, leadFilter) &&
        (!q ||
          `${ld.camera_id} ${ld.camera_name} ${ld.tracklet_id} ${ld.handoff?.plate_validated ?? ""}`
            .toLowerCase()
            .includes(q))
    );
  }, [leads, leadFilter, leadSearch]);

  const counts = useMemo(() => {
    const c = {} as Record<LeadFilter, number>;
    FILTERS.forEach((f) => (c[f.id] = leads.filter((ld) => matchesFilter(ld, f.id)).length));
    return c;
  }, [leads]);

  const currentLead = leads.find((l) => l.lead_id === selectedId) ?? null;

  const stepLead = useCallback(
    (dir: 1 | -1) => {
      if (!filteredLeads.length) return;
      const idx = filteredLeads.findIndex((l) => l.lead_id === selectedId);
      const next = idx < 0 ? 0 : Math.min(filteredLeads.length - 1, Math.max(0, idx + dir));
      setSelectedId(filteredLeads[next].lead_id);
    },
    [filteredLeads, selectedId]
  );

  // Keep the selected row visible when moving with J/K.
  useEffect(() => {
    queueRef.current
      ?.querySelector<HTMLElement>(`[data-lead="${selectedId}"]`)
      ?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [selectedId]);

  const handleVerdict = useCallback(
    async (verdict: Verdict) => {
      if (!currentLead || isAuditor || submitting) return;
      if (view !== "review") navigate("review");
      setSubmitting(verdict);
      const ruledId = currentLead.lead_id;
      const order = filteredLeads.map((l) => l.lead_id);
      try {
        await forensicApi.adjudicateLead(activeCase.case_id, ruledId, verdict, reasonNote);
        setReasonNote("");
        const fresh = await loadWorkspaceData();
        // Advance to the next open lead in the current list, if any.
        const start = order.indexOf(ruledId);
        const nextOpen = [...order.slice(start + 1), ...order.slice(0, Math.max(0, start))]
          .map((id) => fresh.find((l) => l.lead_id === id))
          .find((l) => l && l.officer_verdict === "PENDING");
        if (nextOpen) setSelectedId(nextOpen.lead_id);
        const t = VERDICT_TOAST[verdict];
        toast.show({
          tone: t.tone,
          title: `Lead ${t.verb}`,
          description: `${currentLead.camera_id} · recorded in the audit chain${nextOpen ? ". Moved to the next open lead." : "."}`,
        });
      } catch (err) {
        toast.show({
          tone: "danger",
          title: "Verdict not recorded",
          description: err instanceof Error ? err.message : "The local engine rejected the request. Try again.",
        });
      } finally {
        setSubmitting(null);
      }
    },
    [activeCase.case_id, currentLead, filteredLeads, isAuditor, loadWorkspaceData, navigate, reasonNote, submitting, toast, view]
  );

  const handleExport = useCallback(
    async (fmt: "pdf" | "json") => {
      if (exporting || isAuditor) return;
      setExporting(fmt);
      try {
        const res = await forensicApi.exportDossier(activeCase.case_id);
        const url = fmt === "pdf" ? res.pdf_url : res.json_url;
        const filename = `${activeCase.fir_number}_forensic_dossier.${fmt}`;
        await forensicApi.downloadFile(url, filename);
        toast.show({ tone: "ok", title: "Dossier exported", description: filename });
        await loadWorkspaceData();
      } catch (err) {
        toast.show({
          tone: "danger",
          title: "Export failed",
          description: err instanceof Error ? err.message : "The dossier could not be generated.",
        });
      } finally {
        setExporting(null);
      }
    },
    [activeCase.case_id, activeCase.fir_number, exporting, isAuditor, loadWorkspaceData, toast]
  );

  /* ---------------- keyboard ---------------- */

  const openPalette = useCallback(() => setPaletteOpen(true), []);

  useHotkeys({
    "mod+k": () => setPaletteOpen((v) => !v),
    "/": openPalette,
    j: () => stepLead(1),
    k: () => stepLead(-1),
    b: () => setShowBoundingBoxes((v) => !v),
    a: () => handleVerdict("ACCEPTED"),
    f: () => handleVerdict("FLAGGED"),
    r: () => handleVerdict("REJECTED"),
    "1": () => navigate("review"),
    "2": () => navigate("run"),
    "3": () => navigate("map"),
    "4": () => navigate("drift"),
    "5": () => navigate("custody"),
  });

  const commands: PaletteCommand[] = useMemo(() => {
    const noLead = !currentLead;
    const cmds: PaletteCommand[] = [
      { id: "accept", group: "Rule on current lead", label: "Accept lead", icon: CheckCircle2, shortcut: "A", tone: "ok", disabled: noLead || isAuditor, run: () => handleVerdict("ACCEPTED") },
      { id: "flag", group: "Rule on current lead", label: "Flag lead for follow-up", icon: Flag, shortcut: "F", tone: "warn", disabled: noLead || isAuditor, run: () => handleVerdict("FLAGGED") },
      { id: "reject", group: "Rule on current lead", label: "Reject lead", icon: XCircle, shortcut: "R", tone: "danger", disabled: noLead || isAuditor, run: () => handleVerdict("REJECTED") },
      { id: "next", group: "Lead queue", label: "Next lead", icon: ArrowDown, shortcut: "J", run: () => stepLead(1) },
      { id: "prev", group: "Lead queue", label: "Previous lead", icon: ArrowUp, shortcut: "K", run: () => stepLead(-1) },
      { id: "boxes", group: "Lead queue", label: showBoundingBoxes ? "Show raw frame" : "Show detection overlay", icon: ScanSearch, shortcut: "B", run: () => setShowBoundingBoxes((v) => !v) },
      { id: "v-review", group: "Go to", label: "Lead review", icon: Layers, shortcut: "1", run: () => navigate("review") },
      { id: "v-run", group: "Go to", label: "Agent run trace", icon: Bot, shortcut: "2", run: () => navigate("run") },
      { id: "v-map", group: "Go to", label: "GIS trail", icon: MapIcon, shortcut: "3", run: () => navigate("map") },
      { id: "v-drift", group: "Go to", label: "Drift annexure", icon: Clock3, shortcut: "4", run: () => navigate("drift") },
      { id: "v-custody", group: "Go to", label: "Custody ledger", icon: ScrollText, shortcut: "5", run: () => navigate("custody") },
      { id: "v-cases", group: "Go to", label: "All cases", icon: FolderOpen, run: () => navigate("launch") },
    ];
    if (!isAuditor) {
      cmds.push(
        { id: "pdf", group: "Dossier", label: "Export dossier as PDF", icon: Download, keywords: "export-pdf download", disabled: Boolean(exporting), run: () => handleExport("pdf") },
        { id: "json", group: "Dossier", label: "Export dossier as JSON", icon: FileJson, keywords: "export-json download", disabled: Boolean(exporting), run: () => handleExport("json") }
      );
    }
    cmds.push({ id: "lock", group: "Session", label: "Lock workstation", icon: LogOut, keywords: "logout sign out", run: onLogout });
    return cmds;
  }, [currentLead, exporting, handleExport, handleVerdict, isAuditor, navigate, onLogout, showBoundingBoxes, stepLead]);

  /* ---------------- render ---------------- */

  const pending = counts.OPEN ?? 0;
  const nav: NavItem[] = [
    { id: "launch", label: "Cases", icon: FolderOpen },
    {
      id: "review",
      label: "Lead review",
      icon: Layers,
      badge: pending ? <span className="badge badge-warn h-5 px-1.5 text-2xs">{pending}</span> : undefined,
    },
    { id: "run", label: "Agent run", icon: Bot },
    { id: "map", label: "GIS trail", icon: MapIcon },
    { id: "drift", label: "Drift annexure", icon: Clock3 },
    { id: "custody", label: "Custody ledger", icon: ScrollText },
  ];

  const isSynthetic = Boolean(activeCase.is_synthetic_demo);
  const cleanTitle = activeCase.title.replace("[SYNTHETIC DEMO] ", "");

  return (
    <AppShell
      officer={officer}
      activeCase={activeCase}
      merkleRoot={merkleRoot}
      hardwareTier={hardwareTier}
      nav={nav}
      current={view}
      onNavigate={navigate}
      onLogout={onLogout}
      onOpenPalette={openPalette}
    >
      {isSynthetic && (
        <div className="flex items-center justify-center gap-2 border-b border-warn/15 bg-warn/[0.06] px-4 py-2 text-center text-xs text-warn">
          <FlaskConical className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Synthetic demo pack. No real police or citizen surveillance data.</span>
        </div>
      )}

      <div className="mx-auto w-full max-w-[1680px] px-4 py-5 sm:px-6 lg:px-8 lg:py-6">
        {/* Page header */}
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-ink2">
              <button type="button" onClick={() => navigate("launch")} className="rounded transition-colors duration-fast hover:text-ink0">
                Cases
              </button>
              <ChevronRight className="h-3 w-3" aria-hidden="true" />
              <span className="mono text-ink1">{activeCase.fir_number}</span>
              <ChevronRight className="h-3 w-3" aria-hidden="true" />
              <span aria-current="page">{VIEW_META[view].title}</span>
            </nav>
            <h1 className="mt-1.5 truncate text-xl font-semibold tracking-tight" title={cleanTitle}>
              {view === "review" ? cleanTitle : VIEW_META[view].title}
            </h1>
            <p className="mt-0.5 truncate text-sm text-ink2">
              {view === "review" ? activeCase.police_station.replace(" [SYNTHETIC DEMO]", "") : VIEW_META[view].description}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button type="button" onClick={openPalette} className="btn btn-secondary hidden sm:inline-flex" aria-label="Open command palette">
              <CommandIcon className="h-4 w-4" aria-hidden="true" />
              <kbd className="kbd">⌘K</kbd>
            </button>
            {!isAuditor && (
              <>
                <button type="button" disabled={Boolean(exporting)} onClick={() => handleExport("json")} className="btn btn-secondary">
                  {exporting === "json" ? <Spinner className="h-4 w-4" /> : <FileJson className="h-4 w-4" aria-hidden="true" />}
                  <span className="hidden sm:inline">JSON</span>
                </button>
                <button type="button" disabled={Boolean(exporting)} onClick={() => handleExport("pdf")} className="btn btn-primary">
                  {exporting === "pdf" ? <Spinner className="h-4 w-4 text-white" /> : <Download className="h-4 w-4" aria-hidden="true" />}
                  {exporting === "pdf" ? "Exporting…" : "Dossier PDF"}
                </button>
              </>
            )}
          </div>
        </header>

        {loadError && (
          <div className="mt-5 animate-fade">
            <Banner
              tone="danger"
              role="alert"
              title="Couldn’t load the case workspace"
              action={
                <button type="button" onClick={boot} className="btn btn-secondary btn-sm">
                  <RefreshCw className="h-3.5 w-3.5" /> Retry
                </button>
              }
            >
              {loadError}
            </Banner>
          </div>
        )}

        <div key={view} className="animate-enter mt-5">
          {view === "review" && (
            <div className="space-y-5">
              {pipeline && pipeline.stages.length > 0 && (
                <RunSummary stages={pipeline.stages} overallStatus={pipeline.overall_status} onOpenTrace={() => navigate("run")} />
              )}

              <div className="grid grid-cols-1 gap-5 lg:grid-cols-[300px_minmax(0,1fr)] wide:grid-cols-[300px_minmax(0,1fr)_360px]">
                {/* Lead queue */}
                <section
                  className="card flex max-h-[420px] flex-col overflow-hidden lg:sticky lg:top-6 lg:max-h-[calc(100vh-3rem)] lg:self-start"
                  aria-labelledby="queue-title"
                >
                  <div className="space-y-3 border-b border-line p-3">
                    <div className="flex items-center justify-between px-1">
                      <h2 id="queue-title" className="text-sm font-semibold">
                        Lead queue
                      </h2>
                      <span className="mono text-xs text-ink2" aria-live="polite">
                        {filteredLeads.length} of {leads.length}
                      </span>
                    </div>
                    <div className="relative">
                      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink2" aria-hidden="true" />
                      <input
                        type="search"
                        value={leadSearch}
                        onChange={(e) => setLeadSearch(e.target.value)}
                        placeholder="Camera, tracklet, plate"
                        aria-label="Filter leads"
                        className="input h-9 min-h-0 pl-9 text-sm"
                      />
                    </div>
                    <div className="flex flex-wrap gap-1" role="group" aria-label="Filter by status">
                      {FILTERS.map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setLeadFilter(f.id)}
                          aria-pressed={leadFilter === f.id}
                          className={`inline-flex h-6.5 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-[12px] font-medium transition-[background-color,color,box-shadow,transform] duration-150 active:scale-[0.96] ${
                            leadFilter === f.id ? "bg-surface text-ink shadow-btn" : "text-ink-3 hover:bg-hover hover:text-ink-2"
                          }`}
                        >
                          {f.label}
                          <span className="mono text-2xs opacity-70">{counts[f.id] ?? 0}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex-1 overflow-y-auto">
                    {booting ? (
                      <div className="space-y-1 p-2">
                        {[0, 1, 2, 3].map((i) => (
                          <div key={i} className="space-y-2.5 p-3">
                            <div className="flex justify-between">
                              <Skeleton className="h-4 w-32" />
                              <Skeleton className="h-5 w-16 rounded-full" />
                            </div>
                            <Skeleton className="h-1.5 w-full" />
                            <Skeleton className="h-3 w-24" />
                          </div>
                        ))}
                      </div>
                    ) : filteredLeads.length === 0 ? (
                      <EmptyState
                        icon={Layers}
                        title={leads.length ? "No leads match" : "No leads yet"}
                        hint={leads.length ? "Clear the search or pick another filter." : "Leads appear when the agent run produces candidates."}
                        action={
                          leads.length ? (
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => {
                                setLeadFilter("ALL");
                                setLeadSearch("");
                              }}
                            >
                              Clear filters
                            </button>
                          ) : undefined
                        }
                      />
                    ) : (
                      <GlideMenu className="group/glide p-1.5" highlightClassName="rounded-[10px] bg-hover">
                      <ul ref={queueRef} className="relative z-10 space-y-0.5" aria-label="Leads">
                        {filteredLeads.map((ld, i) => {
                          const selected = ld.lead_id === selectedId;
                          return (
                            <li key={ld.lead_id} className="animate-enter" style={{ "--i": i } as React.CSSProperties}>
                              <button
                                type="button"
                                data-lead={ld.lead_id}
                                data-menu-row
                                onClick={() => setSelectedId(ld.lead_id)}
                                aria-current={selected ? "true" : undefined}
                                className={`relative w-full rounded-[10px] p-3 text-left transition-[background-color,transform] duration-150 active:scale-[0.99] ${
                                  selected ? "bg-hover-2 shadow-hairline" : ""
                                }`}
                              >
                                {selected && (
                                  <span className="absolute inset-y-2 left-0 w-[3px] rounded-r-full bg-accent" aria-hidden="true" />
                                )}
                                <div className="flex items-center justify-between gap-2">
                                  <span className="mono truncate text-sm font-medium text-ink0">{ld.camera_id}</span>
                                  <VerdictPill verdict={ld.officer_verdict} gateStatus={ld.gate_status} />
                                </div>
                                <div className="mt-2.5">
                                  <ConfidenceMeter value={ld.fused_confidence} threshold={0.9} />
                                </div>
                                <div className="mono mt-2 flex items-center justify-between gap-2 text-2xs text-ink2">
                                  <span className="truncate">{ld.tracklet_id}</span>
                                  <span className="shrink-0">
                                    Δ {ld.offset_applied_sec >= 0 ? "+" : ""}
                                    {ld.offset_applied_sec.toFixed(1)}s
                                  </span>
                                </div>
                                {ld.handoff?.plate_validated && (
                                  <div className="mono mt-1.5 flex items-center gap-1.5 text-xs text-accentSoft">
                                    <Car className="h-3.5 w-3.5" aria-hidden="true" />
                                    {ld.handoff.plate_validated}
                                  </div>
                                )}
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                      </GlideMenu>
                    )}
                  </div>
                  <div className="hidden items-center gap-1.5 border-t border-line px-4 py-2.5 text-xs text-ink2 lg:flex">
                    <kbd className="kbd">J</kbd>
                    <kbd className="kbd">K</kbd>
                    <span>to move</span>
                    <span className="ml-auto flex items-center gap-1.5">
                      <kbd className="kbd">/</kbd> commands
                    </span>
                  </div>
                </section>

                {/* Evidence + ruling */}
                <div className="flex min-w-0 flex-col gap-5">
                  {booting ? (
                    <div className="card space-y-4 p-4">
                      <LoadingState label="Loading case workspace" />
                      <Skeleton className="aspect-video w-full" />
                      <Skeleton className="h-24 w-full" />
                    </div>
                  ) : (
                    <>
                      <div key={currentLead?.lead_id ?? "none"} className="animate-fade">
                        <EvidenceInspector
                          activeCase={activeCase}
                          lead={currentLead}
                          showBoundingBoxes={showBoundingBoxes}
                          onToggleBoundingBoxes={() => setShowBoundingBoxes((v) => !v)}
                        />
                      </div>
                      <AdjudicationDock
                        lead={currentLead}
                        officerRole={officer.role}
                        reasonNote={reasonNote}
                        onReasonNoteChange={setReasonNote}
                        onVerdict={handleVerdict}
                        submitting={submitting}
                        position={
                          currentLead && filteredLeads.some((l) => l.lead_id === currentLead.lead_id)
                            ? {
                                index: filteredLeads.findIndex((l) => l.lead_id === currentLead.lead_id) + 1,
                                total: filteredLeads.length,
                              }
                            : undefined
                        }
                        onPrev={() => stepLead(-1)}
                        onNext={() => stepLead(1)}
                      />
                    </>
                  )}
                </div>

                {/* Context rail (wide screens) */}
                <aside className="hidden min-w-0 wide:block" aria-label="Case context">
                  <div className="sticky top-6">
                    <TrailMapPanel gis={gis} selectedCameraId={currentLead?.camera_id} />
                  </div>
                </aside>
              </div>
            </div>
          )}

          {view === "run" &&
            (pipeline && pipeline.stages.length ? (
              <RunTrace
                stages={pipeline.stages}
                overallStatus={pipeline.overall_status}
                facts={
                  booting
                    ? undefined
                    : {
                        leads: leads.length,
                        open: leads.filter((l) => l.officer_verdict === "PENDING").length,
                        held: leads.filter((l) => l.gate_status === "HOLD_MANUAL_REVIEW").length,
                        clips: clips.length,
                        maxDriftSec: driftOffsets.length
                          ? driftOffsets.reduce((m, o) => (Math.abs(o.estimated_offset_sec) > Math.abs(m) ? o.estimated_offset_sec : m), 0)
                          : null,
                        anomalies: gis?.summary.anomaly_count ?? 0,
                      }
                }
                onNavigate={(v) => navigate(v as View)}
              />
            ) : (
              <div className="card">
                <EmptyState icon={Bot} title="No agent run recorded" hint="Run the pipeline for this case to see its reasoning trace." />
              </div>
            ))}

          {view === "map" && <TrailMapPanel gis={gis} selectedCameraId={currentLead?.camera_id} variant="full" />}

          {view === "drift" && <DriftAnnexureView clockOffsets={driftOffsets} />}

          {view === "custody" && <CustodyAuditTable clips={clips} events={auditEvents} chainVerification={auditVerify} />}
        </div>

        {view !== "review" && (
          <div className="mt-8">
            <button type="button" onClick={() => navigate("review")} className="btn btn-ghost">
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Back to lead review
            </button>
          </div>
        )}
      </div>

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        commands={commands}
        contextLabel={currentLead?.camera_id}
      />
    </AppShell>
  );
};
