import React from "react";
import { Download, FileJson, LogOut, ShieldCheck, UserCheck, AlertTriangle } from "lucide-react";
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
  onBackToIngest,
  onLogout,
  exporting = false,
}) => {
  const isSynthetic = Boolean(activeCase?.is_synthetic_demo);

  return (
    <header className="w-full border-b border-[#D5DCE4] bg-[#FFFFFF]">
      {isSynthetic && (
        <div className="flex items-center justify-center gap-2 border-b border-[#92400E]/30 bg-[#FEF3C7] px-4 py-1 text-[12px] font-semibold text-[#92400E]">
          <AlertTriangle className="h-3.5 w-3.5" />
          <span>
            [SYNTHETIC DEMO] — Controlled synthetic test pack loaded. Zero real police or citizen surveillance data.
          </span>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5">
        {/* Left: Workstation Identity & FIR Context */}
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBackToIngest}
            className="text-left focus:outline-none"
            title="Return to Case Ingest"
          >
            <div className="flex items-center gap-2">
              <span className="text-[15px] font-bold tracking-tight text-[#111827]">
                VIYUGAM AI
              </span>
              <span className="text-[12px] font-medium text-[#4B5563]">வியூகம் AI</span>
            </div>
          </button>

          <span className="h-4 w-px bg-[#D5DCE4]" />

          {activeCase ? (
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="font-forensic-mono rounded border border-[#0F4C81]/30 bg-[#F8FAFC] px-2 py-0.5 text-[12px] font-semibold text-[#0F4C81]">
                {activeCase.fir_number}
              </span>
              <span className="text-[12px] text-[#4B5563]">{activeCase.police_station}</span>
              {merkleRoot && (
                <span
                  className="font-forensic-mono hidden rounded border border-[#D5DCE4] bg-[#F4F6F8] px-2 py-0.5 text-[11px] text-[#4B5563] xl:inline-block"
                  title={`RFC 6962 Case Merkle Root: ${merkleRoot}`}
                >
                  MERKLE: {merkleRoot.slice(0, 12)}…{merkleRoot.slice(-6)}
                </span>
              )}
            </div>
          ) : (
            <span className="text-[12px] text-[#4B5563]">No Active FIR Case Loaded</span>
          )}
        </div>

        {/* Right: Persistent Air-Gap Indicator, Officer Badge, Dossier Export */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1.5 rounded border border-[#166534]/30 bg-[#DCFCE7] px-2.5 py-1 text-[11px] font-semibold tracking-wide text-[#166534]">
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>AIR-GAPPED | OFFLINE MODE | ZERO CLOUD EGRESS</span>
          </div>

          <div className="flex items-center gap-1.5 rounded border border-[#D5DCE4] bg-[#F8FAFC] px-2.5 py-1 text-[12px] text-[#111827]">
            <UserCheck className="h-3.5 w-3.5 text-[#4B5563]" />
            <span className="font-forensic-mono font-semibold">{officer.badge_id}</span>
            <span className="text-[#4B5563]">({officer.role})</span>
          </div>

          {activeCase && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={exporting}
                onClick={onExportPdf}
                className="flex items-center gap-1.5 rounded bg-[#1E293B] px-3 py-1.5 text-[12px] font-medium text-white hover:bg-[#0F4C81] disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" />
                <span>{exporting ? "Exporting..." : "Export Dossier PDF"}</span>
              </button>
              <button
                type="button"
                disabled={exporting}
                onClick={onExportJson}
                className="flex items-center gap-1 rounded border border-[#D5DCE4] bg-[#FFFFFF] px-2.5 py-1.5 text-[12px] font-medium text-[#111827] hover:bg-[#F4F6F8] disabled:opacity-50"
                title="Export Self-Contained Forensic JSON Bundle"
              >
                <FileJson className="h-3.5 w-3.5 text-[#4B5563]" />
                <span>JSON</span>
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={onLogout}
            className="flex items-center gap-1 rounded border border-[#D5DCE4] bg-[#FFFFFF] px-2.5 py-1.5 text-[12px] text-[#4B5563] hover:text-[#111827]"
            title="Lock Workstation & Sign Out"
          >
            <LogOut className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </header>
  );
};
