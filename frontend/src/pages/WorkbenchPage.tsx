import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as Tabs from "@radix-ui/react-tabs";
import { Layers, Search } from "lucide-react";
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
import { TopCaseBar } from "../components/TopCaseBar";
import { PipelineStepper } from "../components/PipelineStepper";
import { EvidenceInspector } from "../components/EvidenceInspector";
import { AdjudicationDock } from "../components/AdjudicationDock";
import { TrailMapPanel } from "../components/TrailMapPanel";
import { DriftAnnexureView } from "../components/DriftAnnexureView";
import { CustodyAuditTable } from "../components/CustodyAuditTable";
import { AgentSidebar, type WorkbenchView } from "../components/agent/AgentSidebar";
import { AgentPromptBar } from "../components/agent/AgentPromptBar";
import { AgentChatPanel } from "../components/agent/AgentChatPanel";
import {
  AgentLoader,
  ConfidenceMeter,
  EmptyState,
  SectionHeader,
  VerdictPill,
} from "../components/agent/primitives";

interface WorkbenchPageProps {
  activeCase: ForensicCase;
  initialPipeline?: PipelineState;
  officer: OfficerProfile;
  onBackToIngest: () => void;
  onLogout: () => void;
}

type LeadFilter = "ALL" | "PENDING" | "HOLD" | "ACCEPTED" | "FLAGGED" | "REJECTED";

const FILTERS: LeadFilter[] = ["ALL", "PENDING", "HOLD", "ACCEPTED", "FLAGGED", "REJECTED"];

export const WorkbenchPage: React.FC<WorkbenchPageProps> = ({
  activeCase,
  initialPipeline,
  officer,
  onBackToIngest,
  onLogout,
}) => {
  const [pipeline, setPipeline] = useState<PipelineState | undefined>(initialPipeline);
  const [merkleRoot, setMerkleRoot] = useState<string>("");
  const [clips, setClips] = useState<MediaClip[]>([]);
  const [leads, setLeads] = useState<CandidateLead[]>([]);
  const [selectedIdx, setSelectedIdx] = useState<number>(0);
  const [showBoundingBoxes, setShowBoundingBoxes] = useState<boolean>(false);
  const [reasonNote, setReasonNote] = useState<string>("");
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [exporting, setExporting] = useState<boolean>(false);
  const [booting, setBooting] = useState<boolean>(true);

  const [driftOffsets, setDriftOffsets] = useState<ClockOffsetRecord[]>([]);
  const [gis, setGis] = useState<GisPayload | null>(null);
  const [auditEvents, setAuditEvents] = useState<AuditEvent[]>([]);
  const [auditVerify, setAuditVerify] = useState<{
    valid: boolean;
    checked_count: number;
    chain_head_hash?: string;
  } | null>(null);

  const [leadFilter, setLeadFilter] = useState<LeadFilter>("ALL");
  const [leadSearch, setLeadSearch] = useState("");
  const [rightTab, setRightTab] = useState("gis");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [hardwareTier, setHardwareTier] = useState<string>("");
  const [currentView, setCurrentView] = useState<WorkbenchView | "launch">("leads");
  const [chatOpen, setChatOpen] = useState(false);
  const [flashTarget, setFlashTarget] = useState<string | null>(null);
  const flashTimer = useRef<number | null>(null);

  const runRef = useRef<HTMLDivElement>(null);
  const leadsRef = useRef<HTMLElement>(null);
  const evidenceRef = useRef<HTMLElement>(null);
  const intelRef = useRef<HTMLElement>(null);

  // Brief highlight ring so every nav click has visible feedback,
  // even when the target is already on screen (no scroll needed).
  const triggerFlash = useCallback((key: string) => {
    setFlashTarget(key);
    if (flashTimer.current) window.clearTimeout(flashTimer.current);
    flashTimer.current = window.setTimeout(() => setFlashTarget(null), 1400);
  }, []);

  useEffect(
    () => () => {
      if (flashTimer.current) window.clearTimeout(flashTimer.current);
    },
    []
  );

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
    setDriftOffsets(driftRes.clock_offsets);
    setGis(gisRes);
    setAuditEvents(auditRes.events);
    setAuditVerify(auditRes.verification);
  }, [activeCase.case_id]);

  useEffect(() => {
    setBooting(true);
    loadWorkspaceData()
      .catch(() => undefined)
      .finally(() => setBooting(false));
    forensicApi
      .getHealth()
      .then((h) => setHardwareTier(h.hardware_tier))
      .catch(() => undefined);
  }, [loadWorkspaceData]);

  const filteredLeads = useMemo(() => {
    const q = leadSearch.trim().toLowerCase();
    return leads.filter((ld) => {
      if (
        leadFilter === "PENDING" &&
        !(ld.officer_verdict === "PENDING" && ld.gate_status !== "HOLD_MANUAL_REVIEW")
      )
        return false;
      if (leadFilter === "HOLD" && ld.gate_status !== "HOLD_MANUAL_REVIEW") return false;
      if (
        (leadFilter === "ACCEPTED" || leadFilter === "FLAGGED" || leadFilter === "REJECTED") &&
        ld.officer_verdict !== leadFilter
      )
        return false;
      if (
        q &&
        !`${ld.camera_id} ${ld.camera_name} ${ld.tracklet_id} ${ld.handoff?.plate_validated ?? ""}`
          .toLowerCase()
          .includes(q)
      )
        return false;
      return true;
    });
  }, [leads, leadFilter, leadSearch]);

  const currentLead = leads[selectedIdx] ?? null;

  const selectLeadById = useCallback(
    (leadId: string) => {
      const idx = leads.findIndex((l) => l.lead_id === leadId);
      if (idx >= 0) setSelectedIdx(idx);
    },
    [leads]
  );

  const handleVerdict = useCallback(
    async (verdict: "ACCEPTED" | "FLAGGED" | "REJECTED") => {
      if (!currentLead || officer.role === "AUDITOR" || submitting) return;
      setSubmitting(true);
      try {
        await forensicApi.adjudicateLead(
          activeCase.case_id,
          currentLead.lead_id,
          verdict,
          reasonNote
        );
        setReasonNote("");
        await loadWorkspaceData();
      } finally {
        setSubmitting(false);
      }
    },
    [activeCase.case_id, currentLead, loadWorkspaceData, officer.role, reasonNote, submitting]
  );

  const stepLead = useCallback(
    (dir: 1 | -1) => {
      setSelectedIdx((i) => Math.min(Math.max(0, leads.length - 1), i + dir));
    },
    [leads.length]
  );

  // Keyboard workflow: A accept, F flag, R reject, J/K navigate, B boxes
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;
      const key = e.key.toLowerCase();
      if (key === "j") stepLead(1);
      else if (key === "k") stepLead(-1);
      else if (key === "b") setShowBoundingBoxes((prev) => !prev);
      else if (key === "a") handleVerdict("ACCEPTED");
      else if (key === "f") handleVerdict("FLAGGED");
      else if (key === "r") handleVerdict("REJECTED");
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleVerdict, stepLead]);

  const handleExport = async (fmt: "pdf" | "json") => {
    setExporting(true);
    try {
      const res = await forensicApi.exportDossier(activeCase.case_id);
      const url = fmt === "pdf" ? res.pdf_url : res.json_url;
      await forensicApi.downloadFile(url, `${activeCase.fir_number}_forensic_dossier.${fmt}`);
      await loadWorkspaceData();
    } finally {
      setExporting(false);
    }
  };

  const handleNavigate = (view: WorkbenchView | "launch") => {
    if (view === "launch") {
      onBackToIngest();
      return;
    }
    if (view === "chat") {
      setCurrentView("chat");
      setChatOpen(true);
      return;
    }
    setCurrentView(view);
    if (view === "gis" || view === "drift" || view === "custody") setRightTab(view);
    const flashKey = view === "gis" || view === "drift" || view === "custody" ? "intel" : view;
    const target =
      view === "run"
        ? runRef.current
        : view === "leads"
        ? leadsRef.current
        : view === "evidence"
        ? evidenceRef.current
        : intelRef.current;
    if (target) {
      target.scrollIntoView({ behavior: "smooth", block: "start" });
    } else if (view === "run") {
      // No pipeline trace rendered yet — fall back to top of the case.
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
    triggerFlash(flashKey);
  };

  const counts = useMemo(() => {
    const c: Record<LeadFilter, number> = {
      ALL: leads.length,
      PENDING: 0,
      HOLD: 0,
      ACCEPTED: 0,
      FLAGGED: 0,
      REJECTED: 0,
    };
    leads.forEach((ld) => {
      if (ld.gate_status === "HOLD_MANUAL_REVIEW") c.HOLD += 1;
      if (ld.officer_verdict === "PENDING" && ld.gate_status !== "HOLD_MANUAL_REVIEW")
        c.PENDING += 1;
      if (ld.officer_verdict === "ACCEPTED") c.ACCEPTED += 1;
      if (ld.officer_verdict === "FLAGGED") c.FLAGGED += 1;
      if (ld.officer_verdict === "REJECTED") c.REJECTED += 1;
    });
    return c;
  }, [leads]);

  return (
    <div className="flex min-h-screen bg-paper">
      <div className="sticky top-0 hidden h-screen md:block">
        <AgentSidebar
          officer={officer}
          activeCase={activeCase}
          merkleRoot={merkleRoot}
          collapsed={sidebarCollapsed}
          onToggleCollapse={() => setSidebarCollapsed((v) => !v)}
          currentView="leads"
          onNavigate={handleNavigate}
          hardwareTier={hardwareTier}
          onLogout={onLogout}
        />
      </div>

      <div className="flex min-w-0 flex-1 flex-col">
        <TopCaseBar
          activeCase={activeCase}
          officer={officer}
          merkleRoot={merkleRoot}
          exporting={exporting}
          onExportPdf={() => handleExport("pdf")}
          onExportJson={() => handleExport("json")}
          onBackToIngest={onBackToIngest}
          onLogout={onLogout}
        />

        {pipeline && (
          <div ref={runRef} className="scroll-mt-3">
            <PipelineStepper stages={pipeline.stages} overallStatus={pipeline.overall_status} />
          </div>
        )}

        <main className="grid flex-1 grid-cols-1 gap-3 p-3 xl:grid-cols-12">
          {/* Lead queue */}
          <section
            ref={leadsRef}
            className={`agent-card flex scroll-mt-3 flex-col overflow-hidden transition-shadow duration-300 xl:col-span-3 ${
              flashTarget === "leads" ? "ring-2 ring-agent/70 ring-offset-2 ring-offset-paper" : ""
            }`}
          >
            <div className="border-b border-ink/10 bg-ink/[0.03] px-3 py-2.5">
              <SectionHeader
                icon={Layers}
                title={`Lead queue · ${filteredLeads.length}/${leads.length}`}
                action={<span className="agent-pill agent-pill-hold !py-0">gate 0.90</span>}
              />
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-faint" />
                <input
                  type="text"
                  value={leadSearch}
                  onChange={(e) => setLeadSearch(e.target.value)}
                  placeholder="Filter by camera, tracklet, plate…"
                  className="agent-input !py-1.5 pl-8 text-[12px]"
                />
              </div>
              <div className="mt-2 flex flex-wrap gap-1">
                {FILTERS.map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setLeadFilter(f)}
                    className={`rounded-md border px-1.5 py-0.5 text-[10px] font-bold ${
                      leadFilter === f
                        ? "border-agent/50 bg-agent/15 text-ink"
                        : "border-ink/10 text-faint hover:text-ink"
                    }`}
                  >
                    {f} {counts[f]}
                  </button>
                ))}
              </div>
            </div>

            <div className="max-h-[560px] flex-1 divide-y divide-ink/5 overflow-y-auto">
              {booting ? (
                <div className="p-3">
                  <AgentLoader label="Agent loading workspace" />
                </div>
              ) : filteredLeads.length === 0 ? (
                <div className="p-3">
                  <EmptyState
                    icon={Layers}
                    title="No leads match"
                    hint="Adjust the filter or search — or run the agent pipeline."
                  />
                </div>
              ) : (
                filteredLeads.map((ld) => {
                  const selected = currentLead?.lead_id === ld.lead_id;
                  return (
                    <button
                      key={ld.lead_id}
                      type="button"
                      onClick={() => selectLeadById(ld.lead_id)}
                      className={`w-full p-3 text-left transition-colors ${
                        selected
                          ? "border-l-2 border-l-agent bg-agent/10"
                          : "border-l-2 border-l-transparent hover:bg-ink/[0.04]"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-forensic-mono text-[12px] font-bold text-ink">
                          {ld.camera_id}
                        </span>
                        <VerdictPill verdict={ld.officer_verdict} gateStatus={ld.gate_status} />
                      </div>
                      <div className="mt-1.5">
                        <ConfidenceMeter value={ld.fused_confidence} threshold={0.9} />
                      </div>
                      <div className="font-forensic-mono mt-1 flex items-center justify-between text-[10px] text-faint">
                        <span className="truncate">{ld.tracklet_id}</span>
                        <span>
                          Δ {ld.offset_applied_sec >= 0 ? "+" : ""}
                          {ld.offset_applied_sec.toFixed(1)}s
                        </span>
                      </div>
                      {ld.handoff && (
                        <div className="font-forensic-mono mt-1 text-[11px] font-semibold text-agentSoft">
                          ⛟ {ld.handoff.plate_validated}
                        </div>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </section>

          {/* Evidence + approval */}
          <section ref={evidenceRef} className="flex scroll-mt-3 flex-col gap-3 xl:col-span-5">
            <EvidenceInspector
              activeCase={activeCase}
              lead={currentLead}
              showBoundingBoxes={showBoundingBoxes}
              onToggleBoundingBoxes={() => setShowBoundingBoxes((v) => !v)}
            />
            <AdjudicationDock
              lead={currentLead}
              officerRole={officer.role}
              reasonNote={reasonNote}
              onReasonNoteChange={setReasonNote}
              onVerdict={handleVerdict}
              submitting={submitting}
            />
          </section>

          {/* Intel tabs */}
          <section
            ref={intelRef}
            className={`scroll-mt-3 rounded-xl transition-shadow duration-300 xl:col-span-4 ${
              flashTarget === "intel" ? "ring-2 ring-agent/70 ring-offset-2 ring-offset-paper" : ""
            }`}
          >
            <Tabs.Root value={rightTab} onValueChange={setRightTab} className="flex flex-col gap-2">
              <Tabs.List className="agent-card grid grid-cols-3 gap-1 !shadow-none p-1">
                {[
                  { v: "gis", label: "GIS · IST" },
                  { v: "drift", label: "Drift" },
                  { v: "custody", label: "Custody" },
                ].map((t) => (
                  <Tabs.Trigger
                    key={t.v}
                    value={t.v}
                    className="rounded-lg px-2 py-1.5 text-[12px] font-semibold text-faint data-[state=active]:bg-agent/20 data-[state=active]:text-ink"
                  >
                    {t.label}
                  </Tabs.Trigger>
                ))}
              </Tabs.List>

              <Tabs.Content value="gis">
                <TrailMapPanel gis={gis} selectedCameraId={currentLead?.camera_id} />
              </Tabs.Content>
              <Tabs.Content value="drift">
                <DriftAnnexureView clockOffsets={driftOffsets} />
              </Tabs.Content>
              <Tabs.Content value="custody">
                <CustodyAuditTable
                  clips={clips}
                  events={auditEvents}
                  chainVerification={auditVerify}
                />
              </Tabs.Content>
            </Tabs.Root>
          </section>
        </main>

        {/* Agent command bar */}
        <div className="sticky bottom-0 p-3 pt-0">
          <AgentPromptBar
            activeCase={activeCase}
            hardwareTier={hardwareTier}
            onPrevLead={() => stepLead(-1)}
            onNextLead={() => stepLead(1)}
            onToggleBoxes={() => setShowBoundingBoxes((v) => !v)}
            onVerdict={handleVerdict}
            onExportPdf={() => handleExport("pdf")}
            onExportJson={() => handleExport("json")}
            readOnly={officer.role === "AUDITOR"}
            submitting={submitting}
          />
        </div>
      </div>

      {/* Agent Chat slide-over */}
      {chatOpen && (
        <div className="fixed inset-0 z-50" role="dialog" aria-label="Agent chat">
          <div
            className="absolute inset-0 bg-ink/30"
            onClick={() => {
              setChatOpen(false);
              setCurrentView("leads");
            }}
          />
          <div className="agent-slide-in absolute right-0 top-0 flex h-full w-full max-w-md flex-col border-l border-ink/10 bg-paper shadow-agent">
            <AgentChatPanel
              activeCase={activeCase}
              onClose={() => {
                setChatOpen(false);
                setCurrentView("leads");
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
};
