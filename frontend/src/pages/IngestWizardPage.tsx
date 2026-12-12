import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  AtSign,
  Bot,
  FileText,
  FlaskConical,
  FolderOpen,
  Play,
} from "lucide-react";
import { forensicApi } from "../api/client";
import type { ForensicCase, OfficerProfile, PipelineState } from "../types/forensic";
import { AgentSidebar } from "../components/agent/AgentSidebar";
import { AgentLoader, SectionHeader, ToolChip } from "../components/agent/primitives";

interface IngestWizardPageProps {
  officer: OfficerProfile;
  onOpenCase: (c: ForensicCase, pipeline?: PipelineState) => void;
  onLogout: () => void;
}

export const IngestWizardPage: React.FC<IngestWizardPageProps> = ({
  officer,
  onOpenCase,
  onLogout,
}) => {
  const [cases, setCases] = useState<ForensicCase[]>([]);
  const [loadingDemo, setLoadingDemo] = useState(false);
  const [error, setError] = useState("");
  const [collapsed, setCollapsed] = useState(false);
  const [hardwareTier, setHardwareTier] = useState<string>("");

  const [firNumber, setFirNumber] = useState("FIR-2026-LOCAL-002");
  const [policeStation, setPoliceStation] = useState("Tiruchirappalli Cyber Crime PS");
  const [title, setTitle] = useState("Offline DVR Corridor Investigation");
  const [queryTamil, setQueryTamil] = useState(
    "நீல நிற சட்டை மற்றும் மஞ்சள் சால்வை அணிந்த நபர் வெள்ளை காரில் ஏறிச் சென்றார்"
  );
  const [queryEnglish, setQueryEnglish] = useState(
    "Person wearing blue jacket and ochre scarf boarding a white hatchback car"
  );
  const [photoPath, setPhotoPath] = useState("/app/data/synthetic_case_001/suspect_reference.png");

  useEffect(() => {
    forensicApi
      .listCases()
      .then((res) => setCases(res.cases))
      .catch(() => undefined);
    forensicApi
      .getHealth()
      .then((h) => setHardwareTier(h.hardware_tier))
      .catch(() => undefined);
  }, []);

  const handleLoadSyntheticDemo = async () => {
    setError("");
    setLoadingDemo(true);
    try {
      const res = await forensicApi.loadSyntheticDemo();
      onOpenCase(res.case, res.pipeline);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to run synthetic demo pack");
    } finally {
      setLoadingDemo(false);
    }
  };

  const handleCreateLocalCase = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    try {
      const created = await forensicApi.createCase({
        fir_number: firNumber,
        police_station: policeStation,
        district: "Tiruchirappalli",
        title,
        query_tamil: queryTamil,
        query_english: queryEnglish,
        suspect_photo_path: photoPath,
        is_synthetic_demo: false,
      });
      onOpenCase(created);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to create FIR case");
    }
  };

  return (
    <div className="flex min-h-screen bg-paper">
      <AgentSidebar
        officer={officer}
        activeCase={null}
        collapsed={collapsed}
        onToggleCollapse={() => setCollapsed((v) => !v)}
        currentView="launch"
        onNavigate={(view) => {
          if (view === "launch") window.scrollTo({ top: 0, behavior: "smooth" });
        }}
        disabledIds={["run", "leads", "evidence", "gis", "drift", "custody", "chat"]}
        hardwareTier={hardwareTier}
        onLogout={onLogout}
      />

      <main className="mx-auto w-full max-w-6xl flex-1 space-y-4 p-4 lg:p-6">
        <div className="agent-fade-up">
          <h1 className="flex items-center gap-2 text-[18px] font-bold tracking-tight text-ink">
            <Bot className="h-5 w-5 text-agentSoft" />
            Mission launch
          </h1>
          <p className="mt-0.5 text-[12px] text-muted">
            Brief the agent with a bilingual query and one reference photo — evidence stays
            read-only, every step is traced.
          </p>
        </div>

        {error && (
          <div className="flex items-center gap-2 rounded-lg border border-reject/30 bg-reject/10 px-3 py-2 text-[12px] text-reject">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Synthetic demo agent card */}
        <div className="agent-card agent-fade-up p-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="agent-pill agent-pill-hold">
                  <FlaskConical className="h-3 w-3" />
                  Synthetic demo
                </span>
                <h2 className="text-[14px] font-bold text-ink">
                  Zero-real-data corridor · +862.0s drift test pack
                </h2>
              </div>
              <p className="mt-1.5 max-w-2xl text-[12px] leading-relaxed text-muted">
                Loads 4 watermarked synthetic DVR clips, 1 reference image, Tamil + English
                queries, plate{" "}
                <span className="font-forensic-mono font-semibold text-ink">
                  TN 45 BX 7821
                </span>
                , and offline ANPR/FASTag CSVs — then runs the full 8-stage agent pipeline in
                one click.
              </p>
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                <ToolChip label="4 clips" detail="watermarked" />
                <ToolChip label="ta→en" detail="offline NMT" />
                <ToolChip label="anpr+fastag" detail="csv join" />
                <ToolChip label="drift +862s" detail="RANSAC" />
              </div>
            </div>
            <button
              type="button"
              disabled={loadingDemo || officer.role === "AUDITOR"}
              onClick={handleLoadSyntheticDemo}
              className="agent-btn-primary"
            >
              <Play className="h-4 w-4" />
              <span>{loadingDemo ? "Agent running…" : "Launch agent run"}</span>
            </button>
          </div>
          {loadingDemo && (
            <div className="mt-3">
              <AgentLoader
                label="Agent is running the 8-stage pipeline"
                hint="Ingest · detect · track · Re-ID · handoff · drift · GIS · dossier"
              />
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* New case composer */}
          <form
            onSubmit={handleCreateLocalCase}
            className="agent-card agent-fade-up space-y-3 p-4 lg:col-span-7"
          >
            <SectionHeader icon={FolderOpen} title="New FIR · read-only ingest" />
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="agent-label" htmlFor="fir">FIR number</label>
                <input
                  id="fir"
                  type="text"
                  required
                  value={firNumber}
                  onChange={(e) => setFirNumber(e.target.value)}
                  className="agent-input font-forensic-mono"
                />
              </div>
              <div>
                <label className="agent-label" htmlFor="ps">Police station</label>
                <input
                  id="ps"
                  type="text"
                  required
                  value={policeStation}
                  onChange={(e) => setPoliceStation(e.target.value)}
                  className="agent-input"
                />
              </div>
            </div>

            <div>
              <label className="agent-label" htmlFor="ctitle">Case title</label>
              <input
                id="ctitle"
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="agent-input"
              />
            </div>

            <div className="agent-inset space-y-2.5 p-3">
              <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-widest text-faint">
                <AtSign className="h-3.5 w-3.5 text-agentSoft" />
                <span>Investigative brief · bilingual</span>
              </div>
              <div>
                <label className="agent-label" htmlFor="qta">Tamil · தமிழ்</label>
                <textarea
                  id="qta"
                  rows={2}
                  value={queryTamil}
                  onChange={(e) => setQueryTamil(e.target.value)}
                  className="agent-input"
                />
              </div>
              <div>
                <label className="agent-label" htmlFor="qen">English</label>
                <input
                  id="qen"
                  type="text"
                  value={queryEnglish}
                  onChange={(e) => setQueryEnglish(e.target.value)}
                  className="agent-input"
                />
              </div>
            </div>

            <div>
              <label className="agent-label" htmlFor="photo">
                Suspect reference photo · local read-only path
              </label>
              <input
                id="photo"
                type="text"
                value={photoPath}
                onChange={(e) => setPhotoPath(e.target.value)}
                className="agent-input font-forensic-mono"
              />
            </div>

            <button
              type="submit"
              disabled={officer.role === "AUDITOR"}
              className="agent-btn-primary"
            >
              <FolderOpen className="h-4 w-4" />
              <span>Initialize case ledger</span>
            </button>
          </form>

          {/* Case ledger records */}
          <div className="agent-card agent-fade-up p-4 lg:col-span-5">
            <SectionHeader
              icon={FileText}
              title={`Authorized FIR ledger · ${cases.length}`}
            />
            {cases.length === 0 ? (
              <div className="agent-inset flex items-center gap-2 p-3 text-[12px] text-muted">
                <AlertTriangle className="h-4 w-4 shrink-0 text-hold" />
                <span>No cases yet — launch the synthetic pack or register a new FIR.</span>
              </div>
            ) : (
              <div className="max-h-[520px] space-y-2 overflow-y-auto pr-0.5">
                {cases.map((c) => (
                  <button
                    key={c.case_id}
                    type="button"
                    onClick={() => onOpenCase(c)}
                    className="agent-inset w-full p-3 text-left transition-colors hover:border-agent/40 hover:bg-agent/5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-forensic-mono text-[12px] font-bold text-agentSoft">
                        {c.fir_number}
                      </span>
                      <span className="agent-pill !py-0">
                        <span className="font-forensic-mono text-[10px]">{c.status}</span>
                      </span>
                    </div>
                    <div className="mt-1 text-[12px] font-semibold text-ink">{c.title}</div>
                    <div className="mt-0.5 text-[11px] text-faint">{c.police_station}</div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
};
