import React from "react";
import { AlertTriangle, CheckCircle2, Flag, Lock, Sparkles, XCircle } from "lucide-react";
import type { CandidateLead, OfficerRole } from "../types/forensic";
import { Spinner, VerdictPill } from "./agent/primitives";

type Verdict = "ACCEPTED" | "FLAGGED" | "REJECTED";

interface AdjudicationDockProps {
  lead: CandidateLead | null;
  officerRole: OfficerRole;
  reasonNote: string;
  onReasonNoteChange: (val: string) => void;
  onVerdict: (verdict: Verdict) => void;
  submitting: Verdict | null;
}

const ACTIONS: Array<{ verdict: Verdict; label: string; key: string; icon: typeof Flag; cls: string }> = [
  { verdict: "ACCEPTED", label: "Accept", key: "A", icon: CheckCircle2, cls: "btn-ok" },
  { verdict: "FLAGGED", label: "Flag", key: "F", icon: Flag, cls: "btn-warn" },
  { verdict: "REJECTED", label: "Reject", key: "R", icon: XCircle, cls: "btn-danger" },
];

/**
 * Officer approval card. The agent proposes, the officer decides; the
 * ruling and note are appended to the hash-chained custody ledger.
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

  const isReadOnly = officerRole === "AUDITOR";
  const recommendsAccept = lead.fused_confidence >= 0.9;
  const ruled = lead.officer_verdict !== "PENDING";

  return (
    <section className="card overflow-hidden" aria-labelledby="approval-title">
      <div className="card-header">
        <div>
          <h2 id="approval-title" className="text-sm font-semibold">
            Officer ruling
          </h2>
          <p className="text-xs text-ink2">Human-in-the-loop · written to the audit chain</p>
        </div>
        <VerdictPill verdict={lead.officer_verdict} gateStatus={lead.gate_status} />
      </div>

      <div className="space-y-4 p-4">
        {/* Agent recommendation */}
        <div
          className={`flex items-start gap-3 rounded-md border p-3.5 ${
            recommendsAccept ? "border-accent/25 bg-accent/[0.06]" : "border-warn/25 bg-warn/[0.06]"
          }`}
        >
          {recommendsAccept ? (
            <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-accentSoft" aria-hidden="true" />
          ) : (
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warn" aria-hidden="true" />
          )}
          <div className="min-w-0 text-sm">
            <div className="font-medium text-ink0">
              {recommendsAccept ? "Agent suggests accepting this lead" : "Agent asks for a manual review"}
            </div>
            <p className="mt-0.5 text-ink1">
              {recommendsAccept
                ? `Fused confidence ${lead.fused_confidence.toFixed(3)} clears the 0.90 gate. Check the raw frame before you rule.`
                : `Fused confidence ${lead.fused_confidence.toFixed(3)} is below the 0.90 gate. Compare the raw frame and digest against the reference.`}
            </p>
          </div>
        </div>

        <div>
          <label htmlFor="officer-reason-note" className="label">
            Note for the record <span className="font-normal text-ink2">(optional)</span>
          </label>
          <textarea
            id="officer-reason-note"
            rows={2}
            disabled={isReadOnly || Boolean(submitting)}
            value={reasonNote}
            onChange={(e) => onReasonNoteChange(e.target.value)}
            placeholder="e.g. Navy jacket and ochre scarf confirmed against raw frame"
            className="input"
          />
        </div>

        {isReadOnly ? (
          <div className="flex items-center gap-2 rounded-md border border-white/[0.08] bg-surface2 px-3.5 py-3 text-sm text-ink1">
            <Lock className="h-4 w-4 shrink-0 text-ink2" aria-hidden="true" />
            Auditors have read-only access and cannot rule on leads.
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-2">
            {ACTIONS.map(({ verdict, label, key, icon: Icon, cls }) => {
              const busy = submitting === verdict;
              const current = lead.officer_verdict === verdict;
              return (
                <button
                  key={verdict}
                  type="button"
                  disabled={Boolean(submitting)}
                  onClick={() => onVerdict(verdict)}
                  className={`btn ${cls} h-10 ${current ? "ring-1 ring-inset ring-current" : ""}`}
                  aria-keyshortcuts={key}
                  aria-pressed={current}
                >
                  {busy ? <Spinner className="h-4 w-4 text-current" /> : <Icon className="h-4 w-4" aria-hidden="true" />}
                  <span>{label}</span>
                  <kbd className="kbd hidden sm:inline-flex">{key}</kbd>
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] px-4 py-3 text-xs text-ink2">
        <span className="mono truncate">
          {ruled && lead.adjudicated_by
            ? `Ruled by ${lead.adjudicated_by}${lead.adjudicated_at ? ` · ${lead.adjudicated_at}` : ""}`
            : "No ruling recorded yet"}
        </span>
        <span className="hidden items-center gap-1.5 sm:flex">
          <kbd className="kbd">J</kbd>
          <kbd className="kbd">K</kbd> move ·
          <kbd className="kbd">B</kbd> overlay
        </span>
      </div>
    </section>
  );
};
