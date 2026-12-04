import React, { useEffect, useState } from "react";
import { FolderOpen, Play, FileText, AlertTriangle } from "lucide-react";
import { forensicApi } from "../api/client";
import type { ForensicCase, OfficerProfile, PipelineState } from "../types/forensic";
import { TopCaseBar } from "../components/TopCaseBar";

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

  // Local folder ingest form state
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
    <div className="min-h-screen bg-[#F4F6F8]">
      <TopCaseBar
        activeCase={null}
        officer={officer}
        onExportPdf={() => undefined}
        onExportJson={() => undefined}
        onBackToIngest={() => undefined}
        onLogout={onLogout}
      />

      <main className="mx-auto max-w-6xl space-y-4 p-4">
        {error && (
          <div className="rounded border border-[#991B1B]/30 bg-[#FEE2E2] px-3 py-2 text-[12px] text-[#991B1B]">
            {error}
          </div>
        )}

        {/* Synthetic Demo Quick Launch */}
        <div className="forensic-card flex flex-wrap items-center justify-between gap-4 p-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="rounded bg-[#FEF3C7] px-2 py-0.5 text-[11px] font-bold text-[#92400E]">
                [SYNTHETIC DEMO]
              </span>
              <h2 className="text-[14px] font-bold text-[#111827]">
                Zero-Real-Data Synthetic Corridor &amp; +862.0 s Drift Test Pack
              </h2>
            </div>
            <p className="mt-1 text-[12px] text-[#4B5563]">
              Loads 4 watermarked synthetic DVR clips, 1 reference image, Tamil + English queries, plate{" "}
              <span className="font-forensic-mono font-semibold text-[#111827]">TN 45 BX 7821</span>,
              and offline ANPR/FASTag CSVs across all 8 forensic stages.
            </p>
          </div>
          <button
            type="button"
            disabled={loadingDemo || officer.role === "AUDITOR"}
            onClick={handleLoadSyntheticDemo}
            className="flex items-center gap-2 rounded bg-[#1E293B] px-4 py-2 text-[12px] font-semibold text-white hover:bg-[#0F4C81] disabled:opacity-50"
          >
            <Play className="h-4 w-4" />
            <span>{loadingDemo ? "Running 8-Stage Pipeline..." : "Load & Run Synthetic Demo"}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* New Case Local Folder Ingest Form */}
          <form onSubmit={handleCreateLocalCase} className="forensic-card space-y-3 p-4 lg:col-span-7">
            <div className="flex items-center gap-2 border-b border-[#D5DCE4] pb-2">
              <FolderOpen className="h-4 w-4 text-[#0F4C81]" />
              <h3 className="text-[13px] font-bold text-[#111827]">
                New FIR Read-Only Evidence Ingest (1 Photo + Bilingual Query)
              </h3>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-[#4B5563]">FIR Number</label>
                <input
                  type="text"
                  required
                  value={firNumber}
                  onChange={(e) => setFirNumber(e.target.value)}
                  className="font-forensic-mono w-full rounded border border-[#D5DCE4] px-2.5 py-1.5 text-[12px]"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-[#4B5563]">Police Station</label>
                <input
                  type="text"
                  required
                  value={policeStation}
                  onChange={(e) => setPoliceStation(e.target.value)}
                  className="w-full rounded border border-[#D5DCE4] px-2.5 py-1.5 text-[12px]"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-semibold text-[#4B5563]">Case Title</label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full rounded border border-[#D5DCE4] px-2.5 py-1.5 text-[12px]"
              />
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-semibold text-[#4B5563]">
                Investigative Query — Tamil (தமிழ்)
              </label>
              <textarea
                rows={2}
                value={queryTamil}
                onChange={(e) => setQueryTamil(e.target.value)}
                className="w-full rounded border border-[#D5DCE4] px-2.5 py-1.5 text-[12px]"
              />
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-semibold text-[#4B5563]">
                Investigative Query — English
              </label>
              <input
                type="text"
                value={queryEnglish}
                onChange={(e) => setQueryEnglish(e.target.value)}
                className="w-full rounded border border-[#D5DCE4] px-2.5 py-1.5 text-[12px]"
              />
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-semibold text-[#4B5563]">
                Local Mounted Suspect Reference Photo Path (Read-Only)
              </label>
              <input
                type="text"
                value={photoPath}
                onChange={(e) => setPhotoPath(e.target.value)}
                className="font-forensic-mono w-full rounded border border-[#D5DCE4] px-2.5 py-1.5 text-[12px]"
              />
            </div>

            <button
              type="submit"
              disabled={officer.role === "AUDITOR"}
              className="rounded bg-[#1E293B] px-4 py-1.5 text-[12px] font-semibold text-white hover:bg-[#0F4C81] disabled:opacity-50"
            >
              Initialize Read-Only Case Ledger
            </button>
          </form>

          {/* Existing Authorized FIR Cases */}
          <div className="forensic-card p-4 lg:col-span-5">
            <div className="mb-3 flex items-center gap-2 border-b border-[#D5DCE4] pb-2">
              <FileText className="h-4 w-4 text-[#0F4C81]" />
              <h3 className="text-[13px] font-bold text-[#111827]">Authorized FIR Case Ledger</h3>
            </div>

            {cases.length === 0 ? (
              <div className="flex items-center gap-2 rounded border border-[#D5DCE4] bg-[#F8FAFC] p-3 text-[12px] text-[#4B5563]">
                <AlertTriangle className="h-4 w-4 text-[#92400E]" />
                <span>No cases ingested yet. Launch the synthetic demo pack or register a new FIR.</span>
              </div>
            ) : (
              <div className="space-y-2">
                {cases.map((c) => (
                  <button
                    key={c.case_id}
                    type="button"
                    onClick={() => onOpenCase(c)}
                    className="w-full rounded border border-[#D5DCE4] bg-[#FFFFFF] p-3 text-left hover:border-[#0F4C81] hover:bg-[#F8FAFC]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-forensic-mono text-[12px] font-bold text-[#0F4C81]">
                        {c.fir_number}
                      </span>
                      <span className="font-forensic-mono rounded border border-[#D5DCE4] bg-[#F4F6F8] px-1.5 py-0.5 text-[10px] text-[#111827]">
                        {c.status}
                      </span>
                    </div>
                    <div className="mt-1 text-[12px] font-semibold text-[#111827]">{c.title}</div>
                    <div className="mt-0.5 text-[11px] text-[#4B5563]">{c.police_station}</div>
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
