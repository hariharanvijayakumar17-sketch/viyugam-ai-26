import React from "react";
import { AlertTriangle, CheckCircle2, Flag, ShieldCheck, XCircle } from "lucide-react";
import type { CandidateLead, OfficerRole } from "../types/forensic";
import { ConfidenceMeter } from "./agent/primitives";

interface AdjudicationDockProps {
  lead: CandidateLead | null;
  officerRole: OfficerRole;
  reasonNote: string;
  onReasonNoteChange: (val: string) => void;
  onVerdict: (verdict: "ACCEPTED" | "FLAGGED" | "REJECTED") => void;
  submitting: boolean;
}

/**
 * Officer Approval Card: the agent proposes, you rule. The verdict and note
 * are hash-chained into the custody ledger.
 */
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
  const recommendsAccept = lead.fused_confidence >= 0.9;

  return (
    <div className="agent-card agent-fade-up p-4">
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <h3 className="agent-section-title">Your ruling</h3>
        <span
          className={`agent-pill ${
            lead.officer_verdict === "PENDING" ? "agent-pill-hold" : "agent-pill-signal"
          }`}
        >
          {lead.officer_verdict === "PENDING" ? "Awaiting verdict" : lead.officer_verdict}
        </span>
      </div>

      {/* Agent recommendation */}
      <div className="agent-inset mb-2.5 p-3">
        <div className="flex items-start gap-2">
          {recommendsAccept ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-signal" />
          ) : (
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-hold" />
          )}
          <div className="min-w-0 flex-1">
            <div className="text-[12px] font-semibold text-ink">
              {recommendsAccept ? "Agent: accept" : "Agent: needs your review"}
            </div>
            <div className="mt-1.5">
              <ConfidenceMeter value={lead.fused_confidence} threshold={0.9} />
            </div>
          </div>
        </div>
      </div>

      {isHeld && (
        <div className="mb-2.5 flex items-start gap-2 rounded-lg border border-hold/30 bg-hold/10 px-3 py-2 text-[12px] text-hold">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
          <span>Under the 0.90 gate — check the frame and hash before ruling.</span>
        </div>
      )}

      <div className="flex flex-col gap-2.5 lg:flex-row lg:items-end">
        <div className="flex-1">
          <label htmlFor="officer-reason-note" className="agent-label">
            Note · saved to audit log
          </label>
          <input
            id="officer-reason-note"
            type="text"
            disabled={isReadOnly || submitting}
            value={reasonNote}
            onChange={(e) => onReasonNoteChange(e.target.value)}
            placeholder="Why this ruling?"
            className="agent-input"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={isReadOnly || submitting}
            onClick={() => onVerdict("ACCEPTED")}
            className="agent-btn-ghost !border-signal/40 text-signal hover:!bg-signal/10"
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            <span>Accept</span>
            <kbd className="agent-kbd">A</kbd>
          </button>
          <button
            type="button"
            disabled={isReadOnly || submitting}
            onClick={() => onVerdict("FLAGGED")}
            className="agent-btn-ghost !border-hold/40 text-hold hover:!bg-hold/10"
          >
            <Flag className="h-3.5 w-3.5" />
            <span>Flag</span>
            <kbd className="agent-kbd">F</kbd>
          </button>
          <button
            type="button"
            disabled={isReadOnly || submitting}
            onClick={() => onVerdict("REJECTED")}
            className="agent-btn-ghost !border-reject/40 text-reject hover:!bg-reject/10"
          >
            <XCircle className="h-3.5 w-3.5" />
            <span>Reject</span>
            <kbd className="agent-kbd">R</kbd>
          </button>
        </div>
      </div>

      <div className="font-forensic-mono mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-ink/10 pt-2 text-[10px] text-faint">
        <span>
          {lead.adjudicated_by
            ? `Ruled by ${lead.adjudicated_by} · ${lead.adjudicated_at ?? ""}`
            : "No ruling yet"}
        </span>
        <span>
          <kbd className="agent-kbd">J</kbd> <kbd className="agent-kbd">K</kbd> lead ·{" "}
          <kbd className="agent-kbd">B</kbd> boxes
        </span>
      </div>
    </div>
  );
};
