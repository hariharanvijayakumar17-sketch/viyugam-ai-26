import React from "react";
import { AlertTriangle, Download, FileJson, FlaskConical } from "lucide-react";
import type { ForensicCase, OfficerProfile } from "../types/forensic";

interface TopCaseBarProps {
  activeCase: ForensicCase | null;
  officer: OfficerProfile;
  merkleRoot?: string;
  onExportPdf: () => void;
  onExportJson: () => void;
  onBackToIngest: () => void;
  onLogout: () => void;
  exporting?: boolean;
}

export const TopCaseBar: React.FC<TopCaseBarProps> = ({
  activeCase,
  officer,
  merkleRoot,
  onExportPdf,
  onExportJson,
  exporting = false,
}) => {
  const isSynthetic = Boolean(activeCase?.is_synthetic_demo);

  return (
    <header className="border-b border-ink/10 bg-card/70 backdrop-blur">
      {isSynthetic && (
        <div className="flex items-center justify-center gap-2 border-b border-hold/25 bg-hold/10 px-4 py-1 text-[11px] font-semibold text-hold">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          <span>
            SYNTHETIC DEMO — Controlled synthetic test pack. Zero real police or citizen
            surveillance data.
          </span>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2.5 px-4 py-2.5">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span className="agent-pill agent-pill-agent">
            <FlaskConical className="h-3 w-3" />
            Agentic Run
          </span>
          {activeCase ? (
            <>
              <span className="font-forensic-mono rounded-md border border-agent/40 bg-agent/10 px-2 py-0.5 text-[12px] font-bold text-agentSoft">
                {activeCase.fir_number}
              </span>
              <span className="hidden truncate text-[12px] text-muted md:inline">
                {activeCase.title} · {activeCase.police_station}
              </span>
              {merkleRoot && (
                <span
                  className="font-forensic-mono hidden rounded-md border border-ink/10 bg-ink/[0.06] px-2 py-0.5 text-[11px] text-faint xl:inline-block"
                  title={`RFC 6962 case Merkle root: ${merkleRoot}`}
                >
                  ⬡ {merkleRoot.slice(0, 12)}…{merkleRoot.slice(-6)}
                </span>
              )}
            </>
          ) : (
            <span className="text-[12px] text-faint">No active FIR case loaded</span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="font-forensic-mono hidden text-[11px] text-faint lg:inline">
            {officer.badge_id} · {officer.role}
          </span>
          {activeCase && officer.role !== "AUDITOR" && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={exporting}
                onClick={onExportPdf}
                className="agent-btn-primary !py-1.5"
              >
                <Download className="h-3.5 w-3.5" />
                <span>{exporting ? "Exporting…" : "Dossier PDF"}</span>
              </button>
              <button
                type="button"
                disabled={exporting}
                onClick={onExportJson}
                className="agent-btn-ghost !py-1.5"
                title="Export self-contained forensic JSON bundle"
              >
                <FileJson className="h-3.5 w-3.5" />
                <span>JSON</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
