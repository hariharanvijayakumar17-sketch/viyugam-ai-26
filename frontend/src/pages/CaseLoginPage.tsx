import React, { useState } from "react";
import { Lock, ShieldCheck } from "lucide-react";
import { forensicApi } from "../api/client";
import type { AuthSession } from "../types/forensic";

interface CaseLoginPageProps {
  onAuthenticated: (session: AuthSession) => void;
}

export const CaseLoginPage: React.FC<CaseLoginPageProps> = ({ onAuthenticated }) => {
  const [badgeId, setBadgeId] = useState("TN-IO-1042");
  const [password, setPassword] = useState("viyugam-officer-2026");
  const [firNumber, setFirNumber] = useState("FIR-2026-SYNTH-001");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const session = await forensicApi.login(badgeId.trim(), password, firNumber.trim() || undefined);
      forensicApi.setToken(session.access_token);
      onAuthenticated(session);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#F4F6F8] px-4">
      <div className="w-full max-w-md">
        <div className="mb-4 flex items-center justify-center gap-2 rounded border border-[#166534]/30 bg-[#DCFCE7] px-3 py-1.5 text-[11px] font-semibold tracking-wide text-[#166534]">
          <ShieldCheck className="h-3.5 w-3.5" />
          <span>AIR-GAPPED | OFFLINE MODE | ZERO CLOUD EGRESS</span>
        </div>

        <div className="forensic-card p-6">
          <div className="mb-5 border-b border-[#D5DCE4] pb-4">
            <div className="flex items-center gap-2">
              <Lock className="h-5 w-5 text-[#1E293B]" />
              <h1 className="text-[18px] font-bold tracking-tight text-[#111827]">
                VIYUGAM AI <span className="font-normal text-[#4B5563]">(வியூகம் AI)</span>
              </h1>
            </div>
            <p className="mt-1 text-[12px] text-[#4B5563]">
              FIR-Locked Digital Evidence Analysis Workstation — Offline Local Sign-In
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3.5">
            <div>
              <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-[#4B5563]">
                Officer Badge ID
              </label>
              <input
                type="text"
                required
                value={badgeId}
                onChange={(e) => setBadgeId(e.target.value)}
                className="font-forensic-mono w-full rounded border border-[#D5DCE4] bg-[#FFFFFF] px-3 py-2 text-[13px] text-[#111827] focus:border-[#0F4C81] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-[#4B5563]">
                Workstation Passphrase
              </label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded border border-[#D5DCE4] bg-[#FFFFFF] px-3 py-2 text-[13px] text-[#111827] focus:border-[#0F4C81] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-[#4B5563]">
                FIR Lock (Optional for Supervisor)
              </label>
              <input
                type="text"
                value={firNumber}
                onChange={(e) => setFirNumber(e.target.value)}
                placeholder="FIR-2026-SYNTH-001"
                className="font-forensic-mono w-full rounded border border-[#D5DCE4] bg-[#FFFFFF] px-3 py-2 text-[13px] text-[#111827] focus:border-[#0F4C81] focus:outline-none"
              />
            </div>

            {error && (
              <div className="rounded border border-[#991B1B]/30 bg-[#FEE2E2] px-3 py-2 text-[12px] font-medium text-[#991B1B]">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded bg-[#1E293B] px-4 py-2 text-[13px] font-semibold text-white hover:bg-[#0F4C81] disabled:opacity-50"
            >
              {loading ? "Verifying Offline Credentials..." : "Unlock FIR Workstation"}
            </button>
          </form>

          <div className="mt-4 rounded border border-[#D5DCE4] bg-[#F8FAFC] p-2.5 text-[11px] text-[#4B5563]">
            <div className="font-semibold text-[#111827]">Offline Demo Accounts (Local SQLite)</div>
            <div className="font-forensic-mono mt-1 space-y-0.5">
              <div>Officer: TN-IO-1042 / viyugam-officer-2026</div>
              <div>Supervisor: TN-SP-0001 / viyugam-supervisor-2026</div>
              <div>Auditor: TN-AUD-009 / viyugam-auditor-2026</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
