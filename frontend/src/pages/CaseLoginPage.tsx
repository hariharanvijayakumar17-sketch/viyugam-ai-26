import React, { useState } from "react";
import {
  Bot,
  Fingerprint,
  GitBranch,
  KeyRound,
  Map,
  ScanSearch,
  ShieldCheck,
} from "lucide-react";
import { forensicApi } from "../api/client";
import type { AuthSession } from "../types/forensic";

interface CaseLoginPageProps {
  onAuthenticated: (session: AuthSession) => void;
}

const AGENT_HIGHLIGHTS = [
  {
    icon: ScanSearch,
    title: "Agentic 8-stage pipeline",
    body: "Ingest → detect → track → Re-ID → handoff → drift → GIS → dossier, with a thinking trace at every step.",
  },
  {
    icon: Fingerprint,
    title: "Human-in-the-loop gate",
    body: "Every lead under 0.90 fused confidence is held for officer ruling — nothing ships without you.",
  },
  {
    icon: GitBranch,
    title: "Hash-chained custody",
    body: "RFC 6962 Merkle roots and an append-only audit chain keep evidence court-ready.",
  },
  {
    icon: Map,
    title: "Offline GIS + IST timeline",
    body: "Local tiles only. DVR drift calibrated bit-preservingly against FASTag anchors.",
  },
];

export const CaseLoginPage: React.FC<CaseLoginPageProps> = ({ onAuthenticated }) => {
  const [badgeId, setBadgeId] = useState("");
  const [password, setPassword] = useState("");
  const [firNumber, setFirNumber] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const session = await forensicApi.login(
        badgeId.trim(),
        password,
        firNumber.trim() || undefined
      );
      forensicApi.setToken(session.access_token);
      onAuthenticated(session);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="grid min-h-screen grid-cols-1 lg:grid-cols-2">
      {/* Brand / agent story panel */}
      <div className="relative hidden flex-col justify-between overflow-hidden border-r border-white/10 bg-panel p-10 lg:flex">
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              "radial-gradient(600px 320px at 20% 15%, rgba(124,140,255,0.16), transparent 70%), radial-gradient(500px 300px at 85% 85%, rgba(60,230,195,0.08), transparent 70%)",
          }}
        />
        <div className="relative">
          <div className="flex items-center gap-2.5">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-agent/50 bg-agent/15">
              <Bot className="h-5 w-5 text-agentSoft" />
            </span>
            <div>
              <div className="text-[20px] font-bold tracking-tight text-ink0">
                VIYUGAM AI <span className="font-medium text-ink2">வியூகம்</span>
              </div>
              <div className="text-[12px] text-ink1">
                Agentic AI forensic investigation workstation
              </div>
            </div>
          </div>
          <div className="mt-3 flex w-fit items-center gap-1.5 rounded-full border border-signal/30 bg-signal/10 px-3 py-1 text-[10px] font-bold tracking-widest text-signal">
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>AIR-GAPPED · OFFLINE · ZERO CLOUD EGRESS</span>
          </div>
        </div>

        <div className="relative mt-10 grid grid-cols-1 gap-3 xl:grid-cols-2">
          {AGENT_HIGHLIGHTS.map((h) => (
            <div key={h.title} className="agent-card agent-fade-up !shadow-none p-4">
              <h.icon className="h-4 w-4 text-agentSoft" />
              <div className="mt-2 text-[13px] font-bold text-ink0">{h.title}</div>
              <p className="mt-1 text-[12px] leading-relaxed text-ink1">{h.body}</p>
            </div>
          ))}
        </div>

        <div className="font-forensic-mono relative mt-10 text-[11px] text-ink2">
          CCTV/DVR · ANPR · FASTag · Tamil→English · BSA 2023 s.63(4) · BNSS 2023 s.193(3)(i)
        </div>
      </div>

      {/* Sign-in panel */}
      <div className="flex items-center justify-center px-4 py-10">
        <div className="w-full max-w-md">
          <div className="mb-5 text-center lg:hidden">
            <div className="text-[22px] font-bold tracking-tight">VIYUGAM AI</div>
            <div className="text-[12px] text-ink1">Agentic forensic workstation · offline</div>
          </div>

          <div className="agent-card agent-fade-up p-6">
            <div className="mb-5 flex items-center gap-2.5 border-b border-white/10 pb-4">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-black/40">
                <KeyRound className="h-4 w-4 text-agentSoft" />
              </span>
              <div>
                <h1 className="text-[16px] font-bold tracking-tight text-ink0">
                  FIR-locked sign-in
                </h1>
                <p className="text-[12px] text-ink1">
                  Offline session · token held in memory only
                </p>
              </div>
            </div>

            <form onSubmit={handleSubmit} className="space-y-3.5">
              <div>
                <label htmlFor="badge" className="agent-label">
                  Officer badge ID
                </label>
                <input
                  id="badge"
                  type="text"
                  required
                  autoComplete="username"
                  value={badgeId}
                  onChange={(e) => setBadgeId(e.target.value)}
                  placeholder="e.g. TN-IO-1042"
                  className="agent-input font-forensic-mono"
                />
              </div>

              <div>
                <label htmlFor="passphrase" className="agent-label">
                  Workstation passphrase
                </label>
                <input
                  id="passphrase"
                  type="password"
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••••••"
                  className="agent-input"
                />
              </div>

              <div>
                <label htmlFor="fir" className="agent-label">
                  FIR lock · optional for supervisor
                </label>
                <input
                  id="fir"
                  type="text"
                  value={firNumber}
                  onChange={(e) => setFirNumber(e.target.value)}
                  placeholder="e.g. FIR-2026-SYNTH-001"
                  className="agent-input font-forensic-mono"
                />
              </div>

              {error && (
                <div className="rounded-lg border border-reject/30 bg-reject/10 px-3 py-2 text-[12px] font-medium text-reject">
                  {error}
                </div>
              )}

              <button type="submit" disabled={loading} className="agent-btn-primary w-full justify-center !py-2.5">
                {loading ? "Verifying offline credentials…" : "Unlock workstation"}
              </button>
            </form>

            <div className="mt-4 rounded-lg border border-white/10 bg-black/30 p-3 text-[11px] leading-relaxed text-ink2">
              <span className="font-semibold text-ink1">Access is provisioned by your workstation administrator.</span>{" "}
              Officer, supervisor, and read-only auditor roles are FIR-scoped — credentials are
              never displayed or stored in the browser.
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
