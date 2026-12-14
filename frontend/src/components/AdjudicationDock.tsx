import React, { useEffect, useState } from "react";
import { Lock } from "lucide-react";
import type { CandidateLead, OfficerRole } from "../types/forensic";
import { Spinner, VerdictPill } from "./agent/primitives";
import { ThinkingState, type ThinkingRow } from "./beautiful/ThinkingState";
import { EntityChip, SentPill, SignalMeter, ValuePill } from "./beautiful/Recommendation";
import { RollingDigits } from "./beautiful/RollingDigits";

type Verdict = "ACCEPTED" | "FLAGGED" | "REJECTED";

interface AdjudicationDockProps {
  lead: CandidateLead | null;
  officerRole: OfficerRole;
  reasonNote: string;
  onReasonNoteChange: (val: string) => void;
  onVerdict: (verdict: Verdict) => void;
  submitting: Verdict | null;
  /** position of the lead in the current queue (1-based) */
  position?: { index: number; total: number };
  onPrev?: () => void;
  onNext?: () => void;
}

type Option = {
  verdict: Verdict;
  key: string;
  title: string;
  short: string;
  cta: string;
  ctaClass: string;
};

const OPTIONS: Record<Verdict, Option> = {
  ACCEPTED: {
    verdict: "ACCEPTED",
    key: "A",
    title: "Accept this lead?",
    short: "Accept as a corroborated sighting",
    cta: "Accept",
    ctaClass: "btn-accent",
  },
  FLAGGED: {
    verdict: "FLAGGED",
    key: "F",
    title: "Flag this lead for review?",
    short: "Flag and hold for a second officer",
    cta: "Flag for review",
    ctaClass: "btn-ink",
  },
  REJECTED: {
    verdict: "REJECTED",
    key: "R",
    title: "Reject this lead?",
    short: "Reject and keep it out of the dossier",
    cta: "Reject",
    ctaClass: "btn-danger",
  },
};

const RULED_LABEL: Record<Verdict, { text: string; tone: "green" | "orange" | "red" }> = {
  ACCEPTED: { text: "Accepted · on the ledger", tone: "green" },
  FLAGGED: { text: "Flagged · on the ledger", tone: "orange" },
  REJECTED: { text: "Rejected · on the ledger", tone: "red" },
};

function signalFor(conf: number) {
  if (conf >= 0.9) return { signal: 3, tone: "var(--green)", label: "High confidence", pill: "green" as const };
  if (conf >= 0.75) return { signal: 2, tone: "var(--orange)", label: "Needs review", pill: "orange" as const };
  return { signal: 1, tone: "var(--red)", label: "Weak signal", pill: "red" as const };
}

const Ico: React.FC<{ d: string }> = ({ d }) => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={d} />
  </svg>
);

/**
 * Officer ruling — beautifului.dev ApprovalCard + RecommendationCard.
 * The agent proposes one ruling with a signal meter; "Alternatives" opens a
 * drawer with the other two; the note is the card's free-text answer; the
 * footer steps through the queue with an odometer counter.
 */
export const AdjudicationDock: React.FC<AdjudicationDockProps> = ({
  lead,
  officerRole,
  reasonNote,
  onReasonNoteChange,
  onVerdict,
  submitting,
  position,
  onPrev,
  onNext,
}) => {
  const recommended: Verdict = lead && lead.fused_confidence >= 0.9 ? "ACCEPTED" : "FLAGGED";
  const [selected, setSelected] = useState<Verdict>(recommended);
  const [altOpen, setAltOpen] = useState(false);

  // A new lead starts from the agent's recommendation.
  useEffect(() => {
    setSelected(recommended);
    setAltOpen(false);
  }, [lead?.lead_id, recommended]);

  if (!lead) return null;

  const isReadOnly = officerRole === "AUDITOR";
  const sig = signalFor(lead.fused_confidence);
  const option = OPTIONS[selected];
  const order: Verdict[] = [recommended, ...(["ACCEPTED", "FLAGGED", "REJECTED"] as Verdict[]).filter((v) => v !== recommended)];
  const others = order.filter((v) => v !== selected);
  const ruled = lead.officer_verdict !== "PENDING" ? (lead.officer_verdict as Verdict) : null;
  const camera = <EntityChip name={lead.camera_id} mono />;
  const conf = <ValuePill tone={sig.pill}>{lead.fused_confidence.toFixed(3)}</ValuePill>;

  const body =
    selected === "ACCEPTED" ? (
      <>
        {camera} matched the reference at {conf}
        {lead.fused_confidence >= 0.9 ? ", clearing the 0.90 gate" : ", below the 0.90 gate"}
        {lead.handoff?.plate_validated ? (
          <>
            , and joins plate <ValuePill>{lead.handoff.plate_validated}</ValuePill>
          </>
        ) : null}
        .
      </>
    ) : selected === "FLAGGED" ? (
      <>
        Hold {camera} at {conf} for a second officer. Compare the raw frame with the reference before it reaches the
        dossier.
      </>
    ) : (
      <>
        Exclude {camera} from the dossier. The ruling and your note are hash-chained to the custody ledger.
      </>
    );

  const sign = lead.offset_applied_sec >= 0 ? "+" : "";
  const reasoning: ThinkingRow[] = [
    { primary: "Face match · ArcFace", secondary: lead.face_score.toFixed(3) },
    { primary: "Body match · OpenCLIP B/32", secondary: lead.body_score.toFixed(3) },
    { primary: "Tamil → English query", secondary: lead.text_score.toFixed(3) },
    ...(lead.handoff
      ? [
          {
            primary: `Vehicle handoff · ${lead.handoff.plate_validated}`,
            secondary: lead.handoff.handoff_confidence.toFixed(3),
            tone: lead.handoff.speed_anomaly_flag ? ("danger" as const) : undefined,
          },
        ]
      : []),
    { primary: "DVR clock calibrated to IST", secondary: `${sign}${lead.offset_applied_sec.toFixed(1)} s` },
    {
      primary: lead.gate_status === "AUTO_HIGH" ? "Cleared the 0.90 officer gate" : "Held below the 0.90 officer gate",
      secondary: lead.fused_confidence.toFixed(3),
      tone: lead.gate_status === "AUTO_HIGH" ? undefined : ("warn" as const),
    },
  ];

  return (
    <section className="card overflow-hidden" aria-labelledby="approval-title" style={{ animation: "fade-up 380ms cubic-bezier(0.23,1,0.32,1) both" }}>
      <div className="p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 id="approval-title" key={option.verdict} className="text-[14px] font-medium text-ink" style={{ animation: "fade-in 180ms ease-out both" }}>
              {isReadOnly ? "Officer ruling" : option.title}
            </h2>
            <span className="mt-1 flex items-center gap-2">
              <SignalMeter signal={sig.signal} tone={sig.tone} label={`Agent signal: ${sig.label}`} />
              <span className="text-[12px] font-medium text-ink-2">{sig.label}</span>
              {selected === recommended && !isReadOnly && <span className="text-[11.5px] text-ink-3">· agent’s pick</span>}
            </span>
          </div>
          <VerdictPill verdict={lead.officer_verdict} gateStatus={lead.gate_status} />
        </div>

        <p key={`${lead.lead_id}-${selected}`} className="mt-2.5 min-h-12 text-[13px] leading-relaxed text-ink-2" style={{ animation: "fade-in 180ms ease-out both" }}>
          {body}
        </p>

        <div className="mt-2">
          <ThinkingState key={lead.lead_id} rows={reasoning} doneLabel={`Weighed ${reasoning.length} signals`} />
        </div>

        {ruled && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <SentPill tone={RULED_LABEL[ruled].tone}>{RULED_LABEL[ruled].text}</SentPill>
            {lead.adjudicated_by && (
              <span className="mono truncate text-[11.5px] text-ink-3">
                {lead.adjudicated_by}
                {lead.adjudicated_at ? ` · ${lead.adjudicated_at}` : ""}
              </span>
            )}
          </div>
        )}

        {!isReadOnly && (
          <label className="mt-3 flex items-center gap-1.5 rounded-control bg-inset py-1 pl-1 pr-2 shadow-hairline transition-shadow duration-150 focus-within:shadow-[0_0_0_1.5px_rgb(var(--c-accent)/0.6)]">
            <span className="flex size-6 shrink-0 items-center justify-center text-ink-3">
              <Ico d="M17 3a2.8 2.8 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5z" />
            </span>
            <span className="sr-only">Note for the record (optional)</span>
            <input
              id="officer-reason-note"
              value={reasonNote}
              disabled={Boolean(submitting)}
              onChange={(e) => onReasonNoteChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !submitting) {
                  e.preventDefault();
                  onVerdict(selected);
                }
              }}
              placeholder="Add a note for the record… (optional)"
              className="h-7 min-w-0 flex-1 bg-transparent text-[13px] text-ink outline-none placeholder:text-ink-3 focus-visible:outline-none"
            />
          </label>
        )}
      </div>

      {/* Alternatives drawer */}
      {!isReadOnly && (
        <div
          className="grid transition-[grid-template-rows,opacity] duration-300"
          style={{ gridTemplateRows: altOpen ? "1fr" : "0fr", opacity: altOpen ? 1 : 0, transitionTimingFunction: "cubic-bezier(0.16, 1, 0.3, 1)" }}
          aria-hidden={!altOpen}
        >
          <div className="min-h-0 overflow-hidden">
            <div className="border-t border-line px-2 py-2">
              <p className="px-1.5 pb-1 text-[11px] font-medium text-ink-3">Other rulings</p>
              {others.map((v) => {
                const o = OPTIONS[v];
                return (
                  <button
                    key={v}
                    type="button"
                    tabIndex={altOpen ? 0 : -1}
                    onClick={() => {
                      setSelected(v);
                      setAltOpen(false);
                    }}
                    className="flex w-full items-center gap-2.5 rounded-control px-1.5 py-1.5 text-left transition-colors duration-100 hover:bg-hover"
                  >
                    <span
                      className={`size-2 shrink-0 rounded-full ${v === "ACCEPTED" ? "bg-green" : v === "FLAGGED" ? "bg-orange" : "bg-red"}`}
                      aria-hidden="true"
                    />
                    <span className="min-w-0 flex-1 truncate text-[12.5px] text-ink">{o.short}</span>
                    {v === recommended && <span className="shrink-0 text-[11px] text-ink-3">Agent’s pick</span>}
                    <kbd className="kbd">{o.key}</kbd>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Footer — queue stepper (odometer) + pill actions */}
      <div className="flex items-center justify-between gap-3 border-t border-line px-3 py-2.5">
        <div className="flex items-center gap-1 text-ink-3">
          {position && (
            <>
              <button type="button" aria-label="Previous lead (K)" title="Previous lead (K)" disabled={!onPrev || position.index <= 1} onClick={onPrev} className="icon-button size-[22px]">
                <Ico d="M18 15l-6-6-6 6" />
              </button>
              <span className="text-[12px] font-medium text-ink-3" style={{ letterSpacing: "-0.1px", lineHeight: 1 }}>
                <RollingDigits value={`${position.index} / ${position.total}`} />
              </span>
              <button
                type="button"
                aria-label="Next lead (J)"
                title="Next lead (J)"
                disabled={!onNext || position.index >= position.total}
                onClick={onNext}
                className="icon-button size-[22px]"
              >
                <Ico d="M6 9l6 6 6-6" />
              </button>
            </>
          )}
        </div>

        {isReadOnly ? (
          <span className="flex items-center gap-1.5 text-[12px] text-ink-3">
            <Lock className="h-3.5 w-3.5" aria-hidden="true" />
            Read-only · auditors can’t rule
          </span>
        ) : (
          <div className="-mr-0.5 flex items-center gap-1.5">
            <button type="button" aria-expanded={altOpen} onClick={() => setAltOpen((v) => !v)} className="btn btn-quiet btn-sm">
              Alternatives
            </button>
            <button
              type="button"
              disabled={Boolean(submitting)}
              onClick={() => onVerdict(selected)}
              aria-keyshortcuts={option.key}
              className={`btn btn-sm ${option.ctaClass} min-w-[96px]`}
            >
              {submitting === selected ? <Spinner className="h-3.5 w-3.5 text-current" /> : null}
              <span key={option.verdict} style={{ animation: "fade-in 160ms ease-out both" }}>
                {submitting === selected ? "Recording…" : option.cta}
              </span>
              {!submitting && <kbd className="kbd hidden bg-black/20 text-current opacity-80 shadow-none sm:inline-flex">{option.key}</kbd>}
            </button>
          </div>
        )}
      </div>
    </section>
  );
};
