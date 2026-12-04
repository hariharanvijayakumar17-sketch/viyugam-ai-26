import React from "react";
import { AlertTriangle, CheckCircle2, Flag, XCircle } from "lucide-react";
import type { CandidateLead, OfficerRole } from "../types/forensic";

interface AdjudicationDockProps {
  lead: CandidateLead | null;
  officerRole: OfficerRole;
  reasonNote: string;
  onReasonNoteChange: (val: string) => void;
  onVerdict: (verdict: "ACCEPTED" | "FLAGGED" | "REJECTED") => void;
  submitting: boolean;
}

export const AdjudicationDock: React.FC<AdjudicationDockProps> = ({
  lead,
  officerRole,
  reasonNote,
  onReasonNoteChange,
  onVerdict,
  submitting,
}) => {
  if (!lead) return null;

  const isHeld = lead.gate_status === "HOLD_MANUAL_REVIEW" || lead.fused_confidence < 0.9;
  const isReadOnly = officerRole === "AUDITOR";

  return (
    <div className="forensic-card p-3">
      {isHeld && (
        <div className="mb-3 flex items-center gap-2 rounded border border-[#92400E]/30 bg-[#FEF3C7] px-3 py-2 text-[12px] font-semibold text-[#92400E]">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>
            MANDATORY OFFICER REVIEW GATE (&lt; 0.90 THRESHOLD): Fused confidence is{" "}
            <span className="font-forensic-mono">{lead.fused_confidence.toFixed(4)}</span>. Inspect
            raw uncropped frame &amp; SHA-256 digest before accepting or rejecting.
          </span>
        </div>
      )}

      <div className="flex flex-col gap-2.5 md:flex-row md:items-center md:justify-between">
        <div className="flex-1">
          <label
            htmlFor="officer-reason-note"
            className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-[#4B5563]"
          >
            Officer Adjudication Note (Recorded in Append-Only Audit Log)
          </label>
          <input
            id="officer-reason-note"
            type="text"
            disabled={isReadOnly || submitting}
            value={reasonNote}
            onChange={(e) => onReasonNoteChange(e.target.value)}
            placeholder="e.g., Confirmed navy jacket & ochre scarf against raw uncropped frame"
            className="w-full rounded border border-[#D5DCE4] bg-[#FFFFFF] px-2.5 py-1.5 text-[12px] text-[#111827] focus:border-[#0F4C81] focus:outline-none disabled:bg-[#F4F6F8]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-3 md:pt-5">
          <button
            type="button"
            disabled={isReadOnly || submitting}
            onClick={() => onVerdict("ACCEPTED")}
            className="flex items-center gap-1.5 rounded border border-[#166534]/40 bg-[#DCFCE7] px-3 py-1.5 text-[12px] font-semibold text-[#166534] hover:bg-[#bbf7d0] disabled:opacity-45"
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            <span>Accept</span>
            <kbd className="forensic-kbd">A</kbd>
          </button>

          <button
            type="button"
            disabled={isReadOnly || submitting}
            onClick={() => onVerdict("FLAGGED")}
            className="flex items-center gap-1.5 rounded border border-[#92400E]/40 bg-[#FEF3C7] px-3 py-1.5 text-[12px] font-semibold text-[#92400E] hover:bg-[#fde68a] disabled:opacity-45"
          >
            <Flag className="h-3.5 w-3.5" />
            <span>Flag</span>
            <kbd className="forensic-kbd">F</kbd>
          </button>

          <button
            type="button"
            disabled={isReadOnly || submitting}
            onClick={() => onVerdict("REJECTED")}
            className="flex items-center gap-1.5 rounded border border-[#991B1B]/40 bg-[#FEE2E2] px-3 py-1.5 text-[12px] font-semibold text-[#991B1B] hover:bg-[#fecaca] disabled:opacity-45"
          >
            <XCircle className="h-3.5 w-3.5" />
            <span>Reject</span>
            <kbd className="forensic-kbd">R</kbd>
          </button>
        </div>
      </div>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-[#D5DCE4] pt-2 text-[11px] text-[#4B5563]">
        <div>
          Current Verdict:{" "}
          <span className="font-forensic-mono font-semibold text-[#111827]">
            {lead.officer_verdict}
          </span>
          {lead.adjudicated_by && (
            <span className="ml-2">
              by <span className="font-forensic-mono">{lead.adjudicated_by}</span>
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <span>
            Navigate: <kbd className="forensic-kbd">J</kbd> Next / <kbd className="forensic-kbd">K</kbd> Prev
          </span>
          <span>
            Boxes: <kbd className="forensic-kbd">B</kbd>
          </span>
        </div>
      </div>
    </div>
  );
};
