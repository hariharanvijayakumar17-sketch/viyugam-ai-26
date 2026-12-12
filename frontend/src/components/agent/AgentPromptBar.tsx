import React, { useState } from "react";
import {
  AtSign,
  CheckCircle2,
  ChevronDown,
  CornerDownLeft,
  Cpu,
  Download,
  Flag,
  Frame,
  SkipBack,
  SkipForward,
  Slash,
  XCircle,
} from "lucide-react";
import type { ForensicCase } from "../../types/forensic";

interface AgentPromptBarProps {
  activeCase: ForensicCase;
  hardwareTier?: string;
  onPrevLead: () => void;
  onNextLead: () => void;
  onToggleBoxes: () => void;
  onVerdict: (verdict: "ACCEPTED" | "FLAGGED" | "REJECTED") => void;
  onExportPdf: () => void;
  onExportJson: () => void;
  readOnly: boolean;
  submitting: boolean;
}

/**
 * Agentic command bar (Beautiful UI prompt-bar language): @ case context,
 * / commands for the keyboard verdict workflow, engine picker readout,
 * and dossier export — all offline, all audited.
 */
export const AgentPromptBar: React.FC<AgentPromptBarProps> = ({
  activeCase,
  hardwareTier,
  onPrevLead,
  onNextLead,
  onToggleBoxes,
  onVerdict,
  onExportPdf,
  onExportJson,
  readOnly,
  submitting,
}) => {
  const [command, setCommand] = useState("");

  const runCommand = (raw: string) => {
    const cmd = raw.trim().toLowerCase().replace(/^\//, "");
    if (cmd === "accept" || cmd === "a") onVerdict("ACCEPTED");
    else if (cmd === "flag" || cmd === "f") onVerdict("FLAGGED");
    else if (cmd === "reject" || cmd === "r") onVerdict("REJECTED");
    else if (cmd === "next" || cmd === "j") onNextLead();
    else if (cmd === "prev" || cmd === "k") onPrevLead();
    else if (cmd === "boxes" || cmd === "b") onToggleBoxes();
    else if (cmd === "export-pdf") onExportPdf();
    else if (cmd === "export-json") onExportJson();
    setCommand("");
  };

  return (
    <div className="agent-card agent-fade-up p-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <span className="agent-pill agent-pill-agent">
          <AtSign className="h-3 w-3" />
          <span className="font-forensic-mono">{activeCase.fir_number}</span>
        </span>

        <div className="relative min-w-[200px] flex-1">
          <Slash className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-agentSoft" />
          <input
            type="text"
            value={command}
            onChange={(e) => setCommand(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && command.trim()) runCommand(command);
            }}
            placeholder="Type / command — accept · flag · reject · next · prev · boxes · export-pdf"
            className="agent-input !py-2 pl-8 pr-9 text-[12px]"
            aria-label="Agent command bar"
          />
          <CornerDownLeft className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink2" />
        </div>

        <span className="agent-pill" title="Local inference engine tier">
          <Cpu className="h-3 w-3 text-agentSoft" />
          <span className="font-forensic-mono text-[10px]">
            {hardwareTier ?? "OFFLINE ENGINE"}
          </span>
          <ChevronDown className="h-3 w-3 text-ink2" />
        </span>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-white/10 pt-2">
        <span className="px-1 text-[10px] font-bold uppercase tracking-widest text-ink2">
          Officer gate
        </span>
        <button
          type="button"
          disabled={readOnly || submitting}
          onClick={() => onVerdict("ACCEPTED")}
          className="agent-btn-ghost !border-signal/40 !py-1.5 text-signal hover:!bg-signal/10"
          title="Accept lead (A)"
        >
          <CheckCircle2 className="h-3.5 w-3.5" />
          <span>Accept</span>
          <kbd className="agent-kbd">A</kbd>
        </button>
        <button
          type="button"
          disabled={readOnly || submitting}
          onClick={() => onVerdict("FLAGGED")}
          className="agent-btn-ghost !border-hold/40 !py-1.5 text-hold hover:!bg-hold/10"
          title="Flag lead (F)"
        >
          <Flag className="h-3.5 w-3.5" />
          <span>Flag</span>
          <kbd className="agent-kbd">F</kbd>
        </button>
        <button
          type="button"
          disabled={readOnly || submitting}
          onClick={() => onVerdict("REJECTED")}
          className="agent-btn-ghost !border-reject/40 !py-1.5 text-reject hover:!bg-reject/10"
          title="Reject lead (R)"
        >
          <XCircle className="h-3.5 w-3.5" />
          <span>Reject</span>
          <kbd className="agent-kbd">R</kbd>
        </button>
        <span className="mx-1 h-4 w-px bg-white/10" />
        <button type="button" onClick={onPrevLead} className="agent-btn-ghost !py-1.5" title="Previous lead (K)">
          <SkipBack className="h-3.5 w-3.5" />
          <kbd className="agent-kbd">K</kbd>
        </button>
        <button type="button" onClick={onNextLead} className="agent-btn-ghost !py-1.5" title="Next lead (J)">
          <SkipForward className="h-3.5 w-3.5" />
          <kbd className="agent-kbd">J</kbd>
        </button>
        <button type="button" onClick={onToggleBoxes} className="agent-btn-ghost !py-1.5" title="Toggle bounding boxes (B)">
          <Frame className="h-3.5 w-3.5" />
          <kbd className="agent-kbd">B</kbd>
        </button>
        <span className="mx-1 h-4 w-px bg-white/10" />
        <button type="button" onClick={onExportPdf} className="agent-btn-ghost !py-1.5" title="Export dossier PDF">
          <Download className="h-3.5 w-3.5" />
          <span>PDF</span>
        </button>
        <button type="button" onClick={onExportJson} className="agent-btn-ghost !py-1.5" title="Export dossier JSON">
          <Download className="h-3.5 w-3.5" />
          <span>JSON</span>
        </button>
      </div>
    </div>
  );
};
