import React, { useCallback, useEffect, useState } from "react";
import * as Tabs from "@radix-ui/react-tabs";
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

interface WorkbenchPageProps {
  activeCase: ForensicCase;
  initialPipeline?: PipelineState;
  officer: OfficerProfile;
  onBackToIngest: () => void;
  onLogout: () => void;
}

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

  const [driftOffsets, setDriftOffsets] = useState<ClockOffsetRecord[]>([]);
  const [gis, setGis] = useState<GisPayload | null>(null);
  const [auditEvents, setAuditEvents] = useState<AuditEvent[]>([]);
  const [auditVerify, setAuditVerify] = useState<{
    valid: boolean;
    checked_count: number;
    chain_head_hash?: string;
  } | null>(null);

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
    loadWorkspaceData().catch(() => undefined);
  }, [loadWorkspaceData]);

  const currentLead = leads[selectedIdx] ?? null;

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

  // Full Forensic Keyboard Workflow: A (Accept), F (Flag), R (Reject), J/K (Next/Prev), B (Boxes)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;

      const key = e.key.toLowerCase();
      if (key === "j") {
        setSelectedIdx((i) => Math.min(Math.max(0, leads.length - 1), i + 1));
      } else if (key === "k") {
        setSelectedIdx((i) => Math.max(0, i - 1));
      } else if (key === "b") {
        setShowBoundingBoxes((prev) => !prev);
      } else if (key === "a") {
        handleVerdict("ACCEPTED");
      } else if (key === "f") {
        handleVerdict("FLAGGED");
      } else if (key === "r") {
        handleVerdict("REJECTED");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleVerdict, leads.length]);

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

  return (
    <div className="flex min-h-screen flex-col bg-[#F4F6F8]">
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

      {pipeline && <PipelineStepper stages={pipeline.stages} />}

      {/* High-Density 3-Column Forensic Investigation Workbench */}
      <main className="grid flex-1 grid-cols-1 gap-3 p-3 xl:grid-cols-12">
        {/* Column 1 (Left): Candidate Leads Queue */}
        <section className="forensic-card flex flex-col overflow-hidden xl:col-span-3">
          <div className="flex items-center justify-between border-b border-[#D5DCE4] bg-[#F8FAFC] px-3 py-2">
            <h2 className="text-[12px] font-bold uppercase tracking-wider text-[#111827]">
              Candidate Leads ({leads.length})
            </h2>
            <span className="font-forensic-mono text-[10px] text-[#4B5563]">Gate: &lt;0.90 Hold</span>
          </div>

          <div className="divide-y divide-[#D5DCE4] overflow-y-auto">
            {leads.length === 0 ? (
              <div className="p-4 text-[12px] text-[#4B5563]">No candidate leads available.</div>
            ) : (
              leads.map((ld, idx) => {
                const selected = idx === selectedIdx;
                const badgeClass =
                  ld.officer_verdict === "ACCEPTED"
                    ? "bg-[#DCFCE7] text-[#166534]"
                    : ld.officer_verdict === "REJECTED"
                    ? "bg-[#FEE2E2] text-[#991B1B]"
                    : ld.officer_verdict === "FLAGGED" || ld.gate_status === "HOLD_MANUAL_REVIEW"
                    ? "bg-[#FEF3C7] text-[#92400E]"
                    : "bg-[#F4F6F8] text-[#111827]";

                return (
                  <button
                    key={ld.lead_id}
                    type="button"
                    onClick={() => setSelectedIdx(idx)}
                    className={`w-full p-3 text-left transition-colors ${
                      selected
                        ? "border-l-4 border-l-[#0F4C81] bg-[#F8FAFC]"
                        : "bg-[#FFFFFF] hover:bg-[#F8FAFC]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-forensic-mono text-[12px] font-bold text-[#111827]">
                        {ld.camera_id}
                      </span>
                      <span className={`font-forensic-mono rounded px-1.5 py-0.5 text-[10px] font-semibold ${badgeClass}`}>
                        {ld.officer_verdict !== "PENDING"
                          ? ld.officer_verdict
                          : ld.gate_status === "HOLD_MANUAL_REVIEW"
                          ? "HOLD <0.90"
                          : "HIGH CONF"}
                      </span>
                    </div>
                    <div className="font-forensic-mono mt-1 flex items-center justify-between text-[11px] text-[#4B5563]">
                      <span>Conf: {ld.fused_confidence.toFixed(4)}</span>
                      <span>
                        Δ {ld.offset_applied_sec >= 0 ? "+" : ""}
                        {ld.offset_applied_sec.toFixed(1)} s
                      </span>
                    </div>
                    {ld.handoff && (
                      <div className="font-forensic-mono mt-1 text-[11px] font-semibold text-[#0F4C81]">
                        Handoff Plate: {ld.handoff.plate_validated}
                      </div>
                    )}
                  </button>
                );
              })
            )}
          </div>
        </section>

        {/* Column 2 (Center): Raw Evidence Inspector & Mandatory Officer Gate Dock */}
        <section className="flex flex-col gap-3 xl:col-span-5">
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

        {/* Column 3 (Right): Offline GIS Trail, Drift Annexure & Custody Audit Ledger */}
        <section className="xl:col-span-4">
          <Tabs.Root defaultValue="gis" className="flex flex-col gap-2">
            <Tabs.List className="grid grid-cols-3 rounded border border-[#D5DCE4] bg-[#FFFFFF] p-1">
              <Tabs.Trigger
                value="gis"
                className="rounded px-2 py-1.5 text-[12px] font-semibold text-[#4B5563] data-[state=active]:bg-[#1E293B] data-[state=active]:text-white"
              >
                GIS &amp; Timeline
              </Tabs.Trigger>
              <Tabs.Trigger
                value="drift"
                className="rounded px-2 py-1.5 text-[12px] font-semibold text-[#4B5563] data-[state=active]:bg-[#1E293B] data-[state=active]:text-white"
              >
                Drift Annexure
              </Tabs.Trigger>
              <Tabs.Trigger
                value="custody"
                className="rounded px-2 py-1.5 text-[12px] font-semibold text-[#4B5563] data-[state=active]:bg-[#1E293B] data-[state=active]:text-white"
              >
                Custody Ledger
              </Tabs.Trigger>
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
    </div>
  );
};
